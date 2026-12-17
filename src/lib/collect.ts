import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { Ages, Follow, LoanType, Party } from "./collect-calc";
import { todayDhaka } from "./docs";

const N = (v: unknown) => Number(v ?? 0) || 0;

/** sql/collect.sql চালানো হয়েছে কি না */
export async function collectReady(): Promise<boolean> {
  const r = await db.execute(sql`select to_regclass('party_followups') is not null and exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'accounts' and column_name = 'loan_customer_id') as ok`);
  return Boolean((r.rows[0] as { ok: boolean }).ok);
}

type Base = { id: number; name: string; phone: string | null; address: string | null; balance: number; last: string; ages: Ages; oldest: number; lastPay: string | null; pays: number; every: number | null; link: number | null };
/**
 * প্রতিজনের ব্যালান্স ও বাকির বয়স। টাকা এলে আগের বাকিটা আগে শোধ ধরা হয়, তাই যা বাকি থাকে তা শেষের বিলগুলোর।
 * একই বিলে সাথে সাথে দেওয়া টাকা কেটে নিট অংশটুকুই ধরা হয়।
 */
async function balances(kind: "customer" | "supplier", today: string): Promise<Base[]> {
  const t = kind === "customer" ? sql`customers` : sql`suppliers`;
  const sign = kind === "customer" ? sql`(l.debit - l.credit)` : sql`(l.credit - l.debit)`;
  const pay = kind === "customer" ? sql`l.credit` : sql`l.debit`;
  const r = await db.execute(sql`
    with net as (
      select l.party_id as pid, e.id, e.doc_date as d, e.ref_type, sum(${sign}) as v, sum(${pay}) as paid
      from journal_lines l join journal_entries e on e.id = l.entry_id
      where l.party_type = ${kind} and l.party_id is not null and e.doc_date <= ${today} group by 1, 2, 3, 4),
    bal as (select pid, sum(v) as b, max(d) as last from net group by pid having round(sum(v), 2) <> 0),
    run as (select n.pid, n.d, greatest(n.v, 0) as up, sum(greatest(n.v, 0)) over (partition by n.pid order by n.d desc, n.id desc) as cum from net n join bal using (pid)),
    age as (select run.pid, ${today}::date - run.d as days, greatest(0, least(run.up, bal.b - (run.cum - run.up))) as v from run join bal using (pid) where run.up > 0),
    ag as (select pid, sum(v) filter (where days <= 30) as a0, sum(v) filter (where days between 31 and 60) as a1, sum(v) filter (where days between 61 and 90) as a2, sum(v) filter (where days > 90) as a3, max(days) filter (where v > 0.005) as oldest from age group by pid),
    pd as (select pid, max(d) as last_pay, count(distinct d) filter (where d > ${today}::date - 400) as n, min(d) filter (where d > ${today}::date - 400) as first_pay from net where paid > 0 and abs(v) > 0.005 and ref_type in ('sale', 'purchase', 'voucher') group by pid)
    select p.id, p.name, p.phone, p.address, bal.b::float as b, bal.last::text as last, ag.a0::float as a0, ag.a1::float as a1, ag.a2::float as a2, ag.a3::float as a3, ag.oldest,
      pd.last_pay::text as last_pay, coalesce(pd.n, 0)::int as n, (pd.last_pay - pd.first_pay) as span, ${kind === "customer" ? sql`p.supplier_id` : sql`(select min(c.id) from customers c where c.supplier_id = p.id)`} as link
    from bal join ${t} p on p.id = bal.pid left join ag on ag.pid = bal.pid left join pd on pd.pid = bal.pid`);
  return (r.rows as Record<string, unknown>[]).map((x) => ({
    id: N(x.id), name: String(x.name), phone: x.phone ? String(x.phone) : null, address: x.address ? String(x.address).trim() || null : null, balance: Math.round(N(x.b) * 100) / 100, last: String(x.last),
    ages: [N(x.a0), N(x.a1), N(x.a2), N(x.a3)] as Ages, oldest: N(x.oldest), lastPay: x.last_pay ? String(x.last_pay) : null, pays: N(x.n), every: N(x.n) >= 3 && N(x.span) > 0 ? Math.round(N(x.span) / (N(x.n) - 1)) : null, link: x.link ? N(x.link) : null,
  }));
}

export type LoanRow = { id: number; name: string; phone: string | null; given: boolean; type: LoanType | null; /** নাম ছাড়া সাধারণ খাত */ general: boolean; balance: number; last: string | null; oldest: number; lastPay: string | null; pays: number; customerId: number | null; customer: string | null };
export async function loans(today: string, all = false): Promise<LoanRow[]> {
  const r = await db.execute(sql`
    with net as (select l.account_id as aid, e.doc_date as d, e.id, sum(case when a.type = 'asset' then l.debit - l.credit else l.credit - l.debit end) as v
      from journal_lines l join journal_entries e on e.id = l.entry_id join accounts a on a.id = l.account_id
      where a.type in ('asset', 'liability') and not a.is_cash and coalesce(a.sys_key, 'loan_given') in ('loan_given', 'loan_taken') and e.doc_date <= ${today} group by 1, 2, 3),
    bal as (select aid, sum(v) as b, max(d) as last, max(d) filter (where v < 0) as last_pay, count(*) filter (where v < 0) as pays from net group by aid),
    run as (select n.aid, n.d, greatest(n.v, 0) as up, sum(greatest(n.v, 0)) over (partition by n.aid order by n.d desc, n.id desc) as cum from net n),
    ag as (select run.aid, max(${today}::date - run.d) filter (where least(run.up, bal.b - (run.cum - run.up)) > 0.005) as oldest from run join bal using (aid) where run.up > 0 group by run.aid)
    select a.id, coalesce(nullif(a.name_bn, ''), a.name) as name, a.type, a.sys_key, a.active, to_jsonb(a) ->> 'loan_type' as lt, to_jsonb(a) ->> 'loan_phone' as phone, c.id as cid, c.name as cname, c.phone as cphone,
      coalesce(bal.b, 0)::float as b, bal.last::text as last, bal.last_pay::text as last_pay, coalesce(bal.pays, 0)::int as pays, ag.oldest
    from accounts a left join bal on bal.aid = a.id left join ag on ag.aid = a.id left join customers c on c.id = (to_jsonb(a) ->> 'loan_customer_id')::int
    where a.type in ('asset', 'liability') and not a.is_cash and coalesce(a.sys_key, 'loan_given') in ('loan_given', 'loan_taken')
    order by name`);
  return (r.rows as Record<string, unknown>[])
    .map((x) => ({
      id: N(x.id), name: String(x.name), phone: x.phone ? String(x.phone) : x.cphone ? String(x.cphone) : null, given: x.type === "asset", type: (x.lt as LoanType) ?? null, general: Boolean(x.sys_key), balance: Math.round(N(x.b) * 100) / 100,
      last: x.last ? String(x.last) : null, oldest: N(x.oldest), lastPay: x.last_pay ? String(x.last_pay) : null, pays: N(x.pays), customerId: x.cid ? N(x.cid) : null, customer: x.cname ? String(x.cname) : null, active: Boolean(x.active),
    }))
    .filter((x) => all || Math.abs(x.balance) > 0.004 || (x.active && x.type && x.type !== "none"));
}

async function follows(today: string): Promise<Map<string, Follow[]>> {
  const r = await db.execute(sql`
    select f.id, f.party_type, f.party_id, (f.created_at at time zone 'Asia/Dhaka')::date::text as date, f.promise_date::text as promise, f.amount::float as amount, f.note, u.full_name as by,
      case when f.promise_date is null then 0 else (
        select coalesce(sum(l.credit), 0)::float from journal_lines l join journal_entries e on e.id = l.entry_id
        where ((f.party_type = 'customer' and l.party_type = 'customer' and l.party_id = f.party_id and e.ref_type in ('voucher', 'sale')) or (f.party_type = 'loan' and l.account_id = f.party_id))
          and e.doc_date <= ${today} and (e.doc_date > (f.created_at at time zone 'Asia/Dhaka')::date or (e.doc_date = (f.created_at at time zone 'Asia/Dhaka')::date and e.created_at > f.created_at))) end as paid
    from party_followups f left join users u on u.id = f.created_by where f.created_at > now() - interval '200 days' order by f.id desc`);
  const m = new Map<string, Follow[]>();
  for (const x of r.rows as Record<string, unknown>[]) {
    const k = `${x.party_type}|${x.party_id}`;
    (m.get(k) ?? m.set(k, []).get(k)!).push({ id: N(x.id), date: String(x.date), promise: x.promise ? String(x.promise) : null, amount: x.amount == null ? null : N(x.amount), note: x.note ? String(x.note) : null, by: x.by ? String(x.by) : null, paid: N(x.paid) });
  }
  return m;
}

export type Adv = { id: number; name: string; phone: string | null; address: string | null; amount: number; last: string };
export type Pay = { id: number; name: string; phone: string | null; address: string | null; balance: number; ages: Ages; oldest: number; lastPay: string | null; due: number };
export type Center = { today: string; due: Party[]; pay: Pay[]; advIn: Adv[]; advOut: Adv[]; loans: LoanRow[]; loanParties: Party[] };
/** বাকি, অগ্রিম ও ঋণ এক জায়গায়। একজনের বাকি আর অগ্রিম একই ব্যালান্সের দুই পিঠ, তাই একজন দুই তালিকায় আসে না */
export async function loadCenter(): Promise<Center> {
  const today = todayDhaka();
  const [cu, su, ln, fo] = await Promise.all([balances("customer", today), balances("supplier", today), loans(today), collectReady().then((ok) => (ok ? follows(today) : new Map<string, Follow[]>()))]);
  const sb = new Map(su.map((x) => [x.id, x.balance])), cb = new Map(cu.map((x) => [x.id, x.balance]));
  const lent = new Map<number, number>();
  for (const l of ln) if (l.given && l.customerId && l.type !== "none") lent.set(l.customerId, (lent.get(l.customerId) ?? 0) + l.balance);
  const adv = (l: Base[]): Adv[] => l.filter((x) => x.balance < 0).map((x) => ({ id: x.id, name: x.name, phone: x.phone, address: x.address, amount: -x.balance, last: x.last })).sort((a, b) => b.amount - a.amount);
  return {
    today,
    due: cu.filter((x) => x.balance > 0).map((x): Party => ({ kind: "customer", id: x.id, name: x.name, phone: x.phone, address: x.address, balance: x.balance, ages: x.ages, oldest: x.oldest, lastPay: x.lastPay, pays: x.pays, every: x.every, follows: fo.get(`customer|${x.id}`) ?? [], owe: x.link ? Math.max(0, sb.get(x.link) ?? 0) : 0, loan: Math.max(0, lent.get(x.id) ?? 0) })).sort((a, b) => b.balance - a.balance),
    pay: su.filter((x) => x.balance > 0).map((x) => ({ id: x.id, name: x.name, phone: x.phone, address: x.address, balance: x.balance, ages: x.ages, oldest: x.oldest, lastPay: x.lastPay, due: x.link ? Math.max(0, cb.get(x.link) ?? 0) : 0 })).sort((a, b) => b.balance - a.balance),
    advIn: adv(cu), advOut: adv(su), loans: ln,
    loanParties: ln.filter((l) => l.given && !l.general && l.balance > 0 && l.type === "loan").map((l): Party => ({ kind: "loan", id: l.id, name: l.customer ?? l.name, phone: l.phone, address: null, balance: l.balance, ages: [0, 0, 0, 0], oldest: l.oldest, lastPay: l.lastPay, pays: l.pays, every: null, follows: fo.get(`loan|${l.id}`) ?? [], owe: 0, loan: 0 })),
  };
}
