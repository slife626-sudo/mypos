import { sql } from "drizzle-orm";
import { db } from "@/db";
import { attachReady } from "@/lib/attachments";
import { TIERS } from "./tiers";

/** বইমেলা: মেলা = একটা অস্থায়ী গুদাম (কোড FAIR-…), শেষে বাকি বই গুনে বিক্রি বের হয় */
export type Fair = {
  id: number;
  name: string;
  place: string | null;
  start_date: string;
  end_date: string | null;
  manager: string | null;
  note: string | null;
  warehouse_id: number;
  home_warehouse_id: number;
  home_name: string;
  discount_pct: number;
  /** প্রাইস লিস্টের ক্যাটাগরি (fairs-2.sql); খালি = সব বইয়ে discount_pct */
  price_tier: string | null;
  status: "open" | "closed";
  return_transfer_id: number | null;
  gift_adjust_id: number | null;
  damage_adjust_id: number | null;
  customer_id: number | null;
  sale_id: number | null;
  expected: number | null;
  received: number | null;
  closed_at: string | null;
  created_at: string;
};

let ready: boolean | null = null;
export async function fairsReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select to_regclass('public.fair_counts') is not null and exists (select 1 from information_schema.columns where table_name = 'vouchers' and column_name = 'fair_id') as ok`);
  ready = Boolean((r.rows[0] as { ok: boolean }).ok);
  return ready;
}

const FAIR_COLS = sql`f.id, f.name, f.place, f.start_date::text, f.end_date::text, f.manager, f.note, f.warehouse_id, f.home_warehouse_id,
  coalesce(nullif(hw.name_bn, ''), hw.name) as home_name, f.discount_pct::float as discount_pct, nullif(to_jsonb(f) ->> 'price_tier', '') as price_tier, f.status, f.return_transfer_id, f.gift_adjust_id, f.damage_adjust_id, f.customer_id,
  f.sale_id, f.expected::float as expected, f.received::float as received, f.closed_at::text, f.created_at::text`;

export async function getFair(id: number): Promise<Fair | null> {
  if (!Number.isInteger(id) || id <= 0 || !(await fairsReady())) return null;
  const r = await db.execute(sql`select ${FAIR_COLS} from fairs f join warehouses hw on hw.id = f.home_warehouse_id where f.id = ${id}`);
  return (r.rows[0] as Fair | undefined) ?? null;
}

export async function listFairs(): Promise<(Fair & { sent: number; exp: number; cogs: number })[]> {
  if (!(await fairsReady())) return [];
  const r = await db.execute(sql`select ${FAIR_COLS},
      coalesce((select sum(tl.qty) from transfers t join transfer_lines tl on tl.transfer_id = t.id where t.to_warehouse_id = f.warehouse_id and t.status = 'received'
        and t.created_at >= f.created_at and t.created_at < least(coalesce((select min(n.created_at) from fairs n where n.warehouse_id = f.warehouse_id and n.created_at > f.created_at), 'infinity'), coalesce(f.closed_at + interval '1 minute', 'infinity'))), 0)::float as sent,
      coalesce((select sum(v.amount) from vouchers v where v.fair_id = f.id and v.kind = 'expense' and v.status = 'posted'), 0)::float as exp,
      coalesce((select sum(sl.qty * sl.unit_cost) from sale_lines sl where sl.sale_id = f.sale_id), 0)::float
        + coalesce((select -sum(l.qty * l.unit_cost) from stock_adjustment_lines l where l.adjustment_id in (f.gift_adjust_id, f.damage_adjust_id)), 0)::float as cogs
    from fairs f join warehouses hw on hw.id = f.home_warehouse_id
    order by f.warehouse_id, f.start_date desc, f.id desc`);
  return r.rows as (Fair & { sent: number; exp: number; cogs: number })[];
}

export async function openFairs(): Promise<{ id: number; name: string }[]> {
  if (!(await fairsReady())) return [];
  const r = await db.execute(sql`select id, name from fairs where status = 'open' order by start_date desc, id desc`);
  return r.rows as { id: number; name: string }[];
}

/** গন্তব্য গুদামটা খোলা কোনো মেলার কি না (মেলায় পাঠালে সাথে সাথে গ্রহণ হয়) */
export async function fairOfWarehouse(warehouseId: number): Promise<number | null> {
  if (!(await fairsReady())) return null;
  const r = await db.execute(sql`select id from fairs where warehouse_id = ${warehouseId} and status = 'open' limit 1`);
  return (r.rows[0] as { id: number } | undefined)?.id ?? null;
}

/**
 * একই মেলা প্রতি বছর একই গুদামে হয়: কোন ট্রান্সফার এই বছরের, সেটা এই বছর খোলা থেকে বন্ধ হওয়া (বা পরের বছর খোলা, যেটা আগে) পর্যন্ত সময় দিয়ে আলাদা
 * (বন্ধের সময় গুদাম খালি হয়ে যায়, তাই পরের বছর শূন্য থেকে শুরু)
 */
const win = (f: Fair) =>
  sql`t.created_at >= ${f.created_at}::timestamptz and t.created_at < least(coalesce((select min(n.created_at) from fairs n where n.warehouse_id = ${f.warehouse_id} and n.created_at > ${f.created_at}::timestamptz), 'infinity'),
    coalesce(${f.closed_at}::timestamptz + interval '1 minute', 'infinity'))`;

/** বারকোড মেলানো: খালি থাকলে বইয়ের মূল বারকোড */
const BC = (alias: string) => sql.raw(`coalesce(nullif(${alias}.barcode, ''), i.barcode, '')`);

export type FairRow = {
  item_id: number;
  barcode: string;
  name: string;
  sku: string | null;
  publisher: string | null;
  price: number;
  /** এই বইয়ে মেলার ছাড় % (প্রাইস লিস্ট থেকে) */
  pct: number;
  cost: number;
  /** মেলার গুদামে এখন (পাঠানো − আগে ফেরত) */
  stock: number;
  /** মোট পাঠানো (সব ট্রান্সফার মিলে) */
  sent: number;
  ret: number;
  gift: number;
  damage: number;
  /** আমার গোনা */
  my_ret: number;
  my_gift: number;
  my_damage: number;
  counters: string | null;
};

/** বইয়ের ছাড় %: মেলার প্রাইস লিস্টে বইয়ের নিজের % (না থাকলে ক্যাটাগরির সাধারণ %); প্রাইস লিস্ট না থাকলে পুরো মেলার % */
const pctSql = (f: Fair) => {
  const t = TIERS.find((x) => x.key === f.price_tier);
  if (!t) return sql`${f.discount_pct}::float`;
  const num = (j: ReturnType<typeof sql>) => sql`case when (${j} ->> ${t.key}) ~ '^[0-9]+(\\.[0-9]+)?$' then (${j} ->> ${t.key})::float end`;
  // বারকোডের নিজের প্রাইস লিস্ট থাকলে সেটা, নইলে বইয়ের, নইলে ক্যাটাগরির সাধারণ %
  return sql`coalesce((select ${num(sql`v.tiers`)} from item_variants v where v.item_id = i.id and v.barcode = k.barcode limit 1), ${num(sql`i.price_tiers`)}, ${t.def}::float)`;
};

/** মেলার ছাড় কীভাবে, এক লাইনে */
export const fairDiscLabel = (f: Fair) => {
  const t = TIERS.find((x) => x.key === f.price_tier);
  return t ? `প্রাইস লিস্ট: ${t.label}` : `ছাড় ${f.discount_pct}%`;
};

/** মেলার প্রতিটা বই: এখন কত আছে, কত গোনা হলো (সবার যোগ ও আমার) */
export async function fairRows(f: Fair, userId: number): Promise<FairRow[]> {
  const r = await db.execute(sql`
    with st as (
      select m.item_id, ${BC("m")} as barcode, sum(m.qty) as stock
      from stock_movements m join items i on i.id = m.item_id
      where m.warehouse_id = ${f.warehouse_id}
      group by 1, 2
    ), sent as (
      select tl.item_id, ${BC("tl")} as barcode, sum(tl.qty) as sent
      from transfers t join transfer_lines tl on tl.transfer_id = t.id join items i on i.id = tl.item_id
      where t.to_warehouse_id = ${f.warehouse_id} and t.status = 'received' and ${win(f)}
      group by 1, 2
    ), cnt as (
      select c.item_id, ${BC("c")} as barcode,
        sum(c.qty) filter (where c.kind = 'ret') as ret, sum(c.qty) filter (where c.kind = 'gift') as gift, sum(c.qty) filter (where c.kind = 'damage') as damage,
        sum(c.qty) filter (where c.kind = 'damage' and c.user_id = ${userId}) as my_damage,
        sum(c.qty) filter (where c.kind = 'ret' and c.user_id = ${userId}) as my_ret,
        sum(c.qty) filter (where c.kind = 'gift' and c.user_id = ${userId}) as my_gift,
        string_agg(distinct u.full_name || ' ' || trim(to_char(c.qty, 'FM999999990.###')), ', ') filter (where c.qty <> 0) as counters
      from fair_counts c join items i on i.id = c.item_id join users u on u.id = c.user_id
      where c.fair_id = ${f.id}
      group by 1, 2
    ), k as (select item_id, barcode from st where stock <> 0 union select item_id, barcode from sent union select item_id, barcode from cnt)
    select k.item_id, k.barcode, coalesce(nullif(i.name_bn, ''), i.name) as name, i.sku,
      (select coalesce(nullif(p.name_bn, ''), p.name) from publications p where p.id = i.publication_id) as publisher,
      coalesce((select nullif(v.price, 0) from item_variants v where v.item_id = i.id and v.barcode = k.barcode limit 1), i.sale_price)::float as price,
      ${pctSql(f)} as pct, i.purchase_price::float as cost,
      coalesce(st.stock, 0)::float as stock, coalesce(sent.sent, 0)::float as sent,
      coalesce(cnt.ret, 0)::float as ret, coalesce(cnt.gift, 0)::float as gift, coalesce(cnt.damage, 0)::float as damage,
      coalesce(cnt.my_ret, 0)::float as my_ret, coalesce(cnt.my_gift, 0)::float as my_gift, coalesce(cnt.my_damage, 0)::float as my_damage, cnt.counters
    from k join items i on i.id = k.item_id
    left join st on st.item_id = k.item_id and st.barcode = k.barcode
    left join sent on sent.item_id = k.item_id and sent.barcode = k.barcode
    left join cnt on cnt.item_id = k.item_id and cnt.barcode = k.barcode
    order by name`);
  return (r.rows as FairRow[]).map((x) => ({ ...x, item_id: Number(x.item_id) }));
}

/** এক লাইনের দাম (পয়সায়): মোট দাম, ছাড়, ছাড়ের পর — বিক্রির বিলের মতো করেই হিসাব */
export const fairLine = (price: number, qty: number, pct: number) => {
  const gross = Math.round(price * 100 * qty);
  const disc = Math.round((gross * pct) / 100);
  return { gross, disc, net: gross - disc };
};

/** মেলার খরচ */
/** মেলার খরচ (kind expense), অথবা মেলা চলার সময় প্রতিদিনের বিক্রির টাকা জমা (kind receive, paid_from = কোথায় জমা) */
export async function fairExpenses(fairId: number, kind: "expense" | "receive" = "expense") {
  const r = await db.execute(sql`
    select v.id, v.doc_date::text as doc_date, v.amount::float as amount, v.note, coalesce(nullif(a.name_bn, ''), a.name) as head,
      case when jsonb_typeof(to_jsonb(v) -> 'pay_split') = 'array' then 'একাধিক' else coalesce(nullif(pa.name_bn, ''), pa.name) end as paid_from,
      ${(await attachReady()) ? sql`(select count(*)::int from doc_attachments x where x.ref_type = 'voucher' and x.ref_id = v.id)` : sql`0`} as bills
    from vouchers v left join accounts a on a.id = v.counter_account_id left join accounts pa on pa.id = v.account_id
    where v.fair_id = ${fairId} and v.kind = ${kind} and v.status = 'posted' order by v.doc_date, v.id`);
  return r.rows as { id: number; doc_date: string; amount: number; note: string | null; head: string | null; paid_from: string | null; bills: number }[];
}

/**
 * মেলার টাকা থেকে দেওয়া খরচগুলো কোন খাত থেকে কত (বিক্রির টাকায় আবার যোগ করতে, যাতে নগদের হিসাব মেলে)
 * ফল: মাধ্যম (cash/bkash/acc:N) → পয়সা
 */
export async function fairExpensePays(fairId: number, ids: number[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const clean = ids.map(Number).filter((x) => Number.isInteger(x) && x > 0);
  if (!clean.length) return out;
  const r = await db.execute(sql`
    select coalesce(case when e is not null then (select case when ac.sys_key in ('cash', 'bkash', 'nagad', 'bank') then ac.sys_key else 'acc:' || ac.id end
                      from accounts ac where 'acc:' || ac.id = e ->> 'm' or ac.sys_key = e ->> 'm' limit 1) end,
             case when pa.sys_key in ('cash', 'bkash', 'nagad', 'bank') then pa.sys_key else 'acc:' || pa.id end) as m,
      round(coalesce((e ->> 'a')::numeric, v.amount) * 100)::bigint as p
    from vouchers v
    left join accounts pa on pa.id = v.account_id
    left join lateral jsonb_array_elements(case when jsonb_typeof(to_jsonb(v) -> 'pay_split') = 'array' then to_jsonb(v) -> 'pay_split' end) e on true
    where v.fair_id = ${fairId} and v.kind = 'expense' and v.status = 'posted' and v.id in (${sql.join(clean.map((x) => sql`${x}`), sql`, `)})`);
  for (const x of r.rows as { m: string | null; p: string }[]) if (x.m) out.set(x.m, (out.get(x.m) ?? 0) + Number(x.p));
  return out;
}

/**
 * হাতে আসা আসল টাকা (target পয়সা) প্রাইস লিস্টের হিসাবের চেয়ে কম-বেশি হলে পার্থক্যটা সব বইয়ের ছাড়ে ভাগ:
 * কম এলে প্রতিটা লাইনের দাম অনুপাতে কমে; বেশি এলে ছাড় অনুপাতে কমে (মুদ্রিত দামের বেশি নয়, তার বেশিটা আলাদা আয়)
 */
export function spreadToTarget(lines: { gross: number; net: number }[], target: number): { nets: number[]; extra: number } {
  const E = lines.reduce((s, l) => s + l.net, 0);
  const G = lines.reduce((s, l) => s + l.gross, 0);
  if (!lines.length) return { nets: [], extra: target };
  let nets: number[];
  let extra = 0;
  if (target >= G) {
    nets = lines.map((l) => l.gross);
    extra = target - G;
  } else if (target <= E) {
    nets = lines.map((l) => (E > 0 ? Math.floor((l.net * target) / E) : 0));
  } else {
    const room = G - E;
    nets = lines.map((l) => l.net + Math.floor(((l.gross - l.net) * (target - E)) / room));
  }
  // ভাগের পয়সা গরমিল: সবচেয়ে বড় লাইনগুলোতে ১ পয়সা করে যোগ
  let left = Math.min(target, G) - nets.reduce((s, x) => s + x, 0);
  const order = lines.map((l, i) => i).sort((a, b) => lines[b].gross - lines[a].gross);
  for (let k = 0; left > 0 && k < order.length * 2; k++) {
    const i = order[k % order.length];
    if (nets[i] < lines[i].gross) {
      nets[i]++;
      left--;
    }
  }
  return { nets, extra: extra + left };
}

/** মেলায় পাঠানো ট্রান্সফারগুলো */
export async function fairTransfers(f: Fair) {
  const r = await db.execute(sql`
    select t.id, t.doc_date::text as doc_date, t.status, (t.to_warehouse_id = ${f.warehouse_id}) as inbound,
      coalesce((select sum(tl.qty) from transfer_lines tl where tl.transfer_id = t.id), 0)::float as qty
    from transfers t
    where (t.to_warehouse_id = ${f.warehouse_id} or t.from_warehouse_id = ${f.warehouse_id}) and t.status <> 'cancelled' and ${win(f)}
    order by t.doc_date, t.id`);
  return r.rows as { id: number; doc_date: string; status: string; inbound: boolean; qty: number }[];
}

/** বন্ধ মেলার রিপোর্ট: প্রতিটা বই কত গেল, কত ফিরল, কত বিক্রি */
export async function fairReport(f: Fair) {
  const r = await db.execute(sql`
    with inb as (
      select tl.item_id, sum(tl.qty) as q from transfers t join transfer_lines tl on tl.transfer_id = t.id
      where t.to_warehouse_id = ${f.warehouse_id} and t.status = 'received' and ${win(f)} group by 1
    ), outb as (
      select tl.item_id, sum(coalesce(tl.received_qty, tl.qty)) as q from transfers t join transfer_lines tl on tl.transfer_id = t.id
      where t.from_warehouse_id = ${f.warehouse_id} and t.status <> 'cancelled' and ${win(f)} group by 1
    ), gift as (
      select l.item_id, -sum(l.qty) as q, -sum(l.qty * l.unit_cost) as c from stock_adjustment_lines l where l.adjustment_id = ${f.gift_adjust_id ?? 0} group by 1
    ), dmg as (
      select l.item_id, -sum(l.qty) as q, -sum(l.qty * l.unit_cost) as c from stock_adjustment_lines l where l.adjustment_id = ${f.damage_adjust_id ?? 0} group by 1
    ), sold as (
      select sl.item_id, sum(sl.qty) as q, sum(sl.line_total) as amt, sum(sl.qty * sl.unit_price) as gross, sum(sl.qty * sl.unit_cost) as cost from sale_lines sl where sl.sale_id = ${f.sale_id ?? 0} group by 1
    ), k as (select item_id from inb union select item_id from sold)
    select k.item_id, coalesce(nullif(i.name_bn, ''), i.name) as name,
      (select coalesce(nullif(p.name_bn, ''), p.name) from publications p where p.id = i.publication_id) as publisher,
      coalesce(inb.q, 0)::float as sent, coalesce(outb.q, 0)::float as back, coalesce(gift.q, 0)::float as gift, coalesce(gift.c, 0)::float as gift_cost, coalesce(dmg.q, 0)::float as damage, coalesce(dmg.c, 0)::float as damage_cost,
      coalesce(sold.q, 0)::float as sold, coalesce(sold.amt, 0)::float as amt, coalesce(sold.gross, 0)::float as gross, coalesce(sold.cost, 0)::float as cost
    from k join items i on i.id = k.item_id
    left join inb on inb.item_id = k.item_id left join outb on outb.item_id = k.item_id
    left join gift on gift.item_id = k.item_id left join dmg on dmg.item_id = k.item_id left join sold on sold.item_id = k.item_id
    order by coalesce(sold.q, 0) desc, name`);
  return r.rows as { item_id: number; name: string; publisher: string | null; sent: number; back: number; gift: number; gift_cost: number; damage: number; damage_cost: number; sold: number; amt: number; gross: number; cost: number }[];
}

let promo: boolean | null = null;
/** সৌজন্য কপি প্রচার খরচে যাবে কি না (fairs.sql হিসাবের নিয়ম বসিয়েছে কি না) */
export async function promoReady(): Promise<boolean> {
  if (promo) return true;
  const r = await db.execute(sql`select exists (select 1 from accounts where sys_key = 'promo') and exists (select 1 from pg_proc where proname = 'post_adjustment' and prosrc like '%promo%') as ok`);
  promo = Boolean((r.rows[0] as { ok: boolean }).ok);
  return promo;
}

/** একই মেলার আগের বছরগুলো (একই গুদাম, বন্ধ) — নতুনটা আগে */
export async function fairPrevious(f: Fair, limit = 3): Promise<Fair[]> {
  const r = await db.execute(sql`select ${FAIR_COLS} from fairs f join warehouses hw on hw.id = f.home_warehouse_id
    where f.warehouse_id = ${f.warehouse_id} and f.status = 'closed' and f.id <> ${f.id} and f.created_at < ${f.created_at}::timestamptz
    order by f.created_at desc limit ${limit}`);
  return r.rows as Fair[];
}

/** গুদামে এখন কোনো বই আছে কি না (আবার শুরুর আগে খালি থাকতে হবে) */
export async function warehouseLeft(warehouseId: number): Promise<number> {
  const r = await db.execute(sql`select count(*)::int as n from (select item_id from stock_movements where warehouse_id = ${warehouseId} group by item_id, barcode having abs(sum(qty)) > 0.0005) x`);
  return Number((r.rows[0] as { n: number }).n);
}

/** মেলা চলার সময়ের (শুরুর ৬০ দিন আগে থেকে) সাধারণ খরচ, যেগুলো কোনো মেলায় জোড়া নেই: ভুল করে সাধারণ খরচে লেখা হলে এখান থেকে আনা */
export async function looseExpenses(f: Fair) {
  const r = await db.execute(sql`
    select v.id, v.doc_date::text as doc_date, v.amount::float as amount, v.note, coalesce(nullif(a.name_bn, ''), a.name) as head
    from vouchers v left join accounts a on a.id = v.counter_account_id
    where v.kind = 'expense' and v.status = 'posted' and v.fair_id is null
      and v.doc_date >= ${f.start_date}::date - 60 and v.doc_date <= coalesce(${f.end_date}::date + 15, current_date)
    order by v.doc_date desc, v.id desc limit 150`);
  return r.rows as { id: number; doc_date: string; amount: number; note: string | null; head: string | null }[];
}
