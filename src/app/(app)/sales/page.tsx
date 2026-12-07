import Link from "next/link";
import { and, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { customers, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { likeEscape } from "@/lib/crud";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Sales" };
const PAGE = 50;

export default async function SalesList({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string; page?: string }> }) {
  const user = await requirePerm("sales.view");
  const { lang } = await getT();
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const conds: (SQL | undefined)[] = [gte(sales.docDate, from), lte(sales.docDate, to)];
  if (q) {
    const idFromNo = Number(q.replace(/^S-0*/i, ""));
    conds.push(
      or(
        ilike(customers.name, `%${likeEscape(q)}%`),
        ilike(customers.phone, `%${likeEscape(q)}%`),
        eq(sales.legacyNo, q),
        Number.isInteger(idFromNo) && idFromNo > 0 ? eq(sales.id, idFromNo) : undefined,
      ),
    );
  }
  const where = and(...conds);

  const [rows, [sum]] = await Promise.all([
    db
      .select({
        id: sales.id,
        legacyNo: sales.legacyNo,
        docDate: sales.docDate,
        customer: customers.name,
        total: sales.total,
        paid: sales.paid,
        status: sales.status,
      })
      .from(sales)
      .leftJoin(customers, eq(customers.id, sales.customerId))
      .where(where)
      .orderBy(desc(sales.docDate), desc(sales.id))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
    db
      .select({
        n: sql<number>`count(*) filter (where ${sales.status} = 'posted')`.mapWith(Number),
        total: sql<string>`coalesce(sum(${sales.total}) filter (where ${sales.status} = 'posted'), 0)`,
        paid: sql<string>`coalesce(sum(${sales.paid}) filter (where ${sales.status} = 'posted'), 0)`,
      })
      .from(sales)
      .leftJoin(customers, eq(customers.id, sales.customerId))
      .where(where),
  ]);
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const bn = lang === "bn";
  const qs = (p: number) => `/sales?${new URLSearchParams({ from, to, ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{bn ? "বিক্রয় তালিকা" : "Sales"}</h1>
        <form className="ml-auto flex flex-wrap items-end gap-2" action="/sales">
          <input type="date" name="from" defaultValue={from} className="input w-40" />
          <input type="date" name="to" defaultValue={to} className="input w-40" />
          <input name="q" defaultValue={q} placeholder={bn ? "ইনভয়েস নং / কাস্টমার / ফোন" : "Invoice no / customer / phone"} className="input w-60" />
          <button className="btn-outline">{bn ? "খুঁজুন" : "Search"}</button>
        </form>
        {user.perms.has("sales.create") && (
          <Link href="/sales/new" className="btn-primary">+ {bn ? "নতুন বিক্রয়" : "New sale"}</Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat label={bn ? "ইনভয়েস" : "Invoices"} value={String(sum.n)} />
        <Stat label={bn ? "মোট বিক্রয়" : "Total sales"} value={money(sum.total, lang)} />
        <Stat label={bn ? "আদায়" : "Collected"} value={money(sum.paid, lang)} />
        <Stat label={bn ? "বাকি" : "Due"} value={money(Number(sum.total) - Number(sum.paid), lang)} red />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "ইনভয়েস" : "Invoice"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "কাস্টমার" : "Customer"}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{bn ? "পরিশোধ" : "Paid"}</th>
              <th className="text-right">{bn ? "বাকি" : "Due"}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "কোনো বিক্রয় নেই" : "No sales"}</td>
              </tr>
            )}
            {list.map((s) => {
              const due = Number(s.total) - Number(s.paid);
              const voided = s.status === "void";
              return (
                <tr key={s.id} className={voided ? "text-gray-400 line-through" : ""}>
                  <td>
                    <Link href={`/sales/${s.id}`} className="font-medium text-brand hover:underline">{docNo("S", s.id, s.legacyNo)}</Link>
                    <a href={`/print/sale/${s.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "রিসিট প্রিন্ট" : "Print receipt"} className="no-print ml-2 text-gray-400 hover:text-brand">🖨</a>
                  </td>
                  <td>{fmtDate(s.docDate, lang)}</td>
                  <td>{s.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in")}</td>
                  <td className="text-right tabular-nums">{money(s.total, lang)}</td>
                  <td className="text-right tabular-nums">{money(s.paid, lang)}</td>
                  <td className={`text-right tabular-nums ${due > 0 && !voided ? "text-red-600" : ""}`}>{money(due, lang)}</td>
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
