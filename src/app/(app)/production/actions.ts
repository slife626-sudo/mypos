"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { items, productionCosts, productionDeliveries, productionJobs, productionMoves, productionOrders, productionReceipts, productionSteps, stockMovements, suppliers } from "@/db/schema";
import { moneyStr, parseMoney } from "@/lib/amount";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { asBatch } from "@/lib/doc-actions";
import { canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { checkPayMethod } from "@/lib/pay-methods";
import { loadOrder, type ProdFull } from "@/lib/production";
import { calcProduction, type PData } from "@/lib/production-calc";
import { stockShortages } from "@/lib/stock-check";
import { expandStock, movementRows } from "@/lib/stock-expand";

export type Res = { error?: string };
const MAX = 10_000_000;

/* ───────── ছোট সহায়ক ───────── */
const BN = "০১২৩৪৫৬৭৮৯";
const clean = (v: unknown) => String(v ?? "").replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[,\s]/g, "");
/** পূর্ণ সংখ্যা ≥ 0; খালি = ০; ভুল = null */
const int = (v: unknown): number | null => {
  const s = clean(v);
  if (!s) return 0;
  return /^\d{1,8}$/.test(s) && Number(s) <= MAX ? Number(s) : null;
};
/** টাকা ≥ 0 (স্ট্রিং); খালি = "0.00"; ভুল = null */
const cash = (v: unknown): string | null => {
  const p = parseMoney(clean(v));
  return p === null || p < 0n ? null : moneyStr(p);
};
const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const idOf = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

const refresh = (id?: number) => {
  for (const p of ["/production", "/production/stock", "/transactions", "/inventory", ...(id ? [`/production/${id}`] : [])]) revalidatePath(p);
};

/** অর্ডার আনা + এখনো চলছে কি না + পর্দায় দেখা অবস্থা বদলায়নি কি না */
async function open(id: number, version: number): Promise<{ o: ProdFull } | { error: string }> {
  const o = await loadOrder(id);
  if (!o) return { error: "অর্ডারটি পাওয়া যায়নি" };
  if (o.order.status !== "running") return { error: "অর্ডারটি বন্ধ। আগে আবার চালু করুন।" };
  if (o.order.version !== version) return { error: "এর মধ্যে এই অর্ডারে নতুন কিছু লেখা হয়েছে। পাতাটি রিফ্রেশ করে আবার দিন।" };
  return { o };
}

/** সব লেখা এক ট্রানজেকশনে; দুজন একসাথে লিখলে দ্বিতীয়টা আটকায় */
async function commit(locks: { id: number; version: number }[], ops: BatchItem<"pg">[]): Promise<Res> {
  try {
    await db.batch(asBatch([...locks.map((l) => db.execute(sql`select production_lock(${l.id}, ${l.version})`)), ...ops]));
  } catch (e) {
    const msg = String((e as Error)?.message ?? "") + String((e as { cause?: Error })?.cause?.message ?? "");
    if (msg.includes("production_version")) return { error: "এর মধ্যে এই অর্ডারে নতুন কিছু লেখা হয়েছে। পাতাটি রিফ্রেশ করে আবার দিন।" };
    throw e;
  }
  for (const l of locks) refresh(l.id);
  return {};
}

/** এই বদল করলে কোথাও মাল ঋণাত্মক হয় কি না */
const fits = (o: ProdFull, patch: Partial<PData>) => calcProduction({ steps: o.steps, jobs: o.jobs, costs: o.costs, moves: o.moves, deliveries: o.deliveries, ...patch }).ok;

async function supplierOk(id: number | null) {
  if (!id) return true;
  const [r] = await db.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, id), eq(suppliers.active, true)));
  return Boolean(r);
}

type CostIn = { amount?: unknown; method?: unknown; supplierId?: unknown };
/** বিল যাচাই: টাকা না থাকলে null; বাকি হলে কারিগর লাগবে */
async function costOf(c: CostIn, what: string): Promise<{ error: string } | { amount: string; method: string; supplierId: number | null } | null> {
  const amount = cash(c.amount);
  if (amount === null) return { error: `${what}: টাকার অঙ্ক ঠিক করে লিখুন` };
  if (Number(amount) === 0) return null;
  const supplierId = idOf(c.supplierId);
  let method = "due";
  if (c.method !== "due") {
    const m = await checkPayMethod(c.method);
    if (!m) return { error: `${what}: টাকা দেওয়ার মাধ্যম বাছুন` };
    method = m;
  }
  if (method === "due" && !supplierId) return { error: `${what}: বাকি রাখলে কার কাছে দেনা, সেই নাম বাছুন` };
  if (!(await supplierOk(supplierId))) return { error: `${what}: সাপ্লায়ার পাওয়া যায়নি বা নিষ্ক্রিয়` };
  return { amount, method, supplierId };
}

/* ───────── বই খোঁজা ───────── */
export type BookHit = { id: number; name: string; who: string; sku: string; pages: number; image: string | null; variants: { barcode: string; label: string }[] };

export async function searchProdBooks(q0: string, id0?: number): Promise<BookHit[]> {
  await requirePerm("production.work");
  const q = String(q0 ?? "").trim().slice(0, 100);
  const id = idOf(id0);
  if (!q && !id) return [];
  const like = `%${likeEscape(q)}%`;
  const hit = sql`(i.sku = ${q} or i.barcode = ${q} or i.isbn = ${q} or i.legacy_code = ${q} or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = ${q}))`;
  const r = await db.execute(sql`
    select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.sku, i.image_url as image, coalesce(i.page_count, 0) as pages,
           concat_ws(' · ', (select coalesce(nullif(name_bn, ''), name) from authors where id = i.author_id), (select coalesce(nullif(name_bn, ''), name) from publications where id = i.publication_id)) as who,
           coalesce((select json_agg(json_build_object('barcode', v.barcode, 'label', concat_ws(' · ', nullif(btrim(v.description), ''), v.barcode)) order by v.id) from item_variants v where v.item_id = i.id), '[]'::json) as variants
    from items i
    where i.active and not i.is_package and i.item_type = 'product'
      and ${id ? sql`i.id = ${id}` : sql`(${hit} or i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like}
        or i.author_id in (select id from authors where name ilike ${like} or name_bn ilike ${like})
        or i.publication_id in (select id from publications where name ilike ${like} or name_bn ilike ${like}))`}
    order by ${hit} desc nulls last, name limit 20`);
  return (r.rows as BookHit[]).map((x) => ({ ...x, id: Number(x.id), pages: Number(x.pages), variants: x.variants.length > 1 ? x.variants : [] }));
}

/* ───────── অর্ডার ───────── */
export type OrderInput = {
  id?: number;
  version?: number;
  date: string;
  itemId: number;
  barcode: string;
  edition: string;
  pages: string;
  formaPages: string;
  innerQty: string;
  coverQty: string;
  note: string;
  inner: { id?: number; name: string }[];
  cover: { id?: number; name: string }[];
};

export async function saveOrder(p: OrderInput): Promise<Res> {
  const user = await requirePerm("production.work");
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const [pages, formaPages, innerQty, coverQty] = [int(p.pages), int(p.formaPages), int(p.innerQty), int(p.coverQty)];
  if (pages === null || formaPages === null || innerQty === null || coverQty === null) return { error: "সংখ্যার ঘরে শুধু পূর্ণ সংখ্যা লিখুন" };
  if (!formaPages) return { error: "এক ফর্মায় কয় পৃষ্ঠা, লিখুন" };
  if (!innerQty && !coverQty) return { error: "ভিতর বা কভার, অন্তত একটার ছাপার পরিমাণ লিখুন" };
  const names = (l: unknown) => (Array.isArray(l) ? l : []).slice(0, 15).map((x: { id?: unknown; name?: unknown }) => ({ id: idOf(x?.id), name: text(x?.name, 60) })).filter((x): x is { id: number | null; name: string } => Boolean(x.name));
  const lanes = { inner: names(p.inner), cover: names(p.cover) };
  for (const l of ["inner", "cover"] as const) if (new Set(lanes[l].map((x) => x.name)).size !== lanes[l].length) return { error: "একই ধাপের নাম দুবার আছে" };

  const itemId = idOf(p.itemId);
  const [it] = itemId ? await db.select({ id: items.id, pk: items.isPackage, ty: items.itemType, active: items.active }).from(items).where(eq(items.id, itemId)) : [];
  if (!it || it.pk || it.ty !== "product") return { error: "তালিকা থেকে বই বাছুন" };
  const barcode = text(p.barcode, 64);
  if (barcode) {
    const v = await db.execute(sql`select 1 from item_variants where item_id = ${itemId} and barcode = ${barcode}`);
    if (!v.rows.length) return { error: "বারকোডটি এই বইয়ের নয়" };
  }
  const head = { docDate: p.date, itemId: itemId!, barcode, edition: text(p.edition, 60), pageCount: pages, formaPages, innerQty, coverQty, note: text(p.note, 2000) };

  if (!p.id) {
    const [id] = await nextIds("production_orders");
    const steps = [
      { orderId: id, lane: "inner", seq: 1, kind: "plate", name: "প্লেট (CTP)" },
      { orderId: id, lane: "inner", seq: 2, kind: "print", name: "ছাপা" },
      ...lanes.inner.map((x, i) => ({ orderId: id, lane: "inner", seq: i + 3, kind: "work", name: x.name })),
      { orderId: id, lane: "cover", seq: 1, kind: "plate", name: "প্লেট (CTP)" },
      { orderId: id, lane: "cover", seq: 2, kind: "print", name: "ছাপা" },
      ...lanes.cover.map((x, i) => ({ orderId: id, lane: "cover", seq: i + 3, kind: "work", name: x.name })),
      { orderId: id, lane: "final", seq: 1, kind: "bind", name: "বাঁধাই" },
    ];
    await db.batch(asBatch([db.insert(productionOrders).values({ id, ...head, createdBy: user.id }), db.insert(productionSteps).values(steps)]));
    refresh(id);
    redirect(`/production/${id}?ok=new`);
  }

  const r = await open(p.id, Number(p.version));
  if ("error" in r) return r;
  const { o } = r;
  if (o.order.itemId !== itemId && (o.deliveries.length || o.moves.some((m) => m.kind === "carry"))) return { error: "এই অর্ডারের বই গুদামে গেছে বা মাল অন্য অর্ডারের সাথে আদান-প্রদান হয়েছে, তাই বই বদলানো যাবে না" };
  const used = new Set([...o.jobs.map((x) => x.stepId), ...o.costs.map((x) => x.stepId), ...o.moves.map((x) => x.stepId ?? 0)]);
  const ops: BatchItem<"pg">[] = [];
  const next: PData["steps"] = o.steps.filter((s) => s.kind !== "work");
  let temp = -1;
  for (const l of ["inner", "cover"] as const) {
    const old = new Map(o.steps.filter((s) => s.lane === l && s.kind === "work").map((s) => [s.id, s]));
    lanes[l].forEach((x, i) => {
      const seq = i + 3;
      const s = x.id ? old.get(x.id) : undefined;
      if (s) {
        old.delete(s.id);
        next.push({ ...s, seq, name: x.name });
        if (s.seq !== seq || s.name !== x.name) ops.push(db.update(productionSteps).set({ seq, name: x.name }).where(eq(productionSteps.id, s.id)));
      } else {
        next.push({ id: temp--, lane: l, seq, kind: "work", name: x.name });
        ops.push(db.insert(productionSteps).values({ orderId: o.order.id, lane: l, seq, kind: "work", name: x.name }));
      }
    });
    for (const s of old.values()) {
      if (used.has(s.id)) return { error: `"${s.name}" ধাপে কাজ বা খরচ লেখা আছে, তাই বাদ দেওয়া যাবে না` };
      ops.push(db.delete(productionSteps).where(eq(productionSteps.id, s.id)));
    }
  }
  if (!fits(o, { steps: next })) return { error: "এই জায়গার পরের ধাপে কাজ লেখা হয়ে গেছে, তাই এখানে নতুন ধাপ বসানো বা ক্রম বদলানো যাবে না। দরকার হলে আগে পরের ধাপের লেখা মুছুন।" };
  const done = await commit([{ id: o.order.id, version: o.order.version }], [db.update(productionOrders).set({ ...head, updatedAt: new Date() }).where(eq(productionOrders.id, o.order.id)), ...ops]);
  if (done.error) return done;
  redirect(`/production/${o.order.id}?ok=saved`);
}

/* ───────── ধাপের কাজ ───────── */
export type JobInput = {
  stepId: number; date: string; supplierId: string; qty: string; good: string; waste: string; bill: string; billMethod: string;
  paper: string; paperSupplierId: string; paperMethod: string; note: string;
};

/** ছাপা / ভাঁজ / সেলাই / লেমিনেশন / বাঁধাই: কারিগরকে মাল দেওয়া, সাথে সাথে ফেরত ও বিলও লেখা যায় */
export async function addJob(orderId: number, version: number, p: JobInput): Promise<Res> {
  const user = await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const { o } = r;
  const step = o.steps.find((s) => s.id === Number(p.stepId));
  if (!step || step.kind === "plate") return { error: "ধাপটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const [qty, good, waste] = [int(p.qty), int(p.good), int(p.waste)];
  if (qty === null || good === null || waste === null) return { error: "পরিমাণ পূর্ণ সংখ্যায় লিখুন" };
  if (!qty) return { error: "কয়টা দিলেন, লিখুন" };
  if (good + waste > qty) return { error: `ভালো ও নষ্ট মিলে ${good + waste}, অথচ দিয়েছেন ${qty}` };
  if (!fits(o, { jobs: [...o.jobs, { id: -1, stepId: step.id, qty, good, waste }] })) return { error: step.kind === "bind" ? `ভিতর ও কভার মিলিয়ে এখন ${o.calc.canBind}টার বেশি বাঁধাই করা যাবে না` : "আগের ধাপে এত মাল জমা নেই" };
  const supplierId = idOf(p.supplierId);
  if (!(await supplierOk(supplierId))) return { error: "কারিগর পাওয়া যায়নি বা নিষ্ক্রিয়" };
  const bill = await costOf({ amount: p.bill, method: p.billMethod, supplierId }, "কারিগরের বিল");
  if (bill && "error" in bill) return bill;
  const paper = step.kind === "print" ? await costOf({ amount: p.paper, method: p.paperMethod, supplierId: p.paperSupplierId }, "কাগজ") : null;
  if (paper && "error" in paper) return paper;

  const [jobId] = await nextIds("production_jobs");
  const base = { orderId, stepId: step.id, jobId, docDate: p.date, createdBy: user.id };
  return commit(
    [{ id: orderId, version }],
    [
      db.insert(productionJobs).values({ id: jobId, orderId, stepId: step.id, docDate: p.date, supplierId, qty, note: text(p.note, 500), createdBy: user.id }),
      ...(good + waste ? [db.insert(productionReceipts).values({ jobId, docDate: p.date, good, waste, createdBy: user.id })] : []),
      ...(bill ? [db.insert(productionCosts).values({ ...base, kind: "work", ...bill })] : []),
      ...(paper ? [db.insert(productionCosts).values({ ...base, kind: "paper", ...paper })] : []),
    ],
  );
}

export type ReceiveInput = { jobId: number; date: string; good: string; waste: string; bill: string; billMethod: string };

/** কারিগরের কাছে থাকা মাল ফেরত পাওয়া (কয়েক দফায় হতে পারে) */
export async function receiveJob(orderId: number, version: number, p: ReceiveInput): Promise<Res> {
  const user = await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const job = r.o.jobs.find((j) => j.id === Number(p.jobId));
  if (!job) return { error: "কাজটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const [good, waste] = [int(p.good), int(p.waste)];
  if (good === null || waste === null) return { error: "পরিমাণ পূর্ণ সংখ্যায় লিখুন" };
  const left = job.qty - job.good - job.waste;
  if (!good && !waste) return { error: "কয়টা ফেরত পেলেন, লিখুন" };
  if (good + waste > left) return { error: `কারিগরের কাছে আছে ${left}টা, লিখেছেন ${good + waste}টা` };
  const bill = await costOf({ amount: p.bill, method: p.billMethod, supplierId: job.supplierId }, "কারিগরের বিল");
  if (bill && "error" in bill) return bill;
  return commit(
    [{ id: orderId, version }],
    [
      db.insert(productionReceipts).values({ jobId: job.id, docDate: p.date, good, waste, createdBy: user.id }),
      ...(bill ? [db.insert(productionCosts).values({ orderId, stepId: job.stepId, jobId: job.id, kind: "work", docDate: p.date, ...bill, createdBy: user.id })] : []),
    ],
  );
}

export type CostInput = { stepId: number; jobId?: number | null; kind: string; date: string; supplierId: string; amount: string; method: string; note: string };

/** শুধু খরচ: প্লেটের বিল, পরে আসা বিল, কাগজ, পরিবহন */
export async function addCost(orderId: number, version: number, p: CostInput): Promise<Res> {
  const user = await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const step = r.o.steps.find((s) => s.id === Number(p.stepId));
  if (!step) return { error: "ধাপটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const c = await costOf(p, "খরচ");
  if (!c) return { error: "কত টাকা, লিখুন" };
  if ("error" in c) return c;
  const job = p.jobId ? r.o.jobs.find((j) => j.id === Number(p.jobId) && j.stepId === step.id) : null;
  const kind = p.kind === "paper" || p.kind === "other" ? p.kind : "work";
  return commit([{ id: orderId, version }], [db.insert(productionCosts).values({ orderId, stepId: step.id, jobId: job?.id ?? null, kind, docDate: p.date, ...c, note: text(p.note, 500), createdBy: user.id })]);
}

/* ───────── গুদামে পাঠানো ───────── */
export async function sendToWarehouse(orderId: number, version: number, p: { date: string; warehouseId: string; qty: string; note: string }): Promise<Res> {
  const user = await requirePerm("production.send");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const { o } = r;
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const qty = int(p.qty);
  if (!qty) return { error: "কয়টা বই পাঠাবেন, পূর্ণ সংখ্যায় লিখুন" };
  if (qty > o.calc.bind.wait) return { error: `বাঁধাই শেষ বই আছে ${o.calc.bind.wait}টা` };
  const warehouseId = idOf(p.warehouseId);
  if (!warehouseId || !(await canUseWarehouse(user, warehouseId))) return { error: "গুদাম বাছুন" };
  const unitCost = o.calc.sendUnit.toFixed(2);
  const rows = await expandStock([{ itemId: o.order.itemId, qtyMilli: BigInt(qty) * 1000n, unitCost, barcode: o.order.barcode }]);
  if (!rows.length) return { error: "বইটি আর স্টকের আইটেম নয়" };
  const [id] = await nextIds("production_deliveries");
  return commit(
    [{ id: orderId, version }],
    [
      db.insert(productionDeliveries).values({ id, orderId, docDate: p.date, warehouseId, qty, unitCost, note: text(p.note, 500), createdBy: user.id }),
      db.insert(stockMovements).values(movementRows(rows, warehouseId, 1, "production", id, p.date)),
      // বিক্রির লাভ যেন আসল উৎপাদন খরচে হিসাব হয়
      ...(o.calc.sendUnit > 0 ? [db.update(items).set({ purchasePrice: unitCost, updatedAt: new Date() }).where(eq(items.id, o.order.itemId))] : []),
    ],
  );
}

/* ───────── জমা মাল: নষ্ট/বাদ, বা অন্য অর্ডারে নেওয়া ───────── */
export async function addLoss(orderId: number, version: number, p: { stepId: number; date: string; qty: string; note: string }): Promise<Res> {
  const user = await requirePerm("production.delete");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const s = r.o.calc.steps.get(Number(p.stepId));
  if (!s || s.step.kind === "plate") return { error: "ধাপটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const qty = int(p.qty);
  if (!qty) return { error: "কয়টা বাদ দেবেন, লিখুন" };
  if (qty > s.wait) return { error: `এখানে জমা আছে ${s.wait}টা` };
  return commit([{ id: orderId, version }], [db.insert(productionMoves).values({ kind: "loss", orderId, stepId: s.step.id, docDate: p.date, qty, value: (qty * s.unit).toFixed(2), note: text(p.note, 500), createdBy: user.id })]);
}

/** একই বইয়ের আগের অর্ডারে পড়ে থাকা তৈরি ভিতর/কভার এই অর্ডারে আনা — খরচসহ আসে */
export async function carryIn(orderId: number, version: number, p: { fromOrderId: number; fromVersion: number; lane: string; date: string; qty: string }): Promise<Res> {
  const user = await requirePerm("production.work");
  const [r, from] = await Promise.all([open(orderId, version), loadOrder(Number(p.fromOrderId))]);
  if ("error" in r) return r;
  if (!from || from.order.id === orderId || from.order.status === "cancelled" || from.order.itemId !== r.o.order.itemId) return { error: "আগের অর্ডারটি পাওয়া যায়নি" };
  if (from.order.version !== Number(p.fromVersion)) return { error: "আগের অর্ডারে এর মধ্যে নতুন কিছু লেখা হয়েছে। পাতাটি রিফ্রেশ করে আবার দিন।" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const k = p.lane === "cover" ? "coverEnd" : "innerEnd";
  const a = from.calc[k], b = r.o.calc[k];
  const qty = int(p.qty);
  if (!a || !b) return { error: "ধাপ পাওয়া যায়নি" };
  if (!qty) return { error: "কয়টা আনবেন, লিখুন" };
  if (qty > a.wait) return { error: `আগের অর্ডারে জমা আছে ${a.wait}টা` };
  return commit(
    [{ id: orderId, version }, { id: from.order.id, version: from.order.version }].sort((x, y) => x.id - y.id),
    [db.insert(productionMoves).values({ kind: "carry", orderId: from.order.id, stepId: a.step.id, toOrderId: orderId, toStepId: b.step.id, docDate: p.date, qty, value: (qty * a.unit).toFixed(2), createdBy: user.id })],
  );
}

/* ───────── মোছা ───────── */
export async function removeEntry(orderId: number, version: number, p: { kind: string; id: number }): Promise<Res> {
  const user = await requirePerm("production.delete");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const { o } = r;
  const id = Number(p.id);
  const lock = [{ id: orderId, version }];
  const NEXT = "এর মাল পরের ধাপে চলে গেছে। আগে পরের ধাপের লেখাটা মুছুন।";

  if (p.kind === "job") {
    if (!o.jobs.some((j) => j.id === id)) return { error: "লেখাটি আর নেই" };
    if (!fits(o, { jobs: o.jobs.filter((j) => j.id !== id), costs: o.costs.filter((c) => c.jobId !== id) })) return { error: NEXT };
    return commit(lock, [db.delete(productionJobs).where(eq(productionJobs.id, id))]);
  }
  if (p.kind === "receipt") {
    const job = o.jobs.find((j) => j.receipts.some((x) => x.id === id));
    const rc = job?.receipts.find((x) => x.id === id);
    if (!job || !rc) return { error: "লেখাটি আর নেই" };
    if (!fits(o, { jobs: o.jobs.map((j) => (j.id === job.id ? { ...j, good: j.good - rc.good, waste: j.waste - rc.waste } : j)) })) return { error: NEXT };
    return commit(lock, [db.delete(productionReceipts).where(eq(productionReceipts.id, id))]);
  }
  if (p.kind === "cost") {
    if (!o.costs.some((c) => c.id === id)) return { error: "লেখাটি আর নেই" };
    return commit(lock, [db.delete(productionCosts).where(eq(productionCosts.id, id))]);
  }
  if (p.kind === "move") {
    const m = o.moves.find((x) => x.id === id);
    if (!m) return { error: "লেখাটি আর নেই" };
    if (m.kind === "carry") {
      const other = await loadOrder(m.otherOrder!);
      const target = m.dir === "in" ? o : other;
      if (!other || !target) return { error: "অন্য অর্ডারটি পাওয়া যায়নি" };
      if (!fits(target, { moves: target.moves.filter((x) => x.id !== id) })) return { error: "আনা মাল বাঁধাইয়ে চলে গেছে, তাই ফেরানো যাবে না" };
      lock.push({ id: other.order.id, version: other.order.version });
      lock.sort((x, y) => x.id - y.id);
    }
    return commit(lock, [db.delete(productionMoves).where(eq(productionMoves.id, id))]);
  }
  if (p.kind === "delivery") {
    if (!user.perms.has("production.send")) return { error: "গুদামে পাঠানো ফেরানোর অনুমতি নেই" };
    const d = o.deliveries.find((x) => x.id === id);
    if (!d) return { error: "লেখাটি আর নেই" };
    if (!(await canUseWarehouse(user, d.warehouseId))) return { error: "এই গুদামে কাজ করার অনুমতি নেই" };
    const mv = await db.select({ itemId: stockMovements.itemId, barcode: stockMovements.barcode }).from(stockMovements).where(and(eq(stockMovements.refType, "production"), eq(stockMovements.refId, id)));
    const short = await stockShortages(mv.map((m) => ({ itemId: m.itemId, qtyMilli: BigInt(d.qty) * 1000n, barcode: m.barcode })), d.warehouseId);
    if (short.length) return { error: `গুদামে এখন ${Number(short[0].have)}টা আছে, তাই ${d.qty}টা ফেরানো যাবে না (বাকিগুলো বিক্রি বা অন্য শাখায় গেছে)` };
    return commit(lock, [
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "production"), eq(stockMovements.refId, id))),
      db.delete(productionDeliveries).where(eq(productionDeliveries.id, id)),
      // ওই দরটা আর কোনো ক্রয়/উৎপাদনে না থাকলে সর্বশেষ আসল দরে ফেরা
      db.execute(sql`update items i set updated_at = now(), purchase_price = coalesce((select m.unit_cost from stock_movements m where m.ref_type in ('purchase', 'production') and m.item_id = i.id order by m.doc_date desc, m.id desc limit 1), i.purchase_price)
        where i.id = ${o.order.itemId} and not exists (select 1 from stock_movements m where m.ref_type in ('purchase', 'production') and m.item_id = i.id and m.unit_cost = i.purchase_price)`),
    ]);
  }
  return { error: "লেখাটি পাওয়া যায়নি" };
}

/* ───────── অর্ডার বন্ধ / আবার চালু / বাতিল ───────── */
export async function setOrderStatus(orderId: number, version: number, p: { status: string; date: string }): Promise<Res> {
  const user = await requirePerm("production.delete");
  const o = await loadOrder(orderId);
  if (!o) return { error: "অর্ডারটি পাওয়া যায়নি" };
  if (o.order.version !== version) return { error: "এর মধ্যে এই অর্ডারে নতুন কিছু লেখা হয়েছে। পাতাটি রিফ্রেশ করে আবার দিন।" };
  const set = (status: string) => db.update(productionOrders).set({ status, updatedAt: new Date() }).where(eq(productionOrders.id, orderId));
  const lock = [{ id: orderId, version }];

  if (p.status === "running") {
    if (o.order.status === "running") return {};
    const diff = o.moves.filter((m) => m.kind === "diff").map((m) => m.id);
    return commit(lock, [set("running"), ...(diff.length ? [db.delete(productionMoves).where(inArray(productionMoves.id, diff))] : [])]);
  }
  if (o.order.status !== "running") return { error: "অর্ডারটি আগেই বন্ধ" };
  if (p.status === "cancelled") {
    if (o.jobs.length || o.costs.length || o.deliveries.length || o.moves.length) return { error: "এই অর্ডারে কাজ বা খরচ লেখা আছে। বাতিল করতে হলে আগে সেগুলো মুছুন, নাহলে \"অর্ডার শেষ\" করুন।" };
    return commit(lock, [set("cancelled")]);
  }
  if (p.status !== "done") return { error: "ভুল অবস্থা" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const busy = o.calc.lefts.filter((l) => l.atWorker);
  if (busy.length) return { error: `কারিগরের কাছে মাল আছে (${busy.map((b) => `${b.name} ${b.qty}টা`).join(", ")})। আগে ফেরত লিখুন।` };
  if (o.calc.bind.wait) return { error: `বাঁধাই শেষ ${o.calc.bind.wait}টা বই গুদামে পাঠানো বাকি` };
  const res = o.calc.residual;
  return commit(lock, [
    set("done"),
    ...(res ? [db.insert(productionMoves).values({ kind: "diff", orderId, docDate: p.date, qty: 0, value: res.toFixed(2), createdBy: user.id })] : []),
  ]);
}
