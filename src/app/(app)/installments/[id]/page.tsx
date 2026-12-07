import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, installmentDues, installmentPlans, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, todayDhaka } from "@/lib/docs";
import { planSchedule } from "@/lib/installments";
import { getT, money } from "@/lib/i18n";
import { Flash } from "@/components/Flash";
import { PrintButton } from "@/components/PrintButton";
import { setPlanStatus } from "../actions";

const ST: Record<string, { bn: string; en: string; cls: string }> = {
  paid: { bn: "শোধ", en: "Paid", cls: "bg-green-100 text-green-800" },
  partial: { bn: "আংশিক", en: "Partial", cls: "bg-amber-100 text-amber-800" },
  overdue: { bn: "মেয়াদোত্তীর্ণ", en: "Overdue", cls: "bg-red-100 text-red-700" },
  upcoming: { bn: "আসন্ন", en: "Upcoming", cls: "bg-gray-100 text-gray-700" },
};

export default async function PlanView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("installments.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();

  const [row] = await db
    .select({ p: installmentPlans, customer: customers.name, phone: customers.phone })
    .from(installmentPlans)
    .innerJoin(customers, eq(customers.id, installmentPlans.customerId))
    .where(eq(installmentPlans.id, id));
  if (!row) notFound();
  const p = row.p;
  const [{ dues, paid }, receipts] = await Promise.all([
    planSchedule(id, today),
    db
      .select({ v: vouchers, seq: installmentDues.seq })
      .from(vouchers)
      .innerJoin(installmentDues, eq(installmentDues.id, vouchers.installmentDueId))
      .where(sql`${installmentDues.planId} = ${id}`)
      .orderBy(asc(vouchers.docDate), asc(vouchers.id)),
  ]);
  const next = dues.find((d) => d.status !== "paid");
  const canCollect = user.perms.has("vouchers.create") && p.status === "active" && next;
  const remaining = Math.max(0, Number(p.total) - paid);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href="/installments" className="text-sm text-brand hover:underline">← {bn ? "কিস্তি" : "Installments"}</Link>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
          {canCollect && (
            <Link
              href={`/vouchers/new?kind=receive&party=${p.customerId}&due=${next.id}&amount=${(next.amount - next.paid).toFixed(2)}`}
              className="btn-primary"
            >
              {bn ? `${next.seq} নং কিস্তি আদায়` : `Collect installment #${next.seq}`}
            </Link>
          )}
          {user.perms.has("installments.manage") && (
            <form action={setPlanStatus.bind(null, id, p.status === "active" ? "closed" : "active")}>
              <button className="btn-outline">{p.status === "active" ? (bn ? "প্ল্যান বন্ধ করুন" : "Close plan") : bn ? "আবার চালু করুন" : "Reopen"}</button>
            </form>
          )}
        </div>
      </div>
      <div className="no-print">
        <Flash ok={sp.ok ? (bn ? "সেভ হয়েছে" : "Saved") : undefined} />
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <div className="text-lg font-bold">
              {bn ? "কিস্তির প্ল্যান" : "Installment plan"} IP-{String(id).padStart(5, "0")}
              {p.status === "closed" && <span className="ml-2 rounded bg-gray-200 px-2 py-0.5 text-sm">{bn ? "বন্ধ" : "Closed"}</span>}
            </div>
            <div className="text-sm">
              <Link href={`/reports/ledger?type=customer&id=${p.customerId}`} className="font-medium hover:text-brand hover:underline">{row.customer}</Link>
              {row.phone && <span className="text-gray-500"> · {row.phone}</span>}
            </div>
            {p.saleId && (
              <div className="text-sm text-gray-600">
                {bn ? "ইনভয়েস: " : "Invoice: "}
                <Link href={`/sales/${p.saleId}`} className="text-brand hover:underline">{docNo("S", p.saleId)}</Link>
              </div>
            )}
            {p.note && <div className="text-sm text-gray-600">{p.note}</div>}
          </div>
          <div className="grid grid-cols-3 gap-4 text-right text-sm">
            <div>
              <div className="text-gray-500">{bn ? "মোট" : "Total"}</div>
              <div className="font-bold tabular-nums">{money(p.total, lang)}</div>
            </div>
            <div>
              <div className="text-gray-500">{bn ? "আদায়" : "Paid"}</div>
              <div className="font-bold text-green-700 tabular-nums">{money(paid, lang)}</div>
            </div>
            <div>
              <div className="text-gray-500">{bn ? "বাকি" : "Remaining"}</div>
              <div className="font-bold text-red-600 tabular-nums">{money(remaining, lang)}</div>
            </div>
          </div>
        </div>

        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{bn ? "তারিখ" : "Due date"}</th>
              <th className="text-right">{bn ? "কিস্তি" : "Amount"}</th>
              <th className="text-right">{bn ? "আদায়" : "Paid"}</th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
            </tr>
          </thead>
          <tbody>
            {dues.map((d) => (
              <tr key={d.id}>
                <td>{d.seq}</td>
                <td>{fmtDate(d.due_date, lang)}</td>
                <td className="text-right tabular-nums">{money(d.amount, lang)}</td>
                <td className="text-right tabular-nums">{d.paid ? money(d.paid, lang) : ""}</td>
                <td>
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${ST[d.status].cls}`}>{ST[d.status][lang]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {receipts.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">{bn ? "আদায়ের রসিদ" : "Receipts"}</h2>
          <table className="data-table">
            <tbody>
              {receipts.map(({ v, seq }) => (
                <tr key={v.id} className={v.status === "void" ? "text-gray-400 line-through" : ""}>
                  <td>
                    <Link href={`/vouchers/${v.id}`} className="text-brand hover:underline">{docNo("RV", v.id)}</Link>
                  </td>
                  <td>{fmtDate(v.docDate, lang)}</td>
                  <td className="text-gray-600">{bn ? `${seq} নং কিস্তি` : `Installment #${seq}`}</td>
                  <td className="text-right tabular-nums">{money(v.amount, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
