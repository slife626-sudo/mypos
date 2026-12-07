import Link from "next/link";
import { count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, items, suppliers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, docNo, todayDhaka } from "@/lib/docs";
import { planSummaries } from "@/lib/installments";
import { getT, money, num } from "@/lib/i18n";

export const metadata = { title: "Dashboard" };

type Card = { label: string; value: string; href?: string; tone?: "red" | "amber" | "green" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const bn = lang === "bn";
  const { denied } = await searchParams;
  const today = todayDhaka();
  const monthStart = today.slice(0, 8) + "01";
  const can = (p: string) => user.perms.has(p);

  const cards: Card[] = [];
  let recent: { id: number; legacy_no: string | null; customer: string | null; total: string; paid: string }[] = [];

  if (can("sales.view")) {
    const r = await db.execute(sql`
      select
        coalesce(sum(total) filter (where doc_date = ${today}), 0)::text as today_total,
        count(*) filter (where doc_date = ${today})::int as today_n,
        coalesce(sum(total) filter (where doc_date >= ${monthStart}), 0)::text as month_total,
        coalesce(sum(total - paid) filter (where doc_date >= ${monthStart}), 0)::text as month_due
      from sales where status = 'posted' and doc_date >= ${monthStart}`);
    const s = r.rows[0] as { today_total: string; today_n: number; month_total: string; month_due: string };
    cards.push(
      { label: bn ? `আজকের বিক্রয় (${num(s.today_n, lang)}টি)` : `Today's sales (${s.today_n})`, value: money(s.today_total, lang), href: `/sales?from=${today}&to=${today}`, tone: "green" },
      { label: bn ? "এই মাসের বিক্রয়" : "This month's sales", value: money(s.month_total, lang), href: "/sales" },
      { label: bn ? "এই মাসের বাকি" : "Due this month", value: money(s.month_due, lang), href: "/sales", tone: "red" },
    );
    const rr = await db.execute(sql`
      select s.id, s.legacy_no, c.name as customer, s.total::text, s.paid::text
      from sales s left join customers c on c.id = s.customer_id
      where s.status = 'posted' order by s.id desc limit 8`);
    recent = rr.rows as typeof recent;
  }

  if (can("reports.view")) {
    // নগদ/ব্যাংকে কত আছে, কাস্টমারের কাছে কত পাওনা, সাপ্লায়ারকে কত দেনা
    const r = await db.execute(sql`
      select coalesce(sum(l.debit - l.credit) filter (where a.is_cash), 0)::text as cash,
             coalesce(sum(l.debit - l.credit) filter (where a.sys_key = 'ar'), 0)::text as ar,
             coalesce(sum(l.credit - l.debit) filter (where a.sys_key = 'ap'), 0)::text as ap
      from journal_lines l join accounts a on a.id = l.account_id`);
    const b = r.rows[0] as { cash: string; ar: string; ap: string };
    cards.push(
      { label: bn ? "নগদ ও ব্যাংকে আছে" : "Cash & bank", value: money(b.cash, lang), href: "/reports/cash-book", tone: "green" },
      { label: bn ? "কাস্টমারের কাছে পাওনা" : "Receivable", value: money(b.ar, lang), href: "/reports/dues?type=customer", tone: "red" },
      { label: bn ? "সাপ্লায়ারকে দেনা" : "Payable", value: money(b.ap, lang), href: "/reports/dues?type=supplier", tone: "amber" },
    );
  }

  if (can("installments.view")) {
    const plans = await planSummaries(today);
    const od = plans.filter((p) => p.overdue > 0.004);
    if (plans.length) {
      cards.push({
        label: bn ? `মেয়াদোত্তীর্ণ কিস্তি (${num(od.length, lang)} জন)` : `Overdue installments (${od.length})`,
        value: money(od.reduce((a, p) => a + p.overdue, 0), lang),
        href: "/installments?only=overdue",
        tone: od.length ? "red" : undefined,
      });
    }
  }

  if (can("inventory.view")) {
    const whs = await allowedWarehouses(user);
    if (whs.length) {
      const whList = sql.join(whs.map((w) => sql`${w.id}`), sql`, `);
      const r = await db.execute(sql`
        select count(*)::int as n from items i
        left join (select item_id, sum(qty) qty from stock_movements where warehouse_id in (${whList}) group by item_id) s on s.item_id = i.id
        where i.active and not i.is_package and i.item_type = 'product'
          and i.reorder_level > 0 and coalesce(s.qty, 0) <= i.reorder_level`);
      const n = (r.rows[0] as { n: number }).n;
      cards.push({ label: bn ? "কম স্টক / রিঅর্ডার" : "Low stock / reorder", value: num(n, lang), href: "/inventory?low=1", tone: "amber" });
    }
  }

  const [[i], [c], [sp]] = await Promise.all([
    db.select({ n: count() }).from(items).where(eq(items.active, true)),
    db.select({ n: count() }).from(customers).where(eq(customers.active, true)),
    db.select({ n: count() }).from(suppliers).where(eq(suppliers.active, true)),
  ]);
  if (can("items.view")) cards.push({ label: bn ? "সক্রিয় আইটেম" : "Active items", value: num(i.n, lang), href: "/items" });
  if (can("customers.view")) cards.push({ label: bn ? "কাস্টমার" : "Customers", value: num(c.n, lang), href: "/m/customers" });
  if (can("suppliers.view")) cards.push({ label: bn ? "সাপ্লায়ার" : "Suppliers", value: num(sp.n, lang), href: "/m/suppliers" });

  const tone = { red: "text-red-600", amber: "text-amber-600", green: "text-green-700" };
  const quick = [
    { href: "/sales/new", perm: "sales.create", label: bn ? "🛒 নতুন বিক্রয়" : "🛒 New sale" },
    { href: "/purchases/new", perm: "purchases.create", label: bn ? "📦 নতুন ক্রয়" : "📦 New purchase" },
    { href: "/inventory", perm: "inventory.view", label: bn ? "📊 স্টক" : "📊 Stock" },
    { href: "/inventory/adjustments/new", perm: "inventory.adjust", label: bn ? "⚖️ স্টক সমন্বয়" : "⚖️ Adjust stock" },
    { href: "/vouchers/new?kind=receive", perm: "vouchers.create", label: bn ? "💰 আদায়" : "💰 Receive" },
    { href: "/vouchers/new?kind=expense", perm: "vouchers.create", label: bn ? "💳 খরচ" : "💳 Expense" },
  ].filter((q) => can(q.perm));

  return (
    <div className="space-y-6">
      {denied && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("denied")}</p>}
      <div className="card flex flex-wrap items-center gap-3 border-t-4 border-t-brand">
        <h1 className="text-2xl font-bold">
          {t("welcome")}, {user.fullName}
        </h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {quick.map((q) => (
            <Link key={q.href} href={q.href} className="btn-outline">{q.label}</Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((k) => {
          const body = (
            <div className="card h-full transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{k.label}</div>
              <div className={`mt-2 text-2xl font-bold tabular-nums ${k.tone ? tone[k.tone] : ""}`}>{k.value}</div>
            </div>
          );
          return k.href ? (
            <Link key={k.label} href={k.href}>{body}</Link>
          ) : (
            <div key={k.label}>{body}</div>
          );
        })}
      </div>

      {recent.length > 0 && (
        <div className="card">
          <h2 className="mb-3 font-semibold">{bn ? "সাম্প্রতিক বিক্রয়" : "Recent sales"}</h2>
          <table className="data-table">
            <tbody>
              {recent.map((r) => {
                const due = Number(r.total) - Number(r.paid);
                return (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/sales/${r.id}`} className="text-brand hover:underline">{docNo("S", r.id, r.legacy_no)}</Link>
                    </td>
                    <td>{r.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in")}</td>
                    <td className="text-right tabular-nums">{money(r.total, lang)}</td>
                    <td className={`text-right tabular-nums ${due > 0 ? "text-red-600" : "text-gray-400"}`}>
                      {due > 0 ? (bn ? "বাকি " : "Due ") + money(due, lang) : bn ? "পরিশোধিত" : "Paid"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
