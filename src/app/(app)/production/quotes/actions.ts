"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { customers, items, productionOrders, productionQuotes, productionRateSets, productionSteps } from "@/db/schema";
import { quickAddParty } from "@/app/(app)/parties/actions";
import { requirePerm } from "@/lib/auth";
import { asBatch } from "@/lib/doc-actions";
import { isDate, nextIds, todayDhaka } from "@/lib/docs";
import { loadOrder } from "@/lib/production";
import { isFixedStep, isFlat } from "@/lib/production-calc";
import { pressReady } from "@/lib/press";
import { rateItems } from "@/lib/rate-items";
import { cleanLines, cleanOpts, freshLines, qn, quoteCalc, type QLine, type QOpts, type QShape } from "@/lib/quote-calc";

export type QuoteInput = {
  id?: number;
  date: string;
  kind: "client" | "own";
  shape: QShape;
  title: string;
  spec: string;
  itemId: number | null;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  qty: string;
  pages: string;
  formaPages: string;
  lines: QLine[];
  opts: QOpts;
  note: string;
};
type Fail = { ok: false; error: string };
const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const whole = (v: unknown) => {
  const n = qn(v);
  return Number.isInteger(n) && n <= 10_000_000 ? n : null;
};
const refresh = (id?: number) => {
  revalidatePath("/production/quotes");
  if (id) revalidatePath(`/production/quotes/${id}`);
};

export async function saveQuote(p: QuoteInput): Promise<{ ok: true; id: number } | Fail> {
  const user = await requirePerm("production.quote");
  if (!isDate(p.date)) return { ok: false, error: "সঠিক তারিখ দিন" };
  const kind = p.kind === "own" ? "own" : "client";
  const shape: QShape = p.shape === "flat" ? "flat" : "book";
  const title = text(p.title, 200);
  if (!title) return { ok: false, error: kind === "own" ? "কোন বই, বাছুন" : "কাজের নাম লিখুন (যেমন: দেয়াল ক্যালেন্ডার ২০২৭)" };
  const [qty, pages, formaPages] = [whole(p.qty), whole(p.pages), whole(p.formaPages)];
  if (!qty) return { ok: false, error: "কত কপি, পূর্ণ সংখ্যায় লিখুন" };
  if (pages === null || formaPages === null) return { ok: false, error: "পৃষ্ঠার সংখ্যা ঠিক করে লিখুন" };
  const { lines, bad } = cleanLines(p.lines);
  if (bad) return { ok: false, error: `"${bad}" লাইনের দর সংখ্যায় লিখুন` };
  if (!lines.length) return { ok: false, error: "খরচের অন্তত একটা লাইন রাখুন" };
  const o = cleanOpts(p.opts);
  if (o.bad) return { ok: false, error: `${o.bad} সংখ্যায় লিখুন` };
  let itemId: number | null = null;
  if (kind === "own") {
    const [it] = p.itemId ? await db.select({ id: items.id }).from(items).where(and(eq(items.id, Number(p.itemId)), eq(items.itemType, "product"), eq(items.isPackage, false))) : [];
    itemId = it?.id ?? null;
  }
  let customerId: number | null = null;
  if (kind === "client" && p.customerId) {
    const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, Number(p.customerId)));
    if (!c) return { ok: false, error: "কাস্টমার পাওয়া যায়নি" };
    customerId = c.id;
  }
  const c = quoteCalc({ shape, qty, pages, formaPages: formaPages || 16, lines, opts: o.opts });
  const row = {
    docDate: p.date, kind, shape, title, spec: text(p.spec, 2000), itemId, customerId,
    customerName: kind === "client" ? text(p.customerName, 200) : null, customerPhone: kind === "client" ? text(p.customerPhone, 50) : null,
    qty, pages, formaPages: formaPages || 16, lines, opts: o.opts, costTotal: c.cost.toFixed(2), priceTotal: c.price.toFixed(2), note: text(p.note, 2000), updatedAt: new Date(),
  };
  if (!p.id) {
    const [r] = await db.insert(productionQuotes).values({ ...row, createdBy: user.id }).returning({ id: productionQuotes.id });
    refresh(r.id);
    return { ok: true, id: r.id };
  }
  const r = await db.update(productionQuotes).set(row).where(and(eq(productionQuotes.id, p.id), sql`${productionQuotes.status} <> 'accepted'`)).returning({ id: productionQuotes.id });
  if (!r.length) return { ok: false, error: "কাজ শুরু হয়ে গেছে, তাই এই হিসাব আর বদলানো যাবে না। দরকার হলে এটা থেকে নতুন হিসাব বানান।" };
  refresh(p.id);
  return { ok: true, id: p.id };
}

const platesSql = (itemId: number) => sql`select distinct s.lane from production_steps s join production_orders o on o.id = s.order_id
      where o.item_id = ${itemId} and o.customer_id is null and o.status <> 'cancelled' and s.kind = 'plate' and (s.ready or exists (select 1 from production_costs c where c.step_id = s.id))`;
export type BookFacts = { plates: string[]; price: number; /** গড় ছাড় % */ disc: number; /** মাসে কত বিক্রি */ month: number };
/** নিজের বই: কোন প্লেট বানানো আছে, গায়ের দাম, গড়ে কত ছাড়ে কত বিক্রি হয় */
export async function bookFacts(itemId: number): Promise<BookFacts> {
  await requirePerm("production.quote");
  const id = Number.isInteger(itemId) && itemId > 0 && itemId < 2e9 ? itemId : 0;
  const [pl, r] = await Promise.all([
    db.execute(platesSql(id)),
    db.execute(sql`select i.sale_price::float as price, coalesce(x.qty, 0)::float as qty, coalesce(x.net, 0)::float as net, coalesce(x.gross, 0)::float as gross,
        coalesce((select least(90, greatest(15, current_date - min(m.doc_date))) from stock_movements m where m.item_id = i.id), 90)::int as days
      from items i left join lateral (select sum(l.qty) as qty, sum(l.line_total) as net, sum(l.qty * l.unit_price) as gross from sale_lines l join sales s on s.id = l.sale_id where l.item_id = i.id and s.status = 'posted' and s.doc_date > current_date - 90) x on true
      where i.id = ${id}`),
  ]);
  const x = r.rows[0] as { price: number; qty: number; net: number; gross: number; days: number } | undefined;
  return { plates: (pl.rows as { lane: string }[]).map((y) => y.lane), price: x?.price ?? 0, disc: x && x.gross > 0 ? Math.max(0, Math.round((1 - x.net / x.gross) * 1000) / 10) : 0, month: x ? Math.round((x.qty / x.days) * 300) / 10 : 0 };
}

/* ───────── কোথা থেকে শুরু ───────── */
export type QuoteStart = { shape: QShape; pages: number; formaPages: number; lines: QLine[]; qty: number; title: string; spec: string; markup: string; geo?: QOpts["geo"]; /** তালিকার নতুন দরে কয়টা লাইন বদলেছে */ changed: number };

/** set:3 = সেভ করা দর, quote:5 = আগের হিসাব, order:7 = আগের কাজের আসল খরচ */
export async function loadQuoteStart(key: string): Promise<QuoteStart | null> {
  await requirePerm("production.quote");
  const [t, s] = String(key).split(":");
  const id = Number(s);
  if (!Number.isInteger(id) || id <= 0 || id > 2e9) return null;
  if (t === "set") {
    const [r] = await db.select().from(productionRateSets).where(eq(productionRateSets.id, id));
    return r ? { shape: r.shape as QShape, pages: 0, formaPages: r.formaPages, ...freshLines(cleanLines(r.lines).lines, (await rateItems()) ?? []), qty: 0, title: "", spec: "", markup: "" } : null;
  }
  if (t === "quote") {
    const [r] = await db.select().from(productionQuotes).where(eq(productionQuotes.id, id));
    return r ? { shape: r.shape as QShape, pages: r.pages, formaPages: r.formaPages, ...freshLines(cleanLines(r.lines).lines, (await rateItems()) ?? []), qty: r.qty, title: r.title, spec: r.spec ?? "", markup: cleanOpts(r.opts).opts.markup, geo: cleanOpts(r.opts).opts.geo } : null;
  }
  if (t !== "order") return null;
  const o = await loadOrder(id);
  if (!o) return null;
  const flat = isFlat(o.steps);
  const lines: QLine[] = [];
  const add = (l: Omit<QLine, "per" | "waste" | "rate" | "on"> & { rate: number; on?: boolean }) => lines.push({ ...l, rate: l.rate ? String(Math.round(l.rate * 10000) / 10000) : "", per: "", waste: "", on: l.on ?? true });
  const sum = (f: (c: (typeof o.costs)[number]) => boolean) => o.costs.filter(f).reduce((a, c) => a + c.amount, 0);
  for (const lane of ["inner", "cover", "final"] as const) {
    const pre = flat || lane === "final" ? "" : lane === "inner" ? "ভিতরের " : "কভারের ";
    for (const st of o.steps.filter((x) => x.lane === lane).sort((a, b) => a.seq - b.seq)) {
      const given = o.calc.steps.get(st.id)?.given || 1;
      const work = sum((c) => c.stepId === st.id && c.kind === "work");
      if (st.kind === "plate") add({ lane, step: "plate", name: `${pre}প্লেট`, basis: "once", rate: work, on: work > 0 || !st.ready });
      else if (st.kind === "print") {
        add({ lane, step: "paper", name: `${pre}কাগজ`, basis: "copy", rate: sum((c) => c.stepId === st.id && c.kind === "paper") / given });
        add({ lane, step: "print", name: flat ? "ছাপা" : lane === "inner" ? "ভিতর ছাপা" : "কভার ছাপা", basis: "copy", rate: work / given });
      } else add({ lane, step: st.kind === "bind" ? "bind" : "work", name: st.name, basis: "copy", rate: work / given });
    }
  }
  const other = sum((c) => c.kind === "other");
  add({ lane: "final", step: "other", name: "পরিবহন ও অন্যান্য", basis: "once", rate: other });
  const qty = flat ? o.order.innerQty : Math.min(...[o.order.innerQty, o.order.coverQty].filter((n) => n > 0), Infinity);
  return { shape: flat ? "flat" : "book", pages: o.order.pages, formaPages: o.order.formaPages, lines, qty: Number.isFinite(qty) ? qty : 0, title: o.order.customerId ? o.order.title : "", spec: "", markup: "", changed: 0 };
}

/* ───────── দরের তালিকা ───────── */
export async function saveRateSet(p: { name: string; shape: QShape; formaPages: string; lines: QLine[] }): Promise<{ ok: true; id: number } | Fail> {
  await requirePerm("production.quote");
  const name = text(p.name, 80);
  if (!name) return { ok: false, error: "তালিকার একটা নাম দিন" };
  const { lines, bad } = cleanLines(p.lines);
  if (bad) return { ok: false, error: `"${bad}" লাইনের দর সংখ্যায় লিখুন` };
  const row = { name, shape: p.shape === "flat" ? "flat" : "book", formaPages: whole(p.formaPages) || 16, lines, updatedAt: new Date() };
  const [r] = await db.insert(productionRateSets).values(row).onConflictDoUpdate({ target: productionRateSets.name, set: row }).returning({ id: productionRateSets.id });
  refresh();
  return { ok: true, id: r.id };
}
export async function deleteRateSet(id: number): Promise<void> {
  await requirePerm("production.quote");
  await db.delete(productionRateSets).where(eq(productionRateSets.id, Number(id) || 0));
  refresh();
}

/* ───────── অবস্থা ───────── */
export async function setQuoteStatus(id: number, st: "open" | "lost" | "delete"): Promise<{ ok: true } | Fail> {
  await requirePerm("production.quote");
  const mine = and(eq(productionQuotes.id, Number(id) || 0), sql`${productionQuotes.status} <> 'accepted'`);
  if (st === "delete") await db.delete(productionQuotes).where(mine);
  else await db.update(productionQuotes).set({ status: st === "lost" ? "lost" : "open", updatedAt: new Date() }).where(mine);
  refresh(id);
  return { ok: true };
}

/** রাজি হলে: হিসাব থেকে প্রোডাকশনের অর্ডার (ধাপগুলো হিসাবের লাইন থেকে) */
export async function acceptQuote(id: number, due = ""): Promise<{ ok: true; orderId: number } | Fail> {
  const user = await requirePerm("production.work");
  if (!user.perms.has("production.quote")) return { ok: false, error: "কোটেশনের অনুমতি নেই" };
  if (due && !isDate(due)) return { ok: false, error: "কবে দিতে হবে, সঠিক তারিখ দিন" };
  const [q] = await db.select().from(productionQuotes).where(eq(productionQuotes.id, Number(id) || 0));
  if (!q) return { ok: false, error: "হিসাবটি পাওয়া যায়নি" };
  if (q.status === "accepted") return { ok: false, error: "এই হিসাব থেকে কাজ আগেই শুরু হয়েছে" };
  const client = q.kind === "client";
  let customerId = q.customerId;
  let itemId = q.itemId;
  if (client) {
    if (!customerId) {
      if (!q.customerName) return { ok: false, error: "কাজ শুরু করতে কাস্টমারের নাম লাগবে। নাম দিয়ে সেভ করুন।" };
      const r = await quickAddParty("customer", { name: q.customerName, phone: q.customerPhone ?? "", address: "" });
      if (!r.ok) return { ok: false, error: `কাস্টমার যোগ করা যায়নি: ${r.error}` };
      customerId = r.id;
    }
    const [it] = await db.select({ id: items.id }).from(items).where(eq(items.sku, "PRINT-JOB"));
    if (!it) return { ok: false, error: "production-3.sql পুরোটা চালানো হয়নি (PRINT-JOB আইটেম নেই)" };
    itemId = it.id;
  } else if (!itemId) return { ok: false, error: "কাজ শুরু করতে তালিকা থেকে বইটা বাছুন। নতুন বই হলে আগে আইটেমে যোগ করুন।" };

  const lines = cleanLines(q.lines).lines.filter((l) => l.on);
  const flat = q.shape === "flat";
  const works = (lane: string) => [...new Set(lines.filter((l) => l.lane === lane && l.step === "work" && !isFixedStep(l.name)).map((l) => l.name))];
  const ready = new Set<string>();
  if (!client) {
    const pl = await db.execute(platesSql(itemId!));
    for (const x of pl.rows as { lane: string }[]) ready.add(x.lane);
  }
  const [orderId] = await nextIds("production_orders");
  const lane = (l: "inner" | "cover") => [
    { orderId, lane: l, seq: 1, kind: "plate", name: "প্লেট (CTP)", ready: ready.has(l) },
    { orderId, lane: l, seq: 2, kind: "print", name: "ছাপা" },
    ...works(l).map((name, i) => ({ orderId, lane: l, seq: i + 3, kind: "work", name })),
  ];
  const bind = lines.find((l) => l.step === "bind")?.name ?? (flat ? "কাটিং ও প্যাকিং" : "বাঁধাই");
  try {
    await db.batch(
      asBatch([
        db.insert(productionOrders).values({
          id: orderId, docDate: todayDhaka(), itemId: itemId!, customerId: client ? customerId : null, title: client ? q.title : null, quoteId: q.id, pageCount: q.pages, formaPages: q.formaPages,
          innerQty: q.qty, coverQty: flat ? 0 : q.qty, note: q.spec, createdBy: user.id,
        }),
        db.insert(productionSteps).values([...lane("inner"), ...(flat ? [] : lane("cover")), { orderId, lane: "final", seq: 1, kind: "bind", name: bind }]),
        // দুবার চাপলে দ্বিতীয়বার এখানে আটকায়: accepted হয়ে গেলে ০ সারি, তখন ভাগে শূন্য দিয়ে পুরোটা বাতিল
        db.execute(sql`with u as (update production_quotes set status = 'accepted', order_id = ${orderId}, customer_id = ${client ? customerId : null}, updated_at = now() where id = ${q.id} and status <> 'accepted' returning 1) select 1 / (select count(*) from u)`),
      ]),
    );
  } catch (e) {
    if (/division by zero/.test(String((e as Error)?.message) + String((e as { cause?: Error })?.cause?.message))) return { ok: false, error: "এই হিসাব থেকে কাজ আগেই শুরু হয়েছে" };
    throw e;
  }
  if (due && (await pressReady())) await db.execute(sql`update production_orders set due_date = ${due}::date where id = ${orderId}`);
  refresh(q.id);
  for (const x of ["/production", "/production/today", "/production/schedule", "/production/paper"]) revalidatePath(x);
  return { ok: true, orderId };
}
