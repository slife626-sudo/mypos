import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { PaperUse } from "./press-calc";
import { calcProduction, type Calc, type Lane, type PCost, type PData, type PDelivery, type PJob, type PMove, type PStep, type StepKind } from "./production-calc";

export type ProdOrder = {
  id: number;
  date: string;
  itemId: number;
  title: string;
  sku: string;
  image: string | null;
  barcode: string | null;
  edition: string | null;
  pages: number;
  formaPages: number;
  innerQty: number;
  coverQty: number;
  note: string | null;
  status: "running" | "done" | "cancelled";
  version: number;
  by: string | null;
  /** ক্লায়েন্টের কাজ হলে */
  customerId: number | null;
  customer: string | null;
  customerPhone: string | null;
  quoteId: number | null;
  /** কবে দেওয়ার কথা, জরুরি, হাতে লেখা কাগজ (sql/production-6.sql; না চালালে খালি) */
  due: string | null;
  rush: boolean;
  papers: PaperUse[] | null;
};
export type ProdJob = PJob & { date: string; supplierId: number | null; supplier: string | null; note: string | null; receipts: { id: number; date: string; good: number; waste: number }[] };
export type ProdCost = PCost & { id: number; jobId: number | null; date: string; supplierId: number | null; supplier: string | null; method: string; note: string | null; stockItem: string | null; stockQty: number | null; stockUnit: string | null };
export type ProdDelivery = PDelivery & { id: number; date: string; warehouseId: number; warehouse: string; note: string | null; saleId: number | null; saleTotal: number; saleStatus: string | null };
export type ProdMove = PMove & { id: number; date: string; note: string | null; otherOrder: number | null };
export type ProdFull = { order: ProdOrder; steps: PStep[]; jobs: ProdJob[]; costs: ProdCost[]; deliveries: ProdDelivery[]; moves: ProdMove[]; calc: Calc };

const N = (v: unknown) => Number(v ?? 0) || 0;
const list = (ids: number[]) => sql.join(ids.map((x) => sql`${x}`), sql`, `);

/** sql/production.sql ও production-2.sql চালানো হয়েছে কি না */
export async function productionReady(): Promise<boolean> {
  const r = await db.execute(sql`select exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'production_steps' and column_name = 'ready') and to_regclass('production_quotes') is not null and to_regclass('production_moves') is not null as ok`);
  return Boolean((r.rows[0] as { ok: boolean }).ok);
}

/** অর্ডারগুলো, সব ধাপ-কাজ-খরচ ও হিসাবসহ (একটার জন্যও, তালিকার জন্যও) */
export async function loadProduction(where: SQL, order: SQL = sql`o.doc_date desc, o.id desc`, limit = 500): Promise<ProdFull[]> {
  const o = await db.execute(sql`
    select o.id, o.doc_date::text as date, o.item_id as "itemId", coalesce(nullif(o.title, ''), nullif(i.name_bn, ''), i.name) as title, i.sku, i.image_url as image, o.barcode, o.edition,
           o.page_count as pages, o.forma_pages as "formaPages", o.inner_qty as "innerQty", o.cover_qty as "coverQty", o.note, o.status, o.version, u.full_name as by,
           o.customer_id as "customerId", cu.name as customer, cu.phone as "customerPhone", o.quote_id as "quoteId",
           to_jsonb(o) ->> 'due_date' as due, coalesce((to_jsonb(o) ->> 'rush')::boolean, false) as rush, to_jsonb(o) -> 'papers' as papers
    from production_orders o join items i on i.id = o.item_id left join users u on u.id = o.created_by left join customers cu on cu.id = o.customer_id
    where ${where} order by ${order} limit ${limit}`);
  const orders = (o.rows as ProdOrder[]).map((x) => ({
    ...x, id: N(x.id), itemId: N(x.itemId), pages: N(x.pages), formaPages: N(x.formaPages), innerQty: N(x.innerQty), coverQty: N(x.coverQty), version: N(x.version),
    customerId: x.customerId == null ? null : N(x.customerId), quoteId: x.quoteId == null ? null : N(x.quoteId), papers: Array.isArray(x.papers) ? x.papers : null,
  }));
  if (!orders.length) return [];
  const ids = list(orders.map((x) => x.id));
  const [st, jb, co, de, mo] = await Promise.all([
    db.execute(sql`select id, order_id, lane, seq, kind, name, ready from production_steps where order_id in (${ids}) order by lane, seq`),
    db.execute(sql`
      select j.id, j.order_id, j.step_id, j.doc_date::text as date, j.supplier_id, s.name as supplier, j.qty, j.note,
             coalesce((select json_agg(json_build_object('id', r.id, 'date', r.doc_date::text, 'good', r.good, 'waste', r.waste) order by r.doc_date, r.id)
                       from production_receipts r where r.job_id = j.id), '[]'::json) as receipts
      from production_jobs j left join suppliers s on s.id = j.supplier_id where j.order_id in (${ids}) order by j.doc_date, j.id`),
    db.execute(sql`
      select c.id, c.order_id, c.step_id, c.job_id, c.kind, c.doc_date::text as date, c.supplier_id, s.name as supplier, c.amount::float as amount, c.method, c.note,
             coalesce(nullif(i.name_bn, ''), i.name) as stock_item, c.stock_qty::float as stock_qty, i.unit as stock_unit
      from production_costs c left join suppliers s on s.id = c.supplier_id left join items i on i.id = c.stock_item_id where c.order_id in (${ids}) order by c.doc_date, c.id`),
    db.execute(sql`
      select d.id, d.order_id, d.doc_date::text as date, d.warehouse_id, w.name as warehouse, d.qty, d.unit_cost::float as unit_cost, d.note, d.sale_id, sa.total::float as sale_total, sa.status as sale_status
      from production_deliveries d join warehouses w on w.id = d.warehouse_id left join sales sa on sa.id = d.sale_id where d.order_id in (${ids}) order by d.doc_date, d.id`),
    db.execute(sql`
      select m.id, m.kind, m.order_id, m.step_id, m.to_order_id, m.to_step_id, m.doc_date::text as date, m.qty, m.value::float as value, m.note
      from production_moves m where m.order_id in (${ids}) or m.to_order_id in (${ids}) order by m.doc_date, m.id`),
  ]);
  type R = Record<string, unknown>;
  const S = (v: unknown) => (v == null ? null : String(v));
  const I = (v: unknown) => (v == null ? null : N(v));
  const of = (rows: unknown[], id: number, k = "order_id") => (rows as R[]).filter((r) => N(r[k]) === id);
  return orders.map((order) => {
    const steps: PStep[] = of(st.rows, order.id).map((r) => ({ id: N(r.id), lane: r.lane as Lane, seq: N(r.seq), kind: r.kind as StepKind, name: String(r.name), ready: Boolean(r.ready) }));
    const jobs: ProdJob[] = of(jb.rows, order.id).map((r) => {
      const receipts = r.receipts as ProdJob["receipts"];
      return {
        id: N(r.id), stepId: N(r.step_id), date: String(r.date), supplierId: I(r.supplier_id), supplier: S(r.supplier), qty: N(r.qty), note: S(r.note), receipts,
        good: receipts.reduce((a, x) => a + N(x.good), 0), waste: receipts.reduce((a, x) => a + N(x.waste), 0),
      };
    });
    const costs: ProdCost[] = of(co.rows, order.id).map((r) => ({
      id: N(r.id), stepId: N(r.step_id), jobId: I(r.job_id), kind: r.kind as PCost["kind"], date: String(r.date), supplierId: I(r.supplier_id), supplier: S(r.supplier), amount: N(r.amount), method: String(r.method), note: S(r.note), stockItem: S(r.stock_item), stockQty: r.stock_qty == null ? null : N(r.stock_qty), stockUnit: S(r.stock_unit),
    }));
    const deliveries: ProdDelivery[] = of(de.rows, order.id).map((r) => ({
      id: N(r.id), date: String(r.date), warehouseId: N(r.warehouse_id), warehouse: String(r.warehouse), qty: N(r.qty), unitCost: N(r.unit_cost), note: S(r.note), saleId: I(r.sale_id), saleTotal: N(r.sale_total), saleStatus: S(r.sale_status),
    }));
    const mv = (r: R, dir: "in" | "out"): ProdMove => ({
      id: N(r.id), kind: r.kind as PMove["kind"], dir, stepId: I(dir === "in" ? r.to_step_id : r.step_id), otherOrder: I(dir === "in" ? r.order_id : r.to_order_id), qty: N(r.qty), value: N(r.value), date: String(r.date), note: S(r.note),
    });
    const moves = [...of(mo.rows, order.id).map((r) => (r.kind === "open" ? { ...mv(r, "out"), dir: "in" as const } : mv(r, "out"))), ...of(mo.rows, order.id, "to_order_id").map((r) => mv(r, "in"))];
    return { order, steps, jobs, costs, deliveries, moves, calc: calcProduction({ steps, jobs, costs, deliveries, moves } satisfies PData) };
  });
}

export const loadOrder = async (id: number) => (await loadProduction(sql`o.id = ${id}`))[0] ?? null;

/** হিসাবের খাতায় উৎপাদনাধীন মালের ব্যালান্স (টেবিল/খাত না থাকলে ০) */
export async function wipBalance(upto: string): Promise<number> {
  const r = await db.execute(sql`select coalesce(sum(l.debit - l.credit), 0)::float as v
    from journal_lines l join journal_entries e on e.id = l.entry_id join accounts a on a.id = l.account_id
    where a.sys_key = 'wip' and e.doc_date <= ${upto}`);
  return N((r.rows[0] as { v: number }).v);
}
