import Link from "next/link";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { customers, saleReturns, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Sale returns" };

export default async function SaleReturns({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePerm("sales.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;

  const rows = await db
    .select({ r: saleReturns, legacyNo: sales.legacyNo, customer: customers.name })
    .from(saleReturns)
    .innerJoin(sales, eq(sales.id, saleReturns.saleId))
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .where(and(gte(saleReturns.docDate, from), lte(saleReturns.docDate, to)))
    .orderBy(desc(saleReturns.docDate), desc(saleReturns.id))
    .limit(500);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{bn ? "বিক্রয় ফেরত তালিকা" : "Sale returns"}</h1>
        <form className="ml-auto flex gap-2" action="/sales/returns">
          <input type="date" name="from" defaultValue={from} className="input w-40" />
          <input type="date" name="to" defaultValue={to} className="input w-40" />
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "ফেরত নং" : "Return no"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "ইনভয়েস" : "Invoice"}</th>
              <th>{bn ? "কাস্টমার" : "Customer"}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{bn ? "নগদ ফেরত" : "Refunded"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "কোনো ফেরত নেই" : "No returns"}</td>
              </tr>
            )}
            {rows.map(({ r, legacyNo, customer }) => (
              <tr key={r.id}>
                <td>{docNo("SR", r.id)}</td>
                <td>{fmtDate(r.docDate, lang)}</td>
                <td>
                  <Link href={`/sales/${r.saleId}`} className="text-brand hover:underline">{docNo("S", r.saleId, legacyNo)}</Link>
                </td>
                <td>{customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in")}</td>
                <td className="text-right tabular-nums">{money(r.total, lang)}</td>
                <td className="text-right tabular-nums">{money(r.refunded, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
