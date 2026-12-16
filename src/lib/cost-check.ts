import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * ক্রয়মূল্যের গরমিল: বিক্রিতে এমন ক্রয়মূল্য বসে আছে, যে দরে ওই বই এখন কোনো ক্রয়েই নেই।
 * যেভাবে হয়: ভুল দরে ক্রয় সেভ → সেই দরে বিক্রি → পরে ক্রয়টা এডিট বা বাতিল। বিক্রিতে পুরনো দরটাই থেকে যায়।
 * আলাদা দরে সত্যিকারের কেনা (৪০০ ও ৪৫০) থাকলে দুটোই ক্রয়ে পাওয়া যায় — সেগুলো এখানে আসে না।
 */
export type CostMismatch = {
  itemId: number;
  sku: string;
  name: string;
  /** বিক্রিতে বসা দর */
  cost: string;
  /** কয় কপি (ফেরত বাদে) */
  qty: number;
  sales: number;
  from: string;
  to: string;
  /** ওই বইয়ের আসল ক্রয়ের দরগুলো — সবচেয়ে সাম্প্রতিক আগে */
  options: { cost: string; qty: number; last: string }[];
};

/** স্টকে যে দরে ঢুকেছে: ক্রয়, নিজেদের প্রোডাকশন, আর যোগ করা সমন্বয় / ওপেনিং স্টক */
const IN = sql`(b.ref_type in ('purchase', 'production') or (b.ref_type in ('adjust', 'opening') and b.qty > 0))`;

export async function costMismatches(warehouseIds: number[]): Promise<CostMismatch[]> {
  if (!warehouseIds.length) return [];
  const wh = sql.join(warehouseIds.map((x) => sql`${x}`), sql`, `);
  const r = await db.execute(sql`
    with bad as (
      select m.item_id, m.unit_cost, -sum(m.qty) as q, count(distinct m.ref_id) filter (where m.ref_type = 'sale') as n, min(m.doc_date) as d1, max(m.doc_date) as d2
      from stock_movements m
      where m.ref_type in ('sale', 'sale_return') and m.warehouse_id in (${wh})
        and exists (select 1 from stock_movements b where b.item_id = m.item_id and b.ref_type in ('purchase', 'production'))
        and not exists (select 1 from stock_movements b where b.item_id = m.item_id and b.unit_cost = m.unit_cost and ${IN})
      group by 1, 2)
    select bad.item_id, bad.unit_cost::text as cost, bad.q::float as q, bad.n::int as n, bad.d1::text as d1, bad.d2::text as d2,
           i.sku, coalesce(nullif(i.name_bn, ''), i.name) as name,
           (select jsonb_agg(jsonb_build_object('cost', o.unit_cost::text, 'qty', o.q, 'last', o.d) order by o.d desc, o.unit_cost desc)
              from (select b.unit_cost, sum(b.qty) as q, max(b.doc_date) as d from stock_movements b where b.item_id = bad.item_id and ${IN} group by 1) o) as opts
    from bad join items i on i.id = bad.item_id
    order by bad.d2 desc, name limit 200`);
  type R = { item_id: number; cost: string; q: number; n: number; d1: string; d2: string; sku: string; name: string; opts: { cost: string; qty: number; last: string }[] | null };
  return (r.rows as R[]).map((x) => ({
    itemId: Number(x.item_id),
    sku: x.sku,
    name: x.name,
    cost: x.cost,
    qty: Number(x.q),
    sales: Number(x.n),
    from: x.d1,
    to: x.d2,
    options: (x.opts ?? []).map((o) => ({ cost: String(o.cost), qty: Number(o.qty), last: String(o.last) })),
  }));
}
