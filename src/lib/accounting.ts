import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, suppliers } from "@/db/schema";
import type { L } from "./i18n-core";

export type VoucherKind =
  | "receive"
  | "payment"
  | "expense"
  | "income"
  | "transfer"
  | "writeoff"
  | "loan_take"
  | "loan_repay"
  | "loan_give"
  | "loan_collect"
  | "refund_customer"
  | "refund_supplier"
  | "commission"
  | "collect_discount";

/** খাত বাছাইয়ের ধরন */
export type CounterCat = "expense" | "income" | "cash" | "loan_liab" | "loan_asset";

type KindMeta = {
  prefix: string;
  family: "cash" | "loan" | "refund" | "writeoff" | "commission" | "cdiscount";
  label: L;
  party: "customer" | "supplier" | null;
  counter: CounterCat | null;
  /** নগদ/ব্যাংক হিসাব লাগে না (রাইট-অফ) */
  noAccount?: boolean;
  accountLabel: L;
  counterLabel?: L;
};

const INTO: L = { en: "Received into", bn: "কোথায় জমা হলো" };
const FROM: L = { en: "Paid from", bn: "কোথা থেকে দেওয়া হলো" };
const LOAN_TAKEN: L = { en: "Loan account (lender)", bn: "ঋণের খাত (ঋণদাতা)" };
const LOAN_GIVEN: L = { en: "Loan / advance account", bn: "ঋণ / অগ্রিমের খাত" };

export const VOUCHER_KINDS: Record<VoucherKind, KindMeta> = {
  receive: { prefix: "RV", family: "cash", label: { en: "Receive (collection)", bn: "আদায় (কাস্টমার থেকে)" }, party: "customer", counter: null, accountLabel: INTO },
  payment: { prefix: "PV", family: "cash", label: { en: "Payment (to supplier)", bn: "পরিশোধ (সাপ্লায়ারকে)" }, party: "supplier", counter: null, accountLabel: FROM },
  expense: {
    prefix: "EX",
    family: "cash",
    label: { en: "Expense", bn: "খরচ" },
    party: null,
    counter: "expense",
    accountLabel: FROM,
    counterLabel: { en: "Expense head", bn: "খরচের খাত" },
  },
  income: {
    prefix: "IN",
    family: "cash",
    label: { en: "Other income", bn: "অন্যান্য আয়" },
    party: null,
    counter: "income",
    accountLabel: INTO,
    counterLabel: { en: "Income head", bn: "আয়ের খাত" },
  },
  transfer: {
    prefix: "TR",
    family: "cash",
    label: { en: "Bank/Cash transfer", bn: "ক্যাশ/ব্যাংক ট্রান্সফার" },
    party: null,
    counter: "cash",
    accountLabel: { en: "From", bn: "যেখান থেকে" },
    counterLabel: { en: "To", bn: "যেখানে" },
  },
  writeoff: {
    prefix: "WO",
    family: "writeoff",
    label: { en: "Write-off (bad debt)", bn: "রাইট-অফ (অনাদায়ী বাকি)" },
    party: "customer",
    counter: null,
    noAccount: true,
    accountLabel: { en: "—", bn: "—" },
  },
  loan_take: { prefix: "LT", family: "loan", label: { en: "Loan taken", bn: "ঋণ গ্রহণ" }, party: null, counter: "loan_liab", accountLabel: INTO, counterLabel: LOAN_TAKEN },
  loan_repay: { prefix: "LR", family: "loan", label: { en: "Loan repayment", bn: "ঋণ পরিশোধ" }, party: null, counter: "loan_liab", accountLabel: FROM, counterLabel: LOAN_TAKEN },
  loan_give: { prefix: "LG", family: "loan", label: { en: "Loan / advance given", bn: "ঋণ / অগ্রিম প্রদান" }, party: null, counter: "loan_asset", accountLabel: FROM, counterLabel: LOAN_GIVEN },
  loan_collect: { prefix: "LC", family: "loan", label: { en: "Loan collected back", bn: "প্রদত্ত ঋণ আদায়" }, party: null, counter: "loan_asset", accountLabel: INTO, counterLabel: LOAN_GIVEN },
  refund_customer: { prefix: "RF", family: "refund", label: { en: "Refund to customer", bn: "কাস্টমারকে টাকা ফেরত" }, party: "customer", counter: null, accountLabel: FROM },
  refund_supplier: { prefix: "RS", family: "refund", label: { en: "Refund from supplier", bn: "সাপ্লায়ার থেকে টাকা ফেরত" }, party: "supplier", counter: null, accountLabel: INTO },
  collect_discount: {
    prefix: "CD",
    family: "cdiscount",
    label: { en: "Collection discount", bn: "আদায়ে ছাড় (কাস্টমার)" },
    party: "customer",
    counter: null,
    noAccount: true,
    accountLabel: { en: "—", bn: "—" },
  },
  commission: {
    prefix: "SC",
    family: "commission",
    label: { en: "Supplier commission / discount", bn: "সাপ্লায়ারের কমিশন / ছাড়" },
    party: "supplier",
    counter: null,
    noAccount: true,
    accountLabel: { en: "—", bn: "—" },
  },
};

export const kindsOfFamily = (f: KindMeta["family"]) => (Object.keys(VOUCHER_KINDS) as VoucherKind[]).filter((k) => VOUCHER_KINDS[k].family === f);

export const isVoucherKind = (k: unknown): k is VoucherKind => typeof k === "string" && k in VOUCHER_KINDS;

export type AcctOpt = { id: number; code: string; name: string; nameBn: string | null };

export async function cashAccounts(): Promise<AcctOpt[]> {
  return db
    .select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn })
    .from(accounts)
    .where(and(eq(accounts.isCash, true), eq(accounts.active, true)))
    .orderBy(asc(accounts.code));
}

/** ভাউচারের খাতের তালিকা (সিস্টেমের স্বয়ংক্রিয় খাত বাদে) */
export async function counterAccounts(cat: CounterCat): Promise<AcctOpt[]> {
  if (cat === "cash") return cashAccounts();
  const cond =
    cat === "expense" || cat === "income"
      ? sql`${accounts.type} = ${cat} and coalesce(${accounts.sysKey}, '') not in ('cogs', 'inv_adjust', 'purchase_adjust', 'sales', 'sales_return')`
      : cat === "loan_liab"
        ? sql`${accounts.type} = 'liability' and coalesce(${accounts.sysKey}, 'loan_taken') = 'loan_taken'`
        : sql`${accounts.type} = 'asset' and coalesce(${accounts.sysKey}, 'loan_given') = 'loan_given' and coalesce(to_jsonb(${accounts}) ->> 'loan_type', '') <> 'none'`;
  return db
    .select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn })
    .from(accounts)
    .where(and(eq(accounts.active, true), eq(accounts.isCash, false), cond))
    .orderBy(asc(accounts.code));
}

/** খাতটা এই ধরনের ভাউচারে চলে কিনা (সার্ভারে যাচাই) */
export function counterFits(cat: CounterCat, a: { type: string; isCash: boolean; sysKey: string | null }): boolean {
  if (cat === "cash") return a.isCash;
  if (a.isCash) return false;
  if (cat === "expense" || cat === "income") return a.type === cat;
  if (cat === "loan_liab") return a.type === "liability" && (a.sysKey ?? "loan_taken") === "loan_taken";
  return a.type === "asset" && (a.sysKey ?? "loan_given") === "loan_given";
}

/** হিসাবের নাম (কোড ব্যাকেন্ডে থাকে, দেখানো হয় না) */
export const acctLabel = (a: { code: string; name: string; nameBn: string | null }, lang: "bn" | "en") => (lang === "bn" && a.nameBn ? a.nameBn : a.name);

/**
 * পার্টির বর্তমান ব্যালান্স (জার্নাল থেকে)।
 * কাস্টমার: ধনাত্মক = কাস্টমারের কাছে পাওনা; সাপ্লায়ার: ধনাত্মক = সাপ্লায়ারকে দেনা।
 */
export async function partyBalances(kind: "customer" | "supplier", ids?: number[], upto?: string): Promise<Map<number, number>> {
  if (ids && !ids.length) return new Map();
  const res = await db.execute(sql`
    select l.party_id, sum(l.debit - l.credit)::float as bal
    from journal_lines l join journal_entries e on e.id = l.entry_id
    where l.party_type = ${kind} and l.party_id is not null
      ${ids ? sql`and l.party_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql``}
      ${upto ? sql`and e.doc_date <= ${upto}` : sql``}
    group by l.party_id`);
  const sign = kind === "customer" ? 1 : -1;
  return new Map((res.rows as { party_id: number; bal: number }[]).map((r) => [Number(r.party_id), sign * Number(r.bal)]));
}

export async function partyOptionsWithBalance(kind: "customer" | "supplier") {
  type Row = { id: number; name: string; phone: string | null; priceTier: string | null; limit?: string };
  const listQ: Promise<Row[]> =
    kind === "customer"
      ? db
          .select({ id: customers.id, name: customers.name, phone: customers.phone, priceTier: customers.priceTier, limit: customers.creditLimit })
          .from(customers)
          .where(eq(customers.active, true))
          .orderBy(asc(customers.name))
          .then((r) => r)
      : db
          .select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone })
          .from(suppliers)
          .where(eq(suppliers.active, true))
          .orderBy(asc(suppliers.name))
          .then((r) => r.map((x) => ({ ...x, priceTier: null })));
  const [list, bal] = await Promise.all([listQ, partyBalances(kind)]);
  return list.map(({ limit, ...p }) => ({ ...p, balance: bal.get(p.id) ?? 0, ...(Number(limit) > 0 ? { limit: Number(limit) } : {}) }));
}

export async function partyName(kind: "customer" | "supplier", id: number | null): Promise<string | null> {
  if (!id) return null;
  const t = kind === "customer" ? customers : suppliers;
  const [r] = await db.select({ name: t.name }).from(t).where(inArray(t.id, [id]));
  return r?.name ?? null;
}

/** জার্নালের ref → ডকুমেন্টের লিংক ও নম্বর */
export function refLink(refType: string, refId: number, extra?: { saleId?: number | null; purchaseId?: number | null; kind?: string | null }) {
  const pad = (p: string) => `${p}-${String(refId).padStart(6, "0")}`;
  switch (refType) {
    case "sale":
      return { href: `/sales/${refId}`, no: pad("S") };
    case "sale_return":
      return { href: extra?.saleId ? `/sales/${extra.saleId}` : "#", no: pad("SR") };
    case "purchase":
      return { href: `/purchases/${refId}`, no: pad("P") };
    case "purchase_return":
      return { href: extra?.purchaseId ? `/purchases/${extra.purchaseId}` : "#", no: pad("PR") };
    case "adjust":
      return { href: `/inventory/adjustments/${refId}`, no: pad("ADJ") };
    case "voucher":
      return { href: `/vouchers/${refId}`, no: pad(isVoucherKind(extra?.kind) ? VOUCHER_KINDS[extra!.kind as VoucherKind].prefix : "V") };
    case "manual":
      return { href: `/journals/${refId}`, no: pad("JV") };
    case "production_cost":
      return { href: `/production/go?c=${refId}`, no: pad("PC") };
    case "production":
      return { href: `/production/go?d=${refId}`, no: pad("PD") };
    case "production_sale":
      return { href: `/production/go?d=${refId}`, no: pad("PD") };
    case "production_open":
      return { href: `/production/go?m=${refId}`, no: pad("PB") };
    case "production_loss":
      return { href: `/production/go?m=${refId}`, no: pad("PL") };
    default:
      return { href: "#", no: refType.startsWith("opening") ? "Opening" : pad("J") };
  }
}

export const REF_LABEL: Record<string, L> = {
  sale: { en: "Sale", bn: "বিক্রয়" },
  sale_return: { en: "Sale return", bn: "বিক্রয় ফেরত" },
  purchase: { en: "Purchase", bn: "ক্রয়" },
  purchase_return: { en: "Purchase return", bn: "ক্রয় ফেরত" },
  adjust: { en: "Stock adjustment", bn: "স্টক সমন্বয়" },
  voucher: { en: "Voucher", bn: "ভাউচার" },
  manual: { en: "Journal", bn: "জার্নাল" },
  production_cost: { en: "Production cost", bn: "প্রোডাকশন খরচ" },
  production: { en: "Production received", bn: "প্রোডাকশন থেকে গুদামে" },
  production_sale: { en: "Client job cost", bn: "ক্লায়েন্টের কাজের খরচ" },
  production_open: { en: "Opening work in progress", bn: "প্রোডাকশনে আগের মজুদ" },
  production_loss: { en: "Production loss", bn: "প্রোডাকশনে নষ্ট" },
  opening_customer: { en: "Opening balance", bn: "প্রারম্ভিক বকেয়া" },
  opening_supplier: { en: "Opening balance", bn: "প্রারম্ভিক দেনা" },
};
