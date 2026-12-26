import { wipBalance } from "./production";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { VOUCHER_KINDS, isVoucherKind } from "./accounting";
import { cashBook } from "./cashbook";
import { accountTotals, partyDues } from "./reports";

/**
 * মাসিক / বার্ষিক সারসংক্ষেপ — এক পাতায় ব্যবসার সব হিসাব।
 * বিক্রয়, ক্রয়, স্টক, শাখার লেনদেন: শাখা ধরে ছাঁকা যায় (ডকুমেন্টে ওয়্যারহাউস থাকে)।
 * নগদ, দেনা-পাওনা, খরচ, নিট লাভ: হিসাবের খাতা (journal) থেকে — পুরো ব্যবসার, শাখা আলাদা হয় না।
 */

const inList = (l: number[]) => sql.join(l.map((x) => sql`${x}::int`), sql`, `);
const n = (v: unknown) => Number(v) || 0;
export const addDays = (d: string, k: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
const monthEnd = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

export type PeriodKind = "month" | "year" | "custom";
export type SumPeriod = { kind: PeriodKind; from: string; to: string; pFrom: string; pTo: string; label: string; pLabel: string; month: string; year: string };
export const MONTHS_BN = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const BN = "০১২৩৪৫৬৭৮৯";
export const bnNum = (s: string | number) => String(s).replace(/\d/g, (d) => BN[Number(d)]);
const mLabel = (ym: string) => `${MONTHS_BN[Number(ym.slice(5, 7)) - 1]} ${bnNum(ym.slice(0, 4))}`;

/** URL থেকে সময়: ?p=month&m=2026-12 | ?p=year&y=2026 | ?p=custom&from=…&to=… ; আগের সময়টা তুলনার জন্য */
export function sumPeriod(sp: { p?: string; m?: string; y?: string; from?: string; to?: string }, today: string): SumPeriod {
  const kind: PeriodKind = sp.p === "year" ? "year" : sp.p === "custom" ? "custom" : "month";
  const isD = (x?: string) => Boolean(x && /^\d{4}-\d{2}-\d{2}$/.test(x));
  if (kind === "year") {
    const y = /^\d{4}$/.test(sp.y ?? "") ? sp.y! : today.slice(0, 4);
    const py = String(Number(y) - 1);
    const to = `${y}-12-31` > today && y === today.slice(0, 4) ? today : `${y}-12-31`;
    // চলতি বছর হলে আগের বছরেরও একই দিন পর্যন্ত (ন্যায্য তুলনা)
    const pTo = to === today ? `${py}${today.slice(4)}` : `${py}-12-31`;
    return { kind, from: `${y}-01-01`, to, pFrom: `${py}-01-01`, pTo, label: `${bnNum(y)} সাল`, pLabel: `${bnNum(py)} সাল`, month: today.slice(0, 7), year: y };
  }
  if (kind === "custom") {
    const to = isD(sp.to) ? sp.to! : today;
    const from = isD(sp.from) && sp.from! <= to ? sp.from! : to.slice(0, 8) + "01";
    const len = Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
    const pTo = addDays(from, -1);
    return { kind, from, to, pFrom: addDays(pTo, -len), pTo, label: "", pLabel: "আগের সমান সময়", month: today.slice(0, 7), year: today.slice(0, 4) };
  }
  const m = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 2, 1));
  const pm = d.toISOString().slice(0, 7);
  const end = monthEnd(m);
  const to = end > today && m === today.slice(0, 7) ? today : end;
  // চলতি মাস হলে আগের মাসেরও একই তারিখ পর্যন্ত
  const pEnd = monthEnd(pm);
  const pTo = to === today ? (`${pm}-${today.slice(8)}` > pEnd ? pEnd : `${pm}-${today.slice(8)}`) : pEnd;
  return { kind, from: `${m}-01`, to, pFrom: `${pm}-01`, pTo, label: mLabel(m), pLabel: mLabel(pm), month: m, year: m.slice(0, 4) };
}

/** বিক্রয় / ক্রয় / ফেরত / লাভ — শাখা ধরে */
async function docTotals(f: string, t: string, wh: number[]) {
  const W = (alias: string) => sql.raw(`${alias}.warehouse_id`);
  const inWh = (alias: string): SQL => sql`${W(alias)} in (${inList(wh)})`;
  const r = await db.execute(sql`
    select
      (select count(*) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")})::int as s_n,
      (select coalesce(sum(s.total), 0) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")})::float as s_total,
      (select coalesce(sum(s.paid), 0) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")})::float as s_paid,
      (select coalesce(sum(s.discount), 0) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")})::float as s_disc,
      (select count(*) from sale_returns r where r.doc_date between ${f} and ${t} and ${inWh("r")})::int as sr_n,
      (select coalesce(sum(r.total), 0) from sale_returns r where r.doc_date between ${f} and ${t} and ${inWh("r")})::float as sr_total,
      (select count(*) from purchases p where p.status = 'posted' and p.doc_date between ${f} and ${t} and ${inWh("p")})::int as p_n,
      (select coalesce(sum(p.total), 0) from purchases p where p.status = 'posted' and p.doc_date between ${f} and ${t} and ${inWh("p")})::float as p_total,
      (select coalesce(sum(p.paid), 0) from purchases p where p.status = 'posted' and p.doc_date between ${f} and ${t} and ${inWh("p")})::float as p_paid,
      (select count(*) from purchase_returns r where r.doc_date between ${f} and ${t} and ${inWh("r")})::int as pr_n,
      (select coalesce(sum(r.total), 0) from purchase_returns r where r.doc_date between ${f} and ${t} and ${inWh("r")})::float as pr_total,
      (select coalesce(sum(s.total - s.service_charge - coalesce((select sum(sl.unit_cost * sl.qty) from sale_lines sl where sl.sale_id = s.id), 0)), 0) from sales s
         where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")})::float as gp_sale,
      (select coalesce(sum(rl.amount - sl.unit_cost * rl.qty), 0) from sale_return_lines rl join sale_returns r on r.id = rl.return_id join sale_lines sl on sl.id = rl.sale_line_id
         where r.doc_date between ${f} and ${t} and ${inWh("r")})::float as gp_ret,
      (select count(*) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")} and s.note like '%ওয়েবসাইট অর্ডার%')::int as web_n,
      (select coalesce(sum(s.total), 0) from sales s where s.status = 'posted' and s.doc_date between ${f} and ${t} and ${inWh("s")} and s.note like '%ওয়েবসাইট অর্ডার%')::float as web_total`);
  const x = r.rows[0] as Record<string, unknown>;
  const sales = n(x.s_total);
  const sRet = n(x.sr_total);
  const purchase = n(x.p_total);
  const pRet = n(x.pr_total);
  return {
    salesN: n(x.s_n),
    sales,
    salesPaid: n(x.s_paid),
    salesDue: sales - n(x.s_paid),
    salesDisc: n(x.s_disc),
    sRetN: n(x.sr_n),
    sRet,
    netSales: sales - sRet,
    purchaseN: n(x.p_n),
    purchase,
    purchasePaid: n(x.p_paid),
    pRetN: n(x.pr_n),
    pRet,
    netPurchase: purchase - pRet,
    gross: n(x.gp_sale) - n(x.gp_ret),
    webN: n(x.web_n),
    web: n(x.web_total),
  };
}

/** খরচ (খাত অনুযায়ী) ও নিট লাভ — হিসাবের খাতা থেকে (পুরো ব্যবসা) */
async function plTotals(f: string, t: string) {
  const rows = await accountTotals({ from: f, to: t, types: ["income", "expense"] });
  const inc = (k: string) => {
    const r = rows.find((x) => x.sys_key === k);
    return r ? r.credit - r.debit : 0;
  };
  const exp = (k: string) => {
    const r = rows.find((x) => x.sys_key === k);
    return r ? r.debit - r.credit : 0;
  };
  const netSales = inc("sales") + inc("sales_return") + inc("sales_discount");
  const gross = netSales - exp("cogs");
  const other = rows.filter((r) => r.type === "income" && !["sales", "sales_return", "sales_discount"].includes(r.sys_key ?? "")).reduce((a, r) => a + r.credit - r.debit, 0);
  const expenses = rows
    .filter((r) => r.type === "expense" && r.sys_key !== "cogs" && Math.abs(r.debit - r.credit) > 0.004)
    .map((r) => ({ name: r.name_bn || r.name, v: r.debit - r.credit }))
    .sort((a, b) => b.v - a.v);
  const expense = expenses.reduce((a, e) => a + e.v, 0);
  return { gross, other, expenses, expense, net: gross + other - expense };
}

/** ভাউচার: ধরন অনুযায়ী কয়টা ও কত টাকা */
async function voucherTotals(f: string, t: string) {
  const r = await db.execute(sql`select kind, count(*)::int as c, coalesce(sum(amount), 0)::float as v from vouchers
    where status = 'posted' and doc_date between ${f} and ${t} group by kind order by v desc`);
  return (r.rows as { kind: string; c: number; v: number }[]).map((x) => ({
    kind: x.kind,
    label: isVoucherKind(x.kind) ? VOUCHER_KINDS[x.kind].label.bn : x.kind,
    count: n(x.c),
    amount: n(x.v),
  }));
}

/** স্টক: শুরুর ও শেষের মূল্য (ক্রয়মূল্যে), এই সময়ে কোন কারণে কত ঢুকল/বেরোল */
async function stockFlow(f: string, t: string, wh: number[]) {
  const [ob, flows] = await Promise.all([
    db.execute(sql`select
        coalesce(sum(qty * unit_cost) filter (where doc_date < ${f}), 0)::float as open_v,
        coalesce(sum(qty) filter (where doc_date < ${f}), 0)::float as open_q,
        coalesce(sum(qty * unit_cost), 0)::float as close_v,
        coalesce(sum(qty), 0)::float as close_q
      from stock_movements where doc_date <= ${t} and warehouse_id in (${inList(wh)})`),
    db.execute(sql`select ref_type, sign(qty)::int as dir, coalesce(sum(qty), 0)::float as q, coalesce(sum(qty * unit_cost), 0)::float as v
      from stock_movements where doc_date between ${f} and ${t} and warehouse_id in (${inList(wh)})
      group by 1, 2 having sum(qty) <> 0 order by 1`),
  ]);
  const o = ob.rows[0] as Record<string, unknown>;
  const L: Record<string, string> = {
    purchase: "ক্রয়",
    purchase_return: "ক্রয় ফেরত",
    production: "প্রোডাকশন থেকে এসেছে",
    production_use: "প্রোডাকশনে লেগেছে (কাগজ)",
    sale: "বিক্রয়",
    sale_return: "বিক্রয় ফেরত",
    transfer: "শাখা ট্রান্সফার",
    adjust: "স্টক সমন্বয়",
    opening: "শুরুর স্টক",
  };
  const rows = (flows.rows as { ref_type: string; dir: number; q: number; v: number }[]).map((x) => ({
    label: `${L[x.ref_type] ?? x.ref_type}${x.ref_type === "transfer" || x.ref_type === "adjust" ? (Number(x.dir) > 0 ? " (ঢুকেছে)" : " (বেরিয়েছে)") : ""}`,
    qty: n(x.q),
    value: n(x.v),
  }));
  return { openV: n(o.open_v), openQ: n(o.open_q), closeV: n(o.close_v), closeQ: n(o.close_q), rows };
}

/** সবচেয়ে বেশি বিক্রি ও আটকে থাকা স্টক */
async function topAndDead(f: string, t: string, wh: number[]) {
  const [top, dead] = await Promise.all([
    db.execute(sql`select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, sum(sl.qty)::float as q, sum(sl.line_total)::float as amt,
        sum(sl.line_total - sl.unit_cost * sl.qty)::float as gp
      from sale_lines sl join sales s on s.id = sl.sale_id join items i on i.id = sl.item_id
      where s.status = 'posted' and i.sku <> 'PRINT-JOB' and s.doc_date between ${f} and ${t} and s.warehouse_id in (${inList(wh)})
      group by i.id order by amt desc limit 10`),
    db.execute(sql`with st as (
        select item_id, sum(qty) as q, sum(qty * unit_cost) as v from stock_movements
        where doc_date <= ${t} and warehouse_id in (${inList(wh)}) group by item_id having sum(qty) > 0)
      select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, st.q::float as q, st.v::float as v,
             (select max(s.doc_date) from sale_lines sl join sales s on s.id = sl.sale_id where sl.item_id = i.id and s.status = 'posted' and s.doc_date <= ${t})::text as last_sale
      from st join items i on i.id = st.item_id
      where not exists (select 1 from sale_lines sl join sales s on s.id = sl.sale_id
                        where sl.item_id = i.id and s.status = 'posted' and s.doc_date > ${addDays(t, -90)} and s.doc_date <= ${t})
      order by st.v desc`),
  ]);
  const d = dead.rows as { id: number; name: string; q: number; v: number; last_sale: string | null }[];
  return {
    top: (top.rows as { id: number; name: string; q: number; amt: number; gp: number }[]).map((x) => ({ id: Number(x.id), name: x.name, qty: n(x.q), amount: n(x.amt), gp: n(x.gp) })),
    deadCount: d.length,
    deadValue: d.reduce((a, x) => a + n(x.v), 0),
    dead: d.slice(0, 8).map((x) => ({ id: Number(x.id), name: x.name, qty: n(x.q), value: n(x.v), lastSale: x.last_sale })),
  };
}

/** আন্তঃশাখা ট্রান্সফার: কোথা থেকে কোথায়, কত টাকার (ক্রয়মূল্যে), কতটা এখনো পথে */
async function branchTransfers(f: string, t: string, wh: number[]) {
  const r = await db.execute(sql`
    select fw.name as from_name, tw.name as to_name, count(distinct tr.id)::int as c,
           coalesce(sum(tl.qty * tl.unit_cost), 0)::float as v,
           coalesce(sum(tl.qty * tl.unit_cost) filter (where tr.status = 'pending'), 0)::float as pending_v,
           count(distinct tr.id) filter (where tr.status = 'pending')::int as pending_c,
           coalesce(sum((tl.qty - tl.received_qty) * tl.unit_cost) filter (where tr.status = 'received' and tl.received_qty < tl.qty), 0)::float as short_v
    from transfers tr
    join transfer_lines tl on tl.transfer_id = tr.id
    join warehouses fw on fw.id = tr.from_warehouse_id
    join warehouses tw on tw.id = tr.to_warehouse_id
    where tr.status <> 'cancelled' and tr.doc_date between ${f} and ${t}
      and (tr.from_warehouse_id in (${inList(wh)}) or tr.to_warehouse_id in (${inList(wh)}))
    group by fw.name, tw.name order by v desc`);
  return (r.rows as { from_name: string; to_name: string; c: number; v: number; pending_v: number; pending_c: number; short_v: number }[]).map((x) => ({
    from: x.from_name,
    to: x.to_name,
    count: n(x.c),
    value: n(x.v),
    pendingCount: n(x.pending_c),
    pendingValue: n(x.pending_v),
    shortValue: n(x.short_v),
  }));
}

/** শাখা অনুযায়ী বিক্রয়/ক্রয়/লাভ */
async function byBranch(f: string, t: string, wh: number[]) {
  const r = await db.execute(sql`
    select w.id, w.name, w.active,
      coalesce((select sum(s.total) from sales s where s.warehouse_id = w.id and s.status = 'posted' and s.doc_date between ${f} and ${t}), 0)::float as sales,
      coalesce((select sum(r.total) from sale_returns r where r.warehouse_id = w.id and r.doc_date between ${f} and ${t}), 0)::float as sret,
      coalesce((select sum(p.total) from purchases p where p.warehouse_id = w.id and p.status = 'posted' and p.doc_date between ${f} and ${t}), 0)::float as purchase,
      (coalesce((select sum(s.total - s.service_charge - coalesce((select sum(sl.unit_cost * sl.qty) from sale_lines sl where sl.sale_id = s.id), 0)) from sales s
                where s.warehouse_id = w.id and s.status = 'posted' and s.doc_date between ${f} and ${t}), 0)
        - coalesce((select sum(rl.amount - sl.unit_cost * rl.qty) from sale_return_lines rl join sale_returns r on r.id = rl.return_id join sale_lines sl on sl.id = rl.sale_line_id
                where r.warehouse_id = w.id and r.doc_date between ${f} and ${t}), 0))::float as gp,
      coalesce((select sum(m.qty * m.unit_cost) from stock_movements m where m.warehouse_id = w.id and m.doc_date <= ${t}), 0)::float as stock
    from warehouses w where w.id in (${inList(wh)}) order by w.active desc, w.name`);
  return (r.rows as { id: number; name: string; active: boolean; sales: number; sret: number; purchase: number; gp: number; stock: number }[])
    // বন্ধ মেলা/শাখা শুধু তখনই, যখন এই সময়ে ওখানে কিছু হয়েছে
    .filter((x) => x.active || [x.sales, x.sret, x.purchase, x.stock].some((v) => Math.abs(n(v)) > 0.004))
    .map((x) => ({
    id: Number(x.id),
    name: x.active ? x.name : `${x.name} (বন্ধ)`,
    netSales: n(x.sales) - n(x.sret),
    purchase: n(x.purchase),
    gross: n(x.gp),
    stock: n(x.stock),
  }));
}

/** বছর দেখলে: মাস অনুযায়ী বিক্রয়, ক্রয়, খরচ, মোট লাভ */
async function monthly(year: string, to: string, wh: number[]) {
  const r = await db.execute(sql`
    with m as (select generate_series(${year + "-01-01"}::date, ${to}::date, interval '1 month')::date as d)
    select to_char(m.d, 'YYYY-MM') as ym,
      coalesce((select sum(s.total) from sales s where s.status = 'posted' and s.warehouse_id in (${inList(wh)}) and date_trunc('month', s.doc_date) = m.d), 0)::float
        - coalesce((select sum(x.total) from sale_returns x where x.warehouse_id in (${inList(wh)}) and date_trunc('month', x.doc_date) = m.d), 0)::float as sales,
      coalesce((select sum(p.total) from purchases p where p.status = 'posted' and p.warehouse_id in (${inList(wh)}) and date_trunc('month', p.doc_date) = m.d), 0)::float as purchase,
      (coalesce((select sum(s.total - s.service_charge - coalesce((select sum(sl.unit_cost * sl.qty) from sale_lines sl where sl.sale_id = s.id), 0)) from sales s
                where s.status = 'posted' and s.warehouse_id in (${inList(wh)}) and date_trunc('month', s.doc_date) = m.d), 0)
        - coalesce((select sum(rl.amount - sl.unit_cost * rl.qty) from sale_return_lines rl join sale_returns r on r.id = rl.return_id join sale_lines sl on sl.id = rl.sale_line_id
                where r.warehouse_id in (${inList(wh)}) and date_trunc('month', r.doc_date) = m.d), 0))::float as gp,
      coalesce((select sum(l.debit - l.credit) from journal_lines l join journal_entries e on e.id = l.entry_id join accounts a on a.id = l.account_id
                where a.type = 'expense' and coalesce(a.sys_key, '') not in ('cogs') and date_trunc('month', e.doc_date) = m.d), 0)::float as expense
    from m order by m.d`);
  return (r.rows as { ym: string; sales: number; purchase: number; gp: number; expense: number }[]).map((x) => ({
    ym: x.ym,
    label: MONTHS_BN[Number(x.ym.slice(5, 7)) - 1],
    sales: n(x.sales),
    purchase: n(x.purchase),
    gross: n(x.gp),
    expense: n(x.expense),
  }));
}

/** দেনা-পাওনা: শুরুতে ও শেষে মোট, শেষে সবচেয়ে বেশি ৫ জন */
async function duesBlock(f: string, t: string) {
  const before = addDays(f, -1);
  const [rc0, rc1, py0, py1] = await Promise.all([partyDues("customer", before), partyDues("customer", t), partyDues("supplier", before), partyDues("supplier", t)]);
  const pos = (l: { balance: number }[]) => l.filter((x) => x.balance > 0.004).reduce((a, x) => a + x.balance, 0);
  const top = (l: { id: number; name: string; phone: string | null; balance: number; last_date: string }[]) =>
    l
      .filter((x) => x.balance > 0.004)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 5)
      .map((x) => ({ id: x.id, name: x.name, phone: x.phone, v: x.balance, last: x.last_date }));
  return {
    recOpen: pos(rc0),
    recClose: pos(rc1),
    recCount: rc1.filter((x) => x.balance > 0.004).length,
    recTop: top(rc1),
    payOpen: pos(py0),
    payClose: pos(py1),
    payCount: py1.filter((x) => x.balance > 0.004).length,
    payTop: top(py1),
  };
}

export type Summary = Awaited<ReturnType<typeof loadSummary>>;

export async function loadSummary(P: SumPeriod, wh: number[], allWh: boolean) {
  const [cur, prev, pl, plPrev, vouchers, cash, dues, stock, td, transfers, branches, months, pendingWeb, wip] = await Promise.all([
    docTotals(P.from, P.to, wh),
    docTotals(P.pFrom, P.pTo, wh),
    plTotals(P.from, P.to),
    plTotals(P.pFrom, P.pTo),
    voucherTotals(P.from, P.to),
    cashBook(P.from, P.to),
    duesBlock(P.from, P.to),
    stockFlow(P.from, P.to, wh),
    topAndDead(P.from, P.to, wh),
    branchTransfers(P.from, P.to, wh),
    wh.length > 1 ? byBranch(P.from, P.to, wh) : Promise.resolve([]),
    P.kind === "year" ? monthly(P.year, P.to, wh) : Promise.resolve([]),
    db
      .execute(sql`select count(*)::int as c, coalesce(sum(total), 0)::float as v from sale_drafts where source = 'ecommerce'`)
      .then((r) => r.rows[0] as { c: number; v: number })
      .catch(() => ({ c: 0, v: 0 })),
    wipBalance(P.to),
  ]);
  return {
    cur,
    prev,
    pl,
    plPrev,
    allWh,
    vouchers,
    cash: {
      opening: cash.opening,
      closing: cash.closing,
      totalIn: cash.totalIn,
      totalOut: cash.totalOut,
      net: cash.net,
      accounts: cash.accounts.filter((a) => Math.abs(a.opening) + Math.abs(a.inflow) + Math.abs(a.outflow) + Math.abs(a.closing) > 0.004),
      inflows: cash.inflows.map((g) => ({ label: g.label.bn, amount: g.amount, count: g.entries.length })),
      outflows: cash.outflows.map((g) => ({ label: g.label.bn, amount: g.amount, count: g.entries.length })),
    },
    dues,
    stock,
    top: td.top,
    dead: { count: td.deadCount, value: td.deadValue, list: td.dead },
    transfers,
    branches,
    months,
    /** প্রোডাকশনে আটকে থাকা টাকা (উৎপাদনাধীন মাল) */
    wip,
    pendingWeb: { count: n(pendingWeb.c), value: n(pendingWeb.v) },
  };
}
