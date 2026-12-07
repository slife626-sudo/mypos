import Link from "next/link";
import { and, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { purchases, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { likeEscape } from "@/lib/crud";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Purchases" };
const PAGE = 50;

export default async function PurchaseList({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string; page?: string }> }) {
  const user = await requirePerm("purchases.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const conds: (SQL | undefined)[] = [gte(purchases.docDate, from), lte(purchases.docDate, to)];
  if (q) {
    const idFromNo = Number(q.replace(/^P-0*/i, ""));
    conds.push(
      or(
        ilike(suppliers.name, `%${likeEscape(q)}%`),
        ilike(purchases.supplierRef, `%${likeEscape(q)}%`),
        Number.isInteger(idFromNo) && idFromNo > 0 ? eq(purchases.id, idFromNo) : undefined,
      ),
    );
  }
  const where = and(...conds);

  const [rows, [sum]] = await Promise.all([
    db
      .select({
        id: purchases.id,
        legacyNo: purchases.legacyNo,
        docDate: purchases.docDate,
        supplier: suppliers.name,
        supplierRef: purchases.supplierRef,
        total: purchases.total,
        paid: purchases.paid,
      })
      .from(purchases)
      .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .where(where)
      .orderBy(desc(purchases.docDate), desc(purchases.id))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
    db
      .select({
        n: sql<number>`count(*)`.mapWith(Number),
        total: sql<string>`coalesce(sum(${purchases.total}), 0)`,
        paid: sql<string>`coalesce(sum(${purchases.paid}), 0)`,
      })
      .from(purchases)
      .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .where(where),
  ]);
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const qs = (p: number) => `/purchases?${new URLSearchParams({ from, to, ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{bn ? "ক্রয় তালিকা" : "Purchases"}</h1>
        <form className="ml-auto flex flex-wrap items-end gap-2" action="/purchases">
          <input type="date" name="from" defaultValue={from} className="input w-40" />
          <input type="date" name="to" defaultValue={to} className="input w-40" />
          <input name="q" defaultValue={q} placeholder={bn ? "ক্রয় নং / সাপ্লায়ার / চালান নং" : "Purchase no / supplier / ref"} className="input w-60" />
          <button className="btn-outline">{bn ? "খুঁজুন" : "Search"}</button>
        </form>
        {user.perms.has("purchases.create") && (
          <Link href="/purchases/new" className="btn-primary">+ {bn ? "নতুন ক্রয়" : "New purchase"}</Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat label={bn ? "ক্রয়" : "Purchases"} value={String(sum.n)} />
        <Stat label={bn ? "মোট ক্রয়" : "Total"} value={money(sum.total, lang)} />
        <Stat label={bn ? "পরিশোধ" : "Paid"} value={money(sum.paid, lang)} />
        <Stat label={bn ? "পাওনা (সাপ্লায়ার)" : "Payable"} value={money(Number(sum.total) - Number(sum.paid), lang)} red />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "ক্রয় নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "সাপ্লায়ার" : "Supplier"}</th>
              <th>{bn ? "চালান নং" : "Ref"}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{bn ? "পরিশোধ" : "Paid"}</th>
              <th className="text-right">{bn ? "বাকি" : "Due"}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">{bn ? "কোনো ক্রয় নেই" : "No purchases"}</td>
              </tr>
            )}
            {list.map((p) => {
              const due = Number(p.total) - Number(p.paid);
              return (
                <tr key={p.id}>
                  <td>
                    <Link href={`/purchases/${p.id}`} className="font-medium text-brand hover:underline">{docNo("P", p.id, p.legacyNo)}</Link>
                  </td>
                  <td>{fmtDate(p.docDate, lang)}</td>
                  <td>{p.supplier ?? "—"}</td>
                  <td className="text-gray-600">{p.supplierRef}</td>
                  <td className="text-right tabular-nums">{money(p.total, lang)}</td>
                  <td className="text-right tabular-nums">{money(p.paid, lang)}</td>
                  <td className={`text-right tabular-nums ${due > 0 ? "text-red-600" : ""}`}>{money(due, lang)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex justify-between">
        {page > 1 ? <Link className="btn-outline" href={qs(page - 1)}>← {bn ? "আগের" : "Previous"}</Link> : <span />}
        {hasNext && <Link className="btn-outline" href={qs(page + 1)}>{bn ? "পরের" : "Next"} →</Link>}
      </div>
    </div>
  );
}

function Stat({ label, value, red }: { label: string; value: string; red?: boolean }) {
  return (
    <div className="card py-3">
      <div className="text-xs font-semibold text-gray-500 uppercase">{label}</div>
      <div className={`mt-1 text-lg font-bold tabular-nums ${red ? "text-red-600" : ""}`}>{value}</div>
    </div>
  );
}
