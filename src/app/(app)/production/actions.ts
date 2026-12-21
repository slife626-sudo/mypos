"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { items, productionCosts, productionDeliveries, productionJobs, productionMoves, productionOrders, productionReceipts, productionSteps, saleLines, saleReturns, sales, stockMovements, suppliers } from "@/db/schema";
import { moneyStr, mulQtyPrice, parseMoney, parseQty } from "@/lib/amount";
import { requirePerm, requireUser, type CurrentUser } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { asBatch } from "@/lib/doc-actions";
import { allowedWarehouses, canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { checkPayMethod } from "@/lib/pay-methods";
import { loadOrder, type ProdFull } from "@/lib/production";
import { billLines, calcProduction, isFixedStep, isFlat, poNo, type PData } from "@/lib/production-calc";
import { pressReady } from "@/lib/press";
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
  for (const p of ["/production", "/production/today", "/production/schedule", "/production/paper", "/production/stock", "/transactions", "/inventory", ...(id ? [`/production/${id}`] : [])]) revalidatePath(p);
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

/* ───────── স্টকের কাগজ ───────── */
export type PaperHit = { key: string; itemId: number; warehouseId: number; barcode: string | null; name: string; warehouse: string; unit: string; have: number; price: number };

/** গুদামে থাকা কাগজ। কিছু না লিখলে নাম বা ক্যাটাগরিতে "কাগজ / পেপার / রিম" আছে এমনগুলো */
export async function searchPaper(q0: string): Promise<PaperHit[]> {
  const user = await requirePerm("production.work");
  const whs = await allowedWarehouses(user, { noFair: true });
  if (!whs.length) return [];
  const q = String(q0 ?? "").trim().slice(0, 100);
  const like = `%${likeEscape(q)}%`;
  const r = await db.execute(sql`
    select i.id, m.warehouse_id, m.barcode, coalesce(nullif(i.name_bn, ''), i.name) as name, w.name as warehouse, i.unit, i.purchase_price::float as price, sum(m.qty)::float as have
    from stock_movements m join items i on i.id = m.item_id join warehouses w on w.id = m.warehouse_id left join item_categories c on c.id = i.category_id
    where i.active and not i.is_package and i.item_type = 'product' and m.warehouse_id in (${sql.join(whs.map((w) => sql`${w.id}`), sql`, `)})
      and ${q ? sql`(i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q})` : sql`(i.unit in ('ream', 'sheet') or concat_ws(' ', i.name, i.name_bn, c.name, c.name_bn) ~* '(কাগজ|পেপার|রিম|paper|ream)')`}
    group by i.id, m.warehouse_id, m.barcode, w.name having sum(m.qty) > 0
    order by (i.unit in ('ream', 'sheet')) desc, name, w.name limit 20`);
  return (r.rows as { id: number; warehouse_id: number; barcode: string | null; name: string; warehouse: string; unit: string; price: number; have: number }[]).map((x) => ({
    key: `${x.id}|${x.warehouse_id}|${x.barcode ?? ""}`, itemId: Number(x.id), warehouseId: Number(x.warehouse_id), barcode: x.barcode, name: x.name, warehouse: x.warehouse, unit: x.unit, have: Number(x.have), price: Number(x.price),
  }));
}

export type PaperPick = { itemId: number; warehouseId: number; barcode: string | null; qty: string };
/** স্টকের কাগজ: যাচাই করে খরচের ঘরগুলো, আর গুদাম থেকে কমানোর সারি */
async function paperFromStock(user: CurrentUser, p: PaperPick | null | undefined, date: string) {
  const itemId = idOf(p?.itemId), warehouseId = idOf(p?.warehouseId);
  if (!p || !itemId || !warehouseId) return { error: "কাগজ: স্টকের তালিকা থেকে কাগজ বাছুন" };
  const qty = parseQty(clean(p.qty));
  if (qty === null || qty <= 0n) return { error: "কাগজ: কতটা লেগেছে, লিখুন" };
  if (!(await canUseWarehouse(user, warehouseId))) return { error: "কাগজ: এই গুদামে কাজ করার অনুমতি নেই" };
  const [it] = await db.select({ name: items.name, price: items.purchasePrice, pk: items.isPackage, ty: items.itemType }).from(items).where(eq(items.id, itemId));
  if (!it || it.pk || it.ty !== "product") return { error: "কাগজ: আইটেমটি পাওয়া যায়নি" };
  const amount = mulQtyPrice(qty, parseMoney(it.price) ?? 0n);
  if (amount <= 0n) return { error: `কাগজ: "${it.name}" আইটেমে ক্রয়মূল্য লেখা নেই। আগে আইটেম এডিট করে দাম লিখুন।` };
  const line = { itemId, qtyMilli: qty, barcode: text(p.barcode, 64) };
  const [short] = await stockShortages([line], warehouseId);
  if (short) return { error: `কাগজ: গুদামে আছে ${Number(short.have)}, লিখেছেন ${Number(short.need)}` };
  const [id] = await nextIds("production_costs");
  const rows = await expandStock([{ ...line, unitCost: it.price }]);
  return { cost: { id, kind: "paper", amount: moneyStr(amount), method: "stock", supplierId: null, stockItemId: itemId, stockQty: (Number(qty) / 1000).toFixed(3) }, moves: movementRows(rows, warehouseId, -1, "production_use", id, date) };
}

/* ───────── বই খোঁজা ───────── */
export type BookHit = { id: number; name: string; who: string; sku: string; pages: number; image: string | null; variants: { barcode: string; label: string }[] };

export async function searchProdBooks(q0: string, id0?: number): Promise<BookHit[]> {
  const u = await requireUser();
  if (!u.perms.has("production.work") && !u.perms.has("production.quote")) return [];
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
  /** কবে দিতে হবে */
  due?: string;
  /** ক্লায়েন্টের কাজ এডিটের সময়: কাজের নাম ও শেষ ধাপ */
  title?: string;
  lastStep?: string;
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
  if (p.due && !isDate(p.due)) return { error: "কবে দিতে হবে, সঠিক তারিখ দিন" };
  const [pages, formaPages, innerQty, coverQty] = [int(p.pages), int(p.formaPages), int(p.innerQty), int(p.coverQty)];
  if (pages === null || formaPages === null || innerQty === null || coverQty === null) return { error: "সংখ্যার ঘরে শুধু পূর্ণ সংখ্যা লিখুন" };
  if (!formaPages) return { error: "এক ফর্মায় কয় পৃষ্ঠা, লিখুন" };
  if (!p.id && !innerQty && !coverQty) return { error: "ভিতর বা কভার, অন্তত একটার ছাপার পরিমাণ লিখুন" };
  const names = (l: unknown) => (Array.isArray(l) ? l : []).slice(0, 15).map((x: { id?: unknown; name?: unknown }) => ({ id: idOf(x?.id), name: text(x?.name, 60) })).filter((x): x is { id: number | null; name: string } => Boolean(x.name));
  const lanes = { inner: names(p.inner), cover: names(p.cover) };
  // প্লেট, ছাপা ও বাঁধাই সব অর্ডারে নিজে থেকেই থাকে
  for (const l of ["inner", "cover"] as const) for (const x of lanes[l]) if (isFixedStep(x.name)) return { error: `"${x.name}" ধাপটা নিজে থেকেই আছে। ${l === "inner" ? "ভিতরের" : "কভারের"} ধাপের তালিকা থেকে এটা × চেপে বাদ দিন।` };
  for (const l of ["inner", "cover"] as const) if (new Set(lanes[l].map((x) => x.name)).size !== lanes[l].length) return { error: "একই ধাপের নাম দুবার আছে" };

  // ক্লায়েন্টের কাজে বই থাকে না, তাই বই বাছার যাচাই লাগে না
  const client = p.id ? await loadOrder(p.id).then((o) => (o?.order.customerId ? o : null)) : null;
  const title = client ? text(p.title, 200) : null;
  if (client && !title) return { error: "কাজের নাম লিখুন" };
  const itemId = client ? client.order.itemId : idOf(p.itemId);
  const [it] = itemId ? await db.select({ id: items.id, pk: items.isPackage, ty: items.itemType, active: items.active }).from(items).where(eq(items.id, itemId)) : [];
  if (!client && (!it || it.pk || it.ty !== "product")) return { error: "তালিকা থেকে বই বাছুন" };
  const barcode = text(p.barcode, 64);
  if (barcode) {
    const v = await db.execute(sql`select 1 from item_variants where item_id = ${itemId} and barcode = ${barcode}`);
    if (!v.rows.length) return { error: "বারকোডটি এই বইয়ের নয়" };
  }
  const head = { ...(client ? { title } : {}), docDate: p.date, itemId: itemId!, barcode, edition: text(p.edition, 60), pageCount: pages, formaPages, innerQty, coverQty, note: text(p.note, 2000) };

  if (!p.id) {
    const [id] = await nextIds("production_orders");
    // এই বইয়ের প্লেট আগের কোনো অর্ডারে হয়ে থাকলে সেটাই আবার ব্যবহার হবে
    const pl = await db.execute(sql`select distinct s.lane from production_steps s join production_orders o on o.id = s.order_id
      where o.item_id = ${itemId} and o.customer_id is null and o.status <> 'cancelled' and s.kind = 'plate' and (s.ready or exists (select 1 from production_costs c where c.step_id = s.id))`);
    const has = new Set((pl.rows as { lane: string }[]).map((x) => x.lane));
    const steps = [
      { orderId: id, lane: "inner", seq: 1, kind: "plate", name: "প্লেট (CTP)", ready: has.has("inner") },
      { orderId: id, lane: "inner", seq: 2, kind: "print", name: "ছাপা" },
      ...lanes.inner.map((x, i) => ({ orderId: id, lane: "inner", seq: i + 3, kind: "work", name: x.name })),
      { orderId: id, lane: "cover", seq: 1, kind: "plate", name: "প্লেট (CTP)", ready: has.has("cover") },
      { orderId: id, lane: "cover", seq: 2, kind: "print", name: "ছাপা" },
      ...lanes.cover.map((x, i) => ({ orderId: id, lane: "cover", seq: i + 3, kind: "work", name: x.name })),
      { orderId: id, lane: "final", seq: 1, kind: "bind", name: "বাঁধাই" },
    ];
    await db.batch(asBatch([db.insert(productionOrders).values({ id, ...head, createdBy: user.id }), db.insert(productionSteps).values(steps)]));
    if (p.due && (await pressReady())) await db.execute(sql`update production_orders set due_date = ${p.due}::date where id = ${id}`);
    refresh(id);
    redirect(`/production/${id}?ok=new`);
  }

  const r = await open(p.id, Number(p.version));
  if ("error" in r) return r;
  const { o } = r;
  if (o.order.itemId !== itemId && (o.deliveries.length || o.moves.some((m) => m.kind === "carry"))) return { error: "এই অর্ডারের বই গুদামে গেছে বা মাল অন্য অর্ডারের সাথে আদান-প্রদান হয়েছে, তাই বই বদলানো যাবে না" };
  const used = new Set([...o.jobs.map((x) => x.stepId), ...o.costs.map((x) => x.stepId), ...o.moves.map((x) => x.stepId ?? 0)]);
  const ops: BatchItem<"pg">[] = [];
  const flat = isFlat(o.steps);
  const end = o.steps.find((s) => s.kind === "bind");
  const lastName = text(p.lastStep, 60);
  if (end && lastName && lastName !== end.name) ops.push(db.update(productionSteps).set({ name: lastName }).where(eq(productionSteps.id, end.id)));
  const next: PData["steps"] = o.steps.filter((s) => s.kind !== "work");
  let temp = -1;
  for (const l of flat ? (["inner"] as const) : (["inner", "cover"] as const)) {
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
  if (p.due !== undefined && (p.due || null) !== o.order.due && (await pressReady())) await db.execute(sql`update production_orders set due_date = ${p.due || null}::date where id = ${o.order.id}`);
  redirect(`/production/${o.order.id}?ok=saved`);
}

/* ───────── ধাপের কাজ ───────── */
export type JobInput = {
  stepId: number; date: string; supplierId: string; qty: string; good: string; waste: string; bill: string; billMethod: string;
  paper: string; paperSupplierId: string; paperMethod: string; paperStock?: PaperPick | null; note: string;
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
  const stock = step.kind === "print" && p.paperStock ? await paperFromStock(user, p.paperStock, p.date) : null;
  if (stock && "error" in stock) return { error: stock.error };
  const paper = step.kind === "print" && !stock ? await costOf({ amount: p.paper, method: p.paperMethod, supplierId: p.paperSupplierId }, "কাগজ") : null;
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
      ...(stock ? [db.insert(productionCosts).values({ ...base, ...stock.cost }), db.insert(stockMovements).values(stock.moves)] : []),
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

export type CostInput = { stepId: number; jobId?: number | null; kind: string; date: string; supplierId: string; amount: string; method: string; note: string; paperStock?: PaperPick | null };

/** শুধু খরচ: প্লেটের বিল, পরে আসা বিল, কাগজ, পরিবহন */
export async function addCost(orderId: number, version: number, p: CostInput): Promise<Res> {
  const user = await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const step = r.o.steps.find((s) => s.id === Number(p.stepId));
  if (!step) return { error: "ধাপটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  if (p.kind === "paper" && step.kind === "print" && p.paperStock) {
    const s = await paperFromStock(user, p.paperStock, p.date);
    if ("error" in s) return { error: s.error };
    return commit([{ id: orderId, version }], [db.insert(productionCosts).values({ orderId, stepId: step.id, docDate: p.date, ...s.cost, note: text(p.note, 500), createdBy: user.id }), db.insert(stockMovements).values(s.moves)]);
  }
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
  if (o.order.customerId) return { error: "ক্লায়েন্টের কাজ গুদামে যায় না" };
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

export type ClientDelivery = { date: string; warehouseId: string; qty: string; total: string; paid: string; method: string; note: string; itemize?: boolean };

/** ক্লায়েন্টকে ডেলিভারি: সাথে সাথে তাঁর নামে বিক্রয়ের বিল, আর কাজের আসল খরচ বিক্রিত পণ্যের খরচে */
export async function deliverToClient(orderId: number, version: number, p: ClientDelivery): Promise<Res & { saleId?: number }> {
  const user = await requirePerm("production.send");
  if (!user.perms.has("sales.create")) return { error: "বিল করতে বিক্রয়ের অনুমতি লাগবে" };
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const { o } = r;
  if (!o.order.customerId) return { error: "এটা ক্লায়েন্টের কাজ নয়" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const qty = int(p.qty);
  if (!qty) return { error: "কয়টা দিচ্ছেন, পূর্ণ সংখ্যায় লিখুন" };
  if (qty > o.calc.bind.wait) return { error: `তৈরি আছে ${o.calc.bind.wait}টা` };
  const total = parseMoney(clean(p.total)), paid = parseMoney(clean(p.paid));
  if (total === null || total <= 0n) return { error: "বিলের মোট টাকা লিখুন" };
  if (paid === null || paid < 0n) return { error: "নগদ পাওয়া টাকা ঠিক করে লিখুন" };
  if (paid > total) return { error: "পাওয়া টাকা বিলের চেয়ে বেশি। বেশি টাকা অগ্রিম হিসেবে গ্রহণ পাতায় লিখুন।" };
  const method = paid > 0n ? await checkPayMethod(p.method) : "cash";
  if (!method) return { error: "টাকা কীভাবে পেলেন, বাছুন" };
  const warehouseId = idOf(p.warehouseId);
  if (!warehouseId || !(await canUseWarehouse(user, warehouseId))) return { error: "কোন শাখার বিল, বাছুন" };
  // মোট টাকা হুবহু রাখতে দর উপরের পয়সায়, পার্থক্যটুকু লাইনের ছাড়ে
  const unitCost = o.calc.sendUnit.toFixed(2);
  // ধাপ ভেঙে চাইলে কাগজ, ছাপা, ভাঁজ, সেলাই, বাঁধাই আলাদা লাইনে; প্রতিটা লাইন একই কপি সংখ্যায়, মোট টাকা খরচের অনুপাতে
  const lineOf = (share: bigint, cost: number, remarks: string) => {
    const u = (share + BigInt(qty) - 1n) / BigInt(qty);
    return { itemId: o.order.itemId, qty: `${qty}.000`, unitPrice: moneyStr(u), discount: moneyStr(u * BigInt(qty) - share), lineTotal: moneyStr(share), unitCost: cost.toFixed(2), remarks: remarks.slice(0, 200) };
  };
  // ধাপ ভেঙে: প্রতি কপির দর পয়সায় নিচে, বাকি পয়সা সবচেয়ে বড় লাইনে (ফর্মে যা দেখায় ঠিক তাই)
  const split = p.itemize ? billLines(o.calc.bind.heads, o.steps, Number(total), qty) : [];
  const draftLines = split.length
    ? split.map((x, i) => lineOf(BigInt(x.line), o.calc.sendUnit * x.w, i === 0 ? `${o.order.title} — ${x.name}` : x.name))
    : [lineOf(total, o.calc.sendUnit, o.order.title)];
  const [[saleId], [id]] = await Promise.all([nextIds("sales"), nextIds("production_deliveries")]);
  const lines = draftLines.map((l) => ({ ...l, saleId }));
  const done = await commit(
    [{ id: orderId, version }],
    [
      db.insert(sales).values({ id: saleId, docDate: p.date, warehouseId, customerId: o.order.customerId, subtotal: moneyStr(total), discount: "0.00", total: moneyStr(total), paid: moneyStr(paid), paymentMethod: method, note: text([poNo(orderId), text(p.note, 300)].filter(Boolean).join(" · "), 500), createdBy: user.id }),
      db.insert(saleLines).values(lines),
      db.insert(productionDeliveries).values({ id, orderId, docDate: p.date, warehouseId, qty, unitCost, saleId, note: text(p.note, 500), createdBy: user.id }),
    ],
  );
  if (done.error) return done;
  revalidatePath("/sales");
  return { saleId };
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
  if (!from || from.order.customerId || r.o.order.customerId || from.order.id === orderId || from.order.status === "cancelled" || from.order.itemId !== r.o.order.itemId) return { error: "আগের অর্ডারটি পাওয়া যায়নি" };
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

/* ───────── আগের প্লেট ও আগের মজুদ ───────── */
export async function setPlateReady(orderId: number, version: number, p: { stepId: number; ready: boolean }): Promise<Res> {
  await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const s = r.o.steps.find((x) => x.id === Number(p.stepId) && x.kind === "plate");
  if (!s) return { error: "ধাপটি পাওয়া যায়নি" };
  return commit([{ id: orderId, version }], [db.update(productionSteps).set({ ready: p.ready === true }).where(eq(productionSteps.id, s.id))]);
}

/** সফটওয়্যারে হিসাব শুরুর আগে থেকে পড়ে থাকা মাল। খরচ প্রারম্ভিক ব্যালান্স থেকে আসে, লাভ-ক্ষতিতে যায় না */
export async function addOpening(orderId: number, version: number, p: { stepId: number; date: string; qty: string; unit: string; note: string }): Promise<Res> {
  const user = await requirePerm("production.work");
  const r = await open(orderId, version);
  if ("error" in r) return r;
  const s = r.o.steps.find((x) => x.id === Number(p.stepId) && (x.kind === "print" || x.kind === "work"));
  if (!s) return { error: "ধাপটি পাওয়া যায়নি" };
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const qty = int(p.qty), unit = cash(p.unit);
  if (!qty) return { error: "কয়টা জমা আছে, লিখুন" };
  if (unit === null) return { error: "প্রতিটার খরচ ঠিক করে লিখুন" };
  return commit([{ id: orderId, version }], [db.insert(productionMoves).values({ kind: "open", orderId, stepId: s.id, docDate: p.date, qty, value: moneyStr(mulQtyPrice(BigInt(qty) * 1000n, parseMoney(unit)!)), note: text(p.note, 500), createdBy: user.id })]);
}

export type OpenPart = { qty: string; unit: string; stage: string };
export type OpenRow = { itemId: number; barcode: string; name: string; pages: number; inner: OpenPart; cover: OpenPart; innerPlate: boolean; coverPlate: boolean };

/** একসাথে অনেক বইয়ের আগের প্লেট, ভিতর ও কভার তোলা: প্রতি বইয়ে একটা "আগের মজুদ" অর্ডার */
export async function saveOpeningRows(p: { date: string; steps: { inner: string[]; cover: string[] }; rows: OpenRow[] }): Promise<Res & { saved?: number }> {
  const user = await requirePerm("production.work");
  if (!isDate(p.date)) return { error: "সঠিক তারিখ দিন" };
  const rows = Array.isArray(p.rows) ? p.rows.slice(0, 100) : [];
  if (!rows.length) return { error: "অন্তত একটা বই যোগ করুন" };
  const works = (l: unknown) => [...new Set((Array.isArray(l) ? l : []).slice(0, 15).map((x) => text(x, 60)).filter((x): x is string => Boolean(x) && !isFixedStep(x!)))];
  const names = { inner: works(p.steps?.inner), cover: works(p.steps?.cover) };
  const ids = rows.map((x) => idOf(x.itemId));
  if (ids.some((x) => !x)) return { error: "সব সারিতে বই বাছুন" };
  const uniq = [...new Set(ids as number[])];
  if (uniq.length !== ids.length) return { error: "একই বই দুই সারিতে আছে" };
  const found = await db.select({ id: items.id, pages: items.pageCount }).from(items).where(and(inArray(items.id, uniq), eq(items.isPackage, false), eq(items.itemType, "product")));
  if (found.length !== uniq.length) return { error: "কোনো একটা বই আর আইটেমে নেই। পাতাটি রিফ্রেশ করুন।" };
  const vr = await db.execute(sql`select item_id, barcode from item_variants where item_id in (${sql.join(uniq.map((x) => sql`${x}`), sql`, `)})`);
  const own = new Set((vr.rows as { item_id: number; barcode: string }[]).map((x) => `${x.item_id}|${x.barcode}`));

  const per = 5 + names.inner.length + names.cover.length;
  const [orderIds, stepIds] = await Promise.all([nextIds("production_orders", rows.length), nextIds("production_steps", rows.length * per)]);
  const orders: (typeof productionOrders.$inferInsert)[] = [], steps: (typeof productionSteps.$inferInsert)[] = [], moves: (typeof productionMoves.$inferInsert)[] = [];
  for (const [n, x] of rows.entries()) {
    const orderId = orderIds[n], name = text(x.name, 80) ?? "বই";
    let k = n * per, any = false;
    for (const lane of ["inner", "cover"] as const) {
      const part = x[lane] ?? { qty: "", unit: "", stage: "" };
      const label = lane === "inner" ? "ভিতর" : "কভার";
      const qty = int(part.qty), unit = cash(part.unit);
      if (qty === null) return { error: `${name}: ${label} কয়টা, পূর্ণ সংখ্যায় লিখুন` };
      if (unit === null) return { error: `${name}: ${label} প্রতিটার খরচ ঠিক করে লিখুন` };
      const made = [
        { id: stepIds[k++], orderId, lane, seq: 1, kind: "plate", name: "প্লেট (CTP)", ready: (lane === "inner" ? x.innerPlate : x.coverPlate) === true },
        { id: stepIds[k++], orderId, lane, seq: 2, kind: "print", name: "ছাপা", ready: false },
        ...names[lane].map((nm, i) => ({ id: stepIds[k++], orderId, lane, seq: i + 3, kind: "work", name: nm, ready: false })),
      ];
      steps.push(...made);
      if (qty) {
        any = true;
        const at = made.slice(1).find((s) => s.name === part.stage) ?? made.at(-1)!;
        moves.push({ kind: "open", orderId, stepId: at.id, docDate: p.date, qty, value: moneyStr(mulQtyPrice(BigInt(qty) * 1000n, parseMoney(unit)!)), createdBy: user.id });
      }
    }
    steps.push({ id: stepIds[k++], orderId, lane: "final", seq: 1, kind: "bind", name: "বাঁধাই" });
    if (!any && !x.innerPlate && !x.coverPlate) return { error: `${name}: ভিতর, কভার বা প্লেট, কিছু একটা দিন` };
    const bc = text(x.barcode, 64);
    // শুধু প্লেট থাকলে করার কিছু বাকি নেই, তাই "শেষ"; পরের অর্ডার প্লেটটা নিজেই চিনবে
    orders.push({ id: orderId, docDate: p.date, itemId: ids[n]!, barcode: bc && own.has(`${ids[n]}|${bc}`) ? bc : null, edition: any ? "আগের মজুদ" : "আগের প্লেট", pageCount: found.find((f) => f.id === ids[n])?.pages ?? 0, status: any ? "running" : "done", createdBy: user.id });
  }
  await db.batch(asBatch([db.insert(productionOrders).values(orders), db.insert(productionSteps).values(steps), ...(moves.length ? [db.insert(productionMoves).values(moves)] : [])]));
  refresh();
  return { saved: rows.length };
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
    if (m.kind === "open" && !fits(o, { moves: o.moves.filter((x) => x.id !== id) })) return { error: NEXT };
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
    if (d.saleId) {
      if (!user.perms.has("sales.modify")) return { error: "বিল বাতিলের অনুমতি নেই" };
      const [ret] = await db.select({ id: saleReturns.id }).from(saleReturns).where(eq(saleReturns.saleId, d.saleId)).limit(1);
      if (ret) return { error: "এই বিলে ফেরত লেখা আছে, তাই ডেলিভারি মোছা যাবে না" };
      const x = await commit(lock, [db.delete(productionDeliveries).where(eq(productionDeliveries.id, id)), db.update(sales).set({ status: "void", updatedAt: new Date() }).where(eq(sales.id, d.saleId))]);
      revalidatePath("/sales");
      return x;
    }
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
  if (o.calc.bind.wait) return { error: `বাঁধাই শেষ ${o.calc.bind.wait}টা ${o.order.customerId ? "ক্লায়েন্টকে দেওয়া" : "বই গুদামে পাঠানো"} বাকি` };
  const res = o.calc.residual;
  return commit(lock, [
    set("done"),
    ...(res ? [db.insert(productionMoves).values({ kind: "diff", orderId, docDate: p.date, qty: 0, value: res.toFixed(2), createdBy: user.id })] : []),
  ]);
}
