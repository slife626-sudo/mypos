import Link from "next/link";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { suppliers, purchaseReturns, purchases } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Purchase returns" };

export default async function PurchaseReturns({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; batch?: string; ok?: string }> }) {
  const user = await requirePerm("purchases.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;
  const batch = Number(sp.batch) || 0;

  const rows = await db
    .select({ r: purchaseReturns, legacyNo: purchases.legacyNo, supplier: suppliers.name })
    .from(purchaseReturns)
    .innerJoin(purchases, eq(purchases.id, purchaseReturns.purchaseId))
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .where(batch ? (eq(purchaseReturns.batchId, batch) as SQL) : and(gte(purchaseReturns.docDate, from), lte(purchaseReturns.docDate, to)))
    .orderBy(desc(purchaseReturns.docDate), desc(purchaseReturns.id))
    .limit(500);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{bn ? "ক্রয় ফেরত তালিকা" : "Purchase returns"}</h1>
        {user.perms.has("purchases.return") && (
          <Link href="/purchases/returns/supplier" className="btn-primary">{bn ? "+ সাপ্লায়ার ধরে ফেরত" : "+ Supplier return"}</Link>
        )}
        <form className="ml-auto flex gap-2" action="/purchases/returns">
          <input type="date" name="from" defaultValue={from} className="input w-40" />
          <input type="date" name="to" defaultValue={to} className="input w-40" />
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>
      {batch > 0 && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          {sp.ok === "returned" ? (bn ? "✓ ফেরত সেভ হয়েছে। " : "✓ Return saved. ") : ""}
          {bn ? `এই ফেরতে ${rows.length}টি ক্রয় থেকে বই ফেরত দেওয়া হয়েছে, মোট ` : `${rows.length} purchases, total `}
          <b>{money(String(rows.reduce((a, x) => a + Number(x.r.total), 0)), lang)}</b>
          {" · "}
          <Link href="/purchases/returns" className="underline">{bn ? "সব ফেরত দেখুন" : "Show all returns"}</Link>
        </p>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "ফেরত নং" : "Return no"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "ক্রয় নং" : "Purchase"}</th>
              <th>{bn ? "সাপ্লায়ার" : "Supplier"}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{bn ? "নগদ ফেরত পেয়েছি" : "Refunded"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "কোনো ফেরত নেই" : "No returns"}</td>
              </tr>
            )}
            {rows.map(({ r, legacyNo, supplier }) => (
              <tr key={r.id}>
                <td>
                  {docNo("PR", r.id)}
                  {r.batchId && <span className="ml-1 rounded bg-blue-50 px-1 text-[10px] text-blue-700">{bn ? "সাপ্লায়ার-ফেরত" : "batch"} #{r.batchId}</span>}
                </td>
                <td>{fmtDate(r.docDate, lang)}</td>
                <td>
                  <Link href={`/purchases/${r.purchaseId}`} className="text-brand hover:underline">{docNo("P", r.purchaseId, legacyNo)}</Link>
                </td>
                <td>{supplier ?? (bn ? "—" : "—")}</td>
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
