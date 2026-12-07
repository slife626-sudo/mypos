import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate, todayDhaka } from "@/lib/docs";
import { planSummaries } from "@/lib/installments";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Installments" };

export default async function Installments({ searchParams }: { searchParams: Promise<{ status?: string; only?: string }> }) {
  const user = await requirePerm("installments.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const status = sp.status === "closed" ? "closed" : sp.status === "all" ? "all" : "active";
  let rows = await planSummaries(today, status);
  if (sp.only === "overdue") rows = rows.filter((r) => r.overdue > 0.004);
  const overdueTotal = rows.reduce((a, r) => a + r.overdue, 0);
  const remaining = rows.reduce((a, r) => a + r.remaining, 0);

  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={on ? "btn-primary" : "btn-outline"}>{label}</Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{bn ? "কিস্তি" : "Installments"}</h1>
        <div className="ml-2 flex flex-wrap gap-2">
          {tab("/installments", bn ? "চলমান" : "Active", status === "active" && sp.only !== "overdue")}
          {tab("/installments?only=overdue", bn ? "মেয়াদ পেরোনো" : "Overdue", sp.only === "overdue")}
          {tab("/installments?status=closed", bn ? "বন্ধ" : "Closed", status === "closed")}
          {tab("/installments?status=all", bn ? "সব" : "All", status === "all" && sp.only !== "overdue")}
        </div>
        {user.perms.has("installments.manage") && (
          <Link href="/installments/new" className="btn-primary ml-auto">+ {bn ? "নতুন প্ল্যান" : "New plan"}</Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card py-3">
          <div className="text-xs font-semibold text-gray-500 uppercase">{bn ? "প্ল্যান" : "Plans"}</div>
          <div className="mt-1 text-lg font-bold">{rows.length}</div>
        </div>
        <div className="card py-3">
          <div className="text-xs font-semibold text-gray-500 uppercase">{bn ? "আদায় বাকি" : "Remaining"}</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{money(remaining, lang)}</div>
        </div>
        <div className="card py-3">
          <div className="text-xs font-semibold text-gray-500 uppercase">{bn ? "মেয়াদ পেরিয়ে গেছে" : "Overdue"}</div>
          <div className="mt-1 text-lg font-bold text-red-600 tabular-nums">{money(overdueTotal, lang)}</div>
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "নং" : "No"}</th>
              <th>{bn ? "কাস্টমার" : "Customer"}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{bn ? "আদায়" : "Paid"}</th>
              <th className="text-right">{bn ? "বাকি" : "Remaining"}</th>
              <th className="text-right">{bn ? "মেয়াদোত্তীর্ণ" : "Overdue"}</th>
              <th>{bn ? "পরের কিস্তি" : "Next due"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">{bn ? "কোনো প্ল্যান নেই" : "No plans"}</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={r.status === "closed" ? "text-gray-400" : ""}>
                <td>
                  <Link href={`/installments/${r.id}`} className="text-brand hover:underline">IP-{String(r.id).padStart(5, "0")}</Link>
                </td>
                <td>
                  {r.customer}
                  {r.phone && <span className="text-gray-500"> · {r.phone}</span>}
                </td>
                <td className="text-right tabular-nums">{money(r.total, lang)}</td>
                <td className="text-right tabular-nums">{money(r.paid, lang)}</td>
                <td className="text-right tabular-nums">{money(r.remaining, lang)}</td>
                <td className={`text-right tabular-nums ${r.overdue > 0.004 ? "font-semibold text-red-600" : "text-gray-400"}`}>{money(r.overdue, lang)}</td>
                <td className={r.next_due && r.next_due < today ? "text-red-600" : ""}>{r.next_due ? fmtDate(r.next_due, lang) : bn ? "সব শোধ" : "Paid off"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
