import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { L } from "./i18n-core";

/** ক্যাশ ফ্লো স্টেটমেন্টের এক লাইন */
export type CfLine = { key: string; label: L; amount: number; count: number; accountId?: number };
export type CfSection = { key: "operating" | "investing" | "financing"; label: L; lines: CfLine[]; total: number };

const LBL: Record<string, L> = {
  sale: { en: "Cash sales (received at sale)", bn: "বিক্রয়ের সময় পাওয়া টাকা" },
  collect: { en: "Collections from customers (dues)", bn: "কাস্টমারের বাকি আদায়" },
  cust_back: { en: "Refunds to customers (returns / refunds)", bn: "কাস্টমারকে ফেরত (বিক্রয় ফেরত ও রিফান্ড)" },
  purchase: { en: "Paid at purchase", bn: "ক্রয়ের সময় পরিশোধ" },
  production: { en: "Paid for book production", bn: "বই প্রোডাকশনে নগদ খরচ" },
  supp_pay: { en: "Payments to suppliers / publishers", bn: "সাপ্লায়ার / প্রকাশনীকে পরিশোধ" },
  supp_back: { en: "Refunds from suppliers", bn: "সাপ্লায়ার থেকে ফেরত পাওয়া টাকা" },
  op_other: { en: "Other operating items", bn: "অন্যান্য ব্যবসায়িক লেনদেন" },
  loan_give: { en: "Loans / advances given", bn: "ঋণ / অগ্রিম প্রদান" },
  loan_collect: { en: "Loans / advances collected back", bn: "প্রদত্ত ঋণ / অগ্রিম আদায়" },
  asset: { en: "Other assets bought / sold", bn: "অন্যান্য সম্পদ কেনা / বিক্রি" },
  loan_take: { en: "Loans taken", bn: "ঋণ গ্রহণ" },
  loan_repay: { en: "Loans repaid", bn: "ঋণ পরিশোধ" },
  capital: { en: "Owner's capital in / drawings out", bn: "মালিকের পুঁজি জমা / উত্তোলন" },
  opening: { en: "Opening cash & bank balances entered", bn: "শুরুর নগদ/ব্যাংক ব্যালান্স (জার্নালে দেওয়া)" },
  fin_other: { en: "Other liabilities", bn: "অন্যান্য দায়" },
};

type Raw = { ref_type: string; kind: string | null; ctype: string | null; csys: string | null; acc_id: number | null; acc_name: string | null; net: number; n: number };

/** নগদ/ব্যাংকে টাকা আসা-যাওয়া — ব্যবসায়িক, বিনিয়োগ ও অর্থায়ন কার্যক্রম (প্রত্যক্ষ পদ্ধতি) */
export async function cashFlow(from: string, to: string) {
  const [res, bal, accRes] = await Promise.all([
    db.execute(sql`
      with cn as (
        select e.id, e.ref_type, v.kind, sum(l.debit - l.credit) as net
        from journal_lines l
        join accounts a on a.id = l.account_id and a.is_cash
        join journal_entries e on e.id = l.entry_id
        left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
        where e.doc_date between ${from} and ${to}
        group by e.id, e.ref_type, v.kind
        having round(sum(l.debit - l.credit), 2) <> 0
      ), ctr as (
        select distinct on (l.entry_id) l.entry_id, a.id as acc_id, coalesce(a.name_bn, a.name) as acc_name, a.type, a.sys_key
        from journal_lines l join accounts a on a.id = l.account_id
        where not a.is_cash and l.entry_id in (select id from cn)
        order by l.entry_id, abs(l.debit - l.credit) desc
      )
      select cn.ref_type, cn.kind, ctr.type as ctype, ctr.sys_key as csys, ctr.acc_id, ctr.acc_name,
             sum(cn.net)::float as net, count(*)::int as n
      from cn left join ctr on ctr.entry_id = cn.id
      group by 1, 2, 3, 4, 5, 6`),
    db.execute(sql`
      select coalesce(sum(l.debit - l.credit) filter (where e.doc_date < ${from}), 0)::float as opening,
             coalesce(sum(l.debit - l.credit) filter (where e.doc_date <= ${to}), 0)::float as closing
      from journal_lines l join accounts a on a.id = l.account_id and a.is_cash join journal_entries e on e.id = l.entry_id`),
    db.execute(sql`
      select a.id, a.code, a.name, a.name_bn, coalesce(sum(l.debit - l.credit) filter (where e.doc_date <= ${to}), 0)::float as bal
      from accounts a left join journal_lines l on l.account_id = a.id left join journal_entries e on e.id = l.entry_id
      where a.is_cash group by a.id order by a.code`),
  ]);

  const map = new Map<string, CfLine & { sec: CfSection["key"] }>();
  const add = (sec: CfSection["key"], key: string, amount: number, n: number, label?: L, accountId?: number) => {
    const k = sec + ":" + key;
    const cur = map.get(k) ?? { sec, key, label: label ?? LBL[key], amount: 0, count: 0, accountId };
    cur.amount += amount;
    cur.count += n;
    map.set(k, cur);
  };

  for (const r of res.rows as Raw[]) {
    const net = Number(r.net), n = Number(r.n);
    const head = r.acc_name ? { en: r.acc_name, bn: r.acc_name } : undefined;
    switch (r.kind ?? r.ref_type) {
      case "sale": add("operating", "sale", net, n); continue;
      case "receive": add("operating", "collect", net, n); continue;
      case "sale_return": case "refund_customer": add("operating", "cust_back", net, n); continue;
      case "purchase": add("operating", "purchase", net, n); continue;
      case "production_cost": add("operating", "production", net, n); continue;
      case "payment": add("operating", "supp_pay", net, n); continue;
      case "purchase_return": case "refund_supplier": add("operating", "supp_back", net, n); continue;
      case "expense": add("operating", "exp:" + r.acc_id, net, n, head, r.acc_id ?? undefined); continue;
      case "income": add("operating", "inc:" + r.acc_id, net, n, head, r.acc_id ?? undefined); continue;
      case "loan_give": add("investing", "loan_give", net, n); continue;
      case "loan_collect": add("investing", "loan_collect", net, n); continue;
      case "loan_take": add("financing", "loan_take", net, n); continue;
      case "loan_repay": add("financing", "loan_repay", net, n); continue;
    }
    // জার্নাল ও অন্যান্য: মূল বিপরীত খাত দেখে
    const t = r.ctype, k = r.csys;
    if (k === "ar") add("operating", net >= 0 ? "collect" : "cust_back", net, n);
    else if (k === "ap") add("operating", net >= 0 ? "supp_back" : "supp_pay", net, n);
    else if (t === "expense") add("operating", "exp:" + r.acc_id, net, n, head, r.acc_id ?? undefined);
    else if (t === "income") add("operating", "inc:" + r.acc_id, net, n, head, r.acc_id ?? undefined);
    else if (k === "loan_given") add("investing", net < 0 ? "loan_give" : "loan_collect", net, n);
    else if (k === "inventory") add("operating", "purchase", net, n);
    else if (t === "asset") add("investing", "asset", net, n);
    else if (k === "loan_taken") add("financing", net > 0 ? "loan_take" : "loan_repay", net, n);
    else if (k === "opening") add("financing", "opening", net, n);
    else if (t === "equity") add("financing", "capital", net, n);
    else if (t === "liability") add("financing", "fin_other", net, n);
    else add("operating", "op_other", net, n);
  }

  const ORDER = ["sale", "collect", "cust_back", "purchase", "production", "supp_pay", "supp_back", "exp:", "inc:", "op_other", "loan_give", "loan_collect", "asset", "loan_take", "loan_repay", "capital", "opening", "fin_other"];
  const rank = (k: string) => {
    const i = ORDER.findIndex((o) => (o.endsWith(":") ? k.startsWith(o) : k === o));
    return i < 0 ? 99 : i;
  };
  const SEC: [CfSection["key"], L][] = [
    ["operating", { en: "A. Cash flow from operating activities", bn: "ক. ব্যবসায়িক কার্যক্রম থেকে নগদ প্রবাহ" }],
    ["investing", { en: "B. Cash flow from investing activities", bn: "খ. বিনিয়োগ কার্যক্রম থেকে নগদ প্রবাহ" }],
    ["financing", { en: "C. Cash flow from financing activities", bn: "গ. অর্থায়ন কার্যক্রম থেকে নগদ প্রবাহ" }],
  ];
  const all = [...map.values()].filter((l) => Math.round(l.amount * 100) !== 0);
  const sections: CfSection[] = SEC.map(([key, label]) => {
    const lines = all
      .filter((l) => l.sec === key)
      .sort((a, b) => rank(a.key) - rank(b.key) || a.label.bn.localeCompare(b.label.bn))
      .map((l) => ({ key: l.key, label: l.label, amount: l.amount, count: l.count, accountId: l.accountId }));
    return { key, label, lines, total: lines.reduce((a, l) => a + l.amount, 0) };
  });

  const b = bal.rows[0] as { opening: number; closing: number };
  const opening = Number(b.opening);
  const closing = Number(b.closing);
  const netChange = sections.reduce((a, s) => a + s.total, 0);
  const accounts = (accRes.rows as { id: number; code: string; name: string; name_bn: string | null; bal: number }[]).map((r) => ({ ...r, bal: Number(r.bal) }));
  return { sections, opening, closing, netChange, accounts, gap: closing - (opening + netChange) };
}
