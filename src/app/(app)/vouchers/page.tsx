import Link from "next/link";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, customers, suppliers, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { isVoucherKind, kindsOfFamily, VOUCHER_KINDS } from "@/lib/accounting";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT, money, tr } from "@/lib/i18n";

export const metadata = { title: "Vouchers" };

export default async function VoucherList({ searchParams }: { searchParams: Promise<{ kind?: string; from?: string; to?: string }> }) {
  const user = await requirePerm("vouchers.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind = isVoucherKind(sp.kind) ? sp.kind : "receive";
  const meta = VOUCHER_KINDS[kind];
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;

  const acc = alias(accounts, "acc");
  const ctr = alias(accounts, "ctr");
  const rows = await db
    .select({
      v: vouchers,
      account: acc.name,
      accountBn: acc.nameBn,
      counter: ctr.name,
      counterBn: ctr.nameBn,
      customer: customers.name,
      supplier: suppliers.name,
    })
    .from(vouchers)
    .leftJoin(acc, eq(acc.id, vouchers.accountId))
    .leftJoin(ctr, eq(ctr.id, vouchers.counterAccountId))
    .leftJoin(customers, and(eq(vouchers.partyType, "customer"), eq(customers.id, vouchers.partyId)))
    .leftJoin(suppliers, and(eq(vouchers.partyType, "supplier"), eq(suppliers.id, vouchers.partyId)))
    .where(and(eq(vouchers.kind, kind), gte(vouchers.docDate, from), lte(vouchers.docDate, to)))
    .orderBy(desc(vouchers.docDate), desc(vouchers.id))
    .limit(1000);
  const total = rows.filter((r) => r.v.status === "posted").reduce((a, r) => a + Number(r.v.amount), 0);
  const nm = (en: string | null, b: string | null) => (bn && b ? b : en) ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {kindsOfFamily(meta.family).map((k) => (
          <Link key={k} href={`/vouchers?kind=${k}&from=${from}&to=${to}`} className={k === kind ? "btn-primary" : "btn-outline"}>
            {tr(VOUCHER_KINDS[k].label, lang)}
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{tr(meta.label, lang)}</h1>
        <form className="ml-auto flex gap-2" action="/vouchers">
          <input type="hidden" name="kind" value={kind} />
          <input type="date" name="from" defaultValue={from} className="input w-40" />
          <input type="date" name="to" defaultValue={to} className="input w-40" />
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
        {user.perms.has("vouchers.create") && (
          <Link href={`/vouchers/new?kind=${kind}`} className="btn-primary">+ {bn ? "নতুন" : "New"}</Link>
        )}
      </div>

      <div className="card py-3">
        <span className="text-sm text-gray-500">{bn ? "মোট: " : "Total: "}</span>
        <span className="text-lg font-bold tabular-nums">{money(total, lang)}</span>
        <span className="ml-3 text-sm text-gray-500">({rows.length})</span>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              {meta.party && <th>{meta.party === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}</th>}
              {meta.counterLabel && <th>{tr(meta.counterLabel, lang)}</th>}
              {!meta.noAccount && <th>{tr(meta.accountLabel, lang)}</th>}
              <th>{bn ? "নোট" : "Note"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">{bn ? "কিছু নেই" : "Nothing yet"}</td>
              </tr>
            )}
            {rows.map(({ v, ...r }) => (
              <tr key={v.id} className={v.status === "void" ? "text-gray-400 line-through" : ""}>
                <td>
                  <Link href={`/vouchers/${v.id}`} className="text-brand hover:underline">{docNo(meta.prefix, v.id)}</Link>
                </td>
                <td>{fmtDate(v.docDate, lang)}</td>
                {meta.party && <td>{r.customer ?? r.supplier}</td>}
                {meta.counterLabel && <td>{nm(r.counter, r.counterBn)}</td>}
                {!meta.noAccount && <td>{nm(r.account, r.accountBn)}</td>}
                <td className="max-w-xs truncate text-gray-600">{v.note}</td>
                <td className="text-right font-medium tabular-nums">{money(v.amount, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
