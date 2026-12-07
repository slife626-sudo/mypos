import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, suppliers } from "@/db/schema";
import type { L } from "./i18n-core";

export type VoucherKind = "receive" | "payment" | "expense" | "income" | "transfer";

export const VOUCHER_KINDS: Record<
  VoucherKind,
  { prefix: string; label: L; party: "customer" | "supplier" | null; counter: ("expense" | "income" | "cash")[] | null; accountLabel: L; counterLabel?: L }
> = {
  receive: {
    prefix: "RV",
    label: { en: "Receive (collection)", bn: "আদায় (কাস্টমার থেকে)" },
    party: "customer",
    counter: null,
    accountLabel: { en: "Received into", bn: "কোথায় জমা হলো" },
  },
  payment: {
    prefix: "PV",
    label: { en: "Payment (to supplier)", bn: "পরিশোধ (সাপ্লায়ারকে)" },
    party: "supplier",
    counter: null,
    accountLabel: { en: "Paid from", bn: "কোথা থেকে দেওয়া হলো" },
  },
  expense: {
    prefix: "EX",
    label: { en: "Expense", bn: "খরচ" },
    party: null,
    counter: ["expense"],
    accountLabel: { en: "Paid from", bn: "কোথা থেকে দেওয়া হলো" },
    counterLabel: { en: "Expense head", bn: "খরচের খাত" },
  },
  income: {
    prefix: "IN",
    label: { en: "Other income", bn: "অন্যান্য আয়" },
    party: null,
    counter: ["income"],
    accountLabel: { en: "Received into", bn: "কোথায় জমা হলো" },
    counterLabel: { en: "Income head", bn: "আয়ের খাত" },
  },
  transfer: {
    prefix: "TR",
    label: { en: "Bank/Cash transfer", bn: "ক্যাশ/ব্যাংক ট্রান্সফার" },
    party: null,
    counter: ["cash"],
    accountLabel: { en: "From", bn: "যেখান থেকে" },
    counterLabel: { en: "To", bn: "যেখানে" },
  },
};

export const isVoucherKind = (k: unknown): k is VoucherKind => typeof k === "string" && k in VOUCHER_KINDS;

export type AcctOpt = { id: number; code: string; name: string; nameBn: string | null };

export async function cashAccounts(): Promise<AcctOpt[]> {
  return db
    .select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn })
    .from(accounts)
    .where(and(eq(accounts.isCash, true), eq(accounts.active, true)))
    .orderBy(asc(accounts.code));
}

/** খরচ/আয়ের খাত (সিস্টেমের স্বয়ংক্রিয় খাত বাদে) */
export async function headAccounts(type: "expense" | "income"): Promise<AcctOpt[]> {
  return db
    .select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn })
    .from(accounts)
    .where(
      and(
        eq(accounts.type, type),
        eq(accounts.active, true),
        eq(accounts.isCash, false),
        sql`coalesce(${accounts.sysKey}, '') not in ('cogs', 'inv_adjust', 'purchase_adjust', 'sales', 'sales_return')`,
      ),
    )
    .orderBy(asc(accounts.code));
}

export const acctLabel = (a: { code: string; name: string; nameBn: string | null }, lang: "bn" | "en") =>
  `${a.code} — ${lang === "bn" && a.nameBn ? a.nameBn : a.name}`;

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
  const t = kind === "customer" ? customers : suppliers;
  const [list, bal] = await Promise.all([
    db.select({ id: t.id, name: t.name, phone: t.phone }).from(t).where(eq(t.active, true)).orderBy(asc(t.name)),
    partyBalances(kind),
  ]);
  return list.map((p) => ({ ...p, balance: bal.get(p.id) ?? 0 }));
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
  opening_customer: { en: "Opening balance", bn: "প্রারম্ভিক বকেয়া" },
  opening_supplier: { en: "Opening balance", bn: "প্রারম্ভিক দেনা" },
};
