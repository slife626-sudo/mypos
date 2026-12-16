import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { L } from "./i18n-core";

/** ক্যাশ ফ্লো: প্রতিটা লেনদেনের ধরন */
export type CfSec = "operating" | "investing" | "financing" | "transfer";
export type CfEntry = {
  id: number;
  date: string;
  refType: string;
  refId: number;
  kind: string | null;
  memo: string | null;
  net: number;
  accs: string;
  counter: string | null;
  party: string | null;
  saleId: number | null;
  purchaseId: number | null;
  cat: string;
  catLabel: L;
  sec: CfSec;
};
export type CfAccount = { id: number; name: string; opening: number; inflow: number; outflow: number; closing: number };

const C: Record<string, [L, CfSec]> = {
  sale: [{ en: "Cash sales", bn: "বিক্রয়ে নগদ প্রাপ্তি" }, "operating"],
  collect: [{ en: "Customer collections", bn: "কাস্টমারের বাকি আদায়" }, "operating"],
  supp_back: [{ en: "Refunds from suppliers", bn: "সাপ্লায়ার থেকে ফেরত" }, "operating"],
  purchase: [{ en: "Paid at purchase", bn: "ক্রয়ে নগদ পরিশোধ" }, "operating"],
  production: [{ en: "Paid for book production", bn: "বই প্রোডাকশনে নগদ খরচ" }, "operating"],
  supp_pay: [{ en: "Supplier payments", bn: "সাপ্লায়ারকে পরিশোধ" }, "operating"],
  cust_back: [{ en: "Returns / refunds to customers", bn: "কাস্টমারকে ফেরত (বিক্রয় ফেরত / রিফান্ড)" }, "operating"],
  op_other: [{ en: "Other operating", bn: "অন্যান্য ব্যবসায়িক" }, "operating"],
  loan_give: [{ en: "Loans / advances given", bn: "ঋণ / অগ্রিম প্রদান" }, "investing"],
  loan_collect: [{ en: "Loans collected back", bn: "প্রদত্ত ঋণ আদায়" }, "investing"],
  asset: [{ en: "Assets bought / sold", bn: "সম্পদ কেনা / বিক্রি" }, "investing"],
  loan_take: [{ en: "Loans taken", bn: "ঋণ গ্রহণ" }, "financing"],
  loan_repay: [{ en: "Loans repaid", bn: "ঋণ পরিশোধ" }, "financing"],
  capital: [{ en: "Owner's capital / drawings", bn: "মালিকের পুঁজি / উত্তোলন" }, "financing"],
  opening: [{ en: "Opening balances", bn: "শুরুর ব্যালান্স" }, "financing"],
  fin_other: [{ en: "Other liabilities", bn: "অন্যান্য দায়" }, "financing"],
  transfer: [{ en: "Transfers with other cash/bank accounts", bn: "অন্য ক্যাশ/ব্যাংক হিসাবের সাথে ট্রান্সফার" }, "transfer"],
};

type Raw = {
  id: number;
  date: string;
  ref_type: string;
  ref_id: number;
  memo: string | null;
  kind: string | null;
  net: number;
  accs: string;
  ctr_name: string | null;
  ctr_type: string | null;
  ctr_sys: string | null;
  ctr_cash: boolean | null;
  ctr_id: number | null;
  party: string | null;
  sale_id: number | null;
  purchase_id: number | null;
};

function categorize(r: Raw): { cat: string; label: L; sec: CfSec } {
  const net = Number(r.net);
  const pick = (k: string) => ({ cat: k, label: C[k][0], sec: C[k][1] });
  const head = (prefix: "exp" | "inc") => ({
    cat: `${prefix}:${r.ctr_id}`,
    label: { en: r.ctr_name ?? "—", bn: r.ctr_name ?? "—" },
    sec: "operating" as CfSec,
  });
  if (r.ctr_cash) return pick("transfer");
  switch (r.kind ?? r.ref_type) {
    case "sale":
      return pick("sale");
    case "receive":
      return pick("collect");
    case "sale_return":
    case "refund_customer":
      return pick("cust_back");
    case "purchase":
      return pick("purchase");
    case "production_cost":
      return pick("production");
    case "payment":
      return pick("supp_pay");
    case "purchase_return":
    case "refund_supplier":
      return pick("supp_back");
    case "expense":
      return head("exp");
    case "income":
      return head("inc");
    case "loan_give":
      return pick("loan_give");
    case "loan_collect":
      return pick("loan_collect");
    case "loan_take":
      return pick("loan_take");
    case "loan_repay":
      return pick("loan_repay");
    case "transfer":
      return pick("transfer");
  }
  const t = r.ctr_type, k = r.ctr_sys;
  if (k === "ar") return pick(net >= 0 ? "collect" : "cust_back");
  if (k === "ap") return pick(net >= 0 ? "supp_back" : "supp_pay");
  if (t === "expense") return head("exp");
  if (t === "income") return head("inc");
  if (k === "loan_given") return pick(net < 0 ? "loan_give" : "loan_collect");
  if (k === "inventory") return pick("purchase");
  if (t === "asset") return pick("asset");
  if (k === "loan_taken") return pick(net > 0 ? "loan_take" : "loan_repay");
  if (k === "opening") return pick("opening");
  if (t === "equity") return pick("capital");
  if (t === "liability") return pick("fin_other");
  return pick("op_other");
}

/**
 * নগদ/ব্যাংক হিসাবের টাকা আসা-যাওয়া।
 * acc না দিলে সব হিসাব একসাথে — এক হিসাব থেকে আরেক হিসাবে ট্রান্সফার বাদ (নিট ০)।
 * acc দিলে শুধু সেই হিসাব — অন্য হিসাবের সাথে ট্রান্সফারও প্রবাহ হিসেবে আসে।
 */
export async function cashBook(from: string, to: string, acc?: number) {
  const scope = acc ? sql`a.id = ${acc}` : sql`a.is_cash`;
  const [ent, accRes] = await Promise.all([
    db.execute(sql`
      with cl as (
        select l.entry_id, sum(l.debit - l.credit) as net, string_agg(distinct coalesce(a.name_bn, a.name), ', ') as accs
        from journal_lines l
        join accounts a on a.id = l.account_id and a.is_cash and ${scope}
        join journal_entries e on e.id = l.entry_id
        where e.doc_date between ${from} and ${to}
        group by l.entry_id
        having round(sum(l.debit - l.credit), 2) <> 0
      ), ctr as (
        select distinct on (l.entry_id) l.entry_id, a.id as acc_id, coalesce(a.name_bn, a.name) as acc_name, a.type, a.sys_key, a.is_cash
        from journal_lines l join accounts a on a.id = l.account_id
        where l.entry_id in (select entry_id from cl) and not (a.is_cash and ${scope})
        order by l.entry_id, abs(l.debit - l.credit) desc
      ), pt as (
        select l.entry_id, string_agg(distinct coalesce(c.name, s.name), ', ') as party
        from journal_lines l
        left join customers c on l.party_type = 'customer' and c.id = l.party_id
        left join suppliers s on l.party_type = 'supplier' and s.id = l.party_id
        where l.entry_id in (select entry_id from cl) and l.party_id is not null
        group by l.entry_id
      )
      select e.id, e.doc_date::text as date, e.ref_type, e.ref_id, e.memo, v.kind, cl.net::float as net, cl.accs,
             ctr.acc_name as ctr_name, ctr.type as ctr_type, ctr.sys_key as ctr_sys, ctr.is_cash as ctr_cash, ctr.acc_id as ctr_id,
             coalesce(pt.party, sc.name) as party, sr.sale_id, pr.purchase_id
      from cl
      join journal_entries e on e.id = cl.entry_id
      left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
      left join sale_returns sr on e.ref_type = 'sale_return' and sr.id = e.ref_id
      left join purchase_returns pr on e.ref_type = 'purchase_return' and pr.id = e.ref_id
      left join sales s on e.ref_type = 'sale' and s.id = e.ref_id
      left join customers sc on sc.id = s.customer_id
      left join ctr on ctr.entry_id = cl.entry_id
      left join pt on pt.entry_id = cl.entry_id
      order by e.doc_date, e.id
      limit 8000`),
    db.execute(sql`
      select a.id, coalesce(a.name_bn, a.name) as name,
             coalesce(sum(l.debit - l.credit) filter (where e.doc_date < ${from}), 0)::float as opening,
             coalesce(sum(l.debit) filter (where e.doc_date between ${from} and ${to}), 0)::float as inflow,
             coalesce(sum(l.credit) filter (where e.doc_date between ${from} and ${to}), 0)::float as outflow,
             coalesce(sum(l.debit - l.credit) filter (where e.doc_date <= ${to}), 0)::float as closing
      from accounts a
      left join journal_lines l on l.account_id = a.id
      left join journal_entries e on e.id = l.entry_id
      where a.is_cash and (a.active or exists (select 1 from journal_lines x where x.account_id = a.id))
      group by a.id
      order by a.code`),
  ]);

  const entries: CfEntry[] = (ent.rows as Raw[]).map((r) => {
    const c = categorize(r);
    return {
      id: Number(r.id),
      date: r.date,
      refType: r.ref_type,
      refId: Number(r.ref_id),
      kind: r.kind,
      memo: r.memo,
      net: Number(r.net),
      accs: r.accs,
      counter: r.ctr_name,
      party: r.party,
      saleId: r.sale_id === null ? null : Number(r.sale_id),
      purchaseId: r.purchase_id === null ? null : Number(r.purchase_id),
      cat: c.cat,
      catLabel: c.label,
      sec: c.sec,
    };
  });
  const allAccounts: CfAccount[] = (accRes.rows as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    opening: Number(r.opening),
    inflow: Number(r.inflow),
    outflow: Number(r.outflow),
    closing: Number(r.closing),
  }));
  const accounts = acc ? allAccounts.filter((a) => a.id === acc) : allAccounts;
  const opening = accounts.reduce((a, x) => a + x.opening, 0);
  const closing = accounts.reduce((a, x) => a + x.closing, 0);

  // ধরন অনুযায়ী ভাগ — টাকা আসা (+) ও যাওয়া (−) আলাদা
  type G = { cat: string; label: L; sec: CfSec; amount: number; entries: CfEntry[] };
  const group = (sign: 1 | -1) => {
    const m = new Map<string, G>();
    for (const e of entries) {
      if (Math.sign(e.net) !== sign) continue;
      const g = m.get(e.cat) ?? { cat: e.cat, label: e.catLabel, sec: e.sec, amount: 0, entries: [] };
      g.amount += Math.abs(e.net);
      g.entries.push(e);
      m.set(e.cat, g);
    }
    return [...m.values()].sort((a, b) => b.amount - a.amount);
  };
  const inflows = group(1);
  const outflows = group(-1);
  const totalIn = inflows.reduce((a, g) => a + g.amount, 0);
  const totalOut = outflows.reduce((a, g) => a + g.amount, 0);

  // ক / খ / গ (প্রচলিত ক্যাশ ফ্লো স্টেটমেন্ট)
  const secTotal = (s: CfSec) => entries.filter((e) => e.sec === s).reduce((a, e) => a + e.net, 0);
  const sections = { operating: secTotal("operating"), investing: secTotal("investing"), financing: secTotal("financing"), transfer: secTotal("transfer") };

  // দিন অনুযায়ী
  const dayMap = new Map<string, { inflow: number; outflow: number }>();
  for (const e of entries) {
    const d = dayMap.get(e.date) ?? { inflow: 0, outflow: 0 };
    if (e.net > 0) d.inflow += e.net;
    else d.outflow += -e.net;
    dayMap.set(e.date, d);
  }
  let run = opening;
  const days = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => {
      run += d.inflow - d.outflow;
      return { date, ...d, closing: run };
    });

  const net = totalIn - totalOut;
  return { entries, accounts, allAccounts, opening, closing, inflows, outflows, totalIn, totalOut, net, sections, days, gap: closing - (opening + net), truncated: entries.length >= 8000 };
}
