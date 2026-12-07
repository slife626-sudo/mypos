import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { REF_LABEL, refLink } from "@/lib/accounting";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { debitNature, ledgerLines } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";

export const metadata = { title: "Ledger" };

/** খাতভিত্তিক লেজার — প্রারম্ভিক ব্যালান্স, প্রতিটা লেনদেন, চলমান ব্যালান্স */
export default async function Ledger({ searchParams }: { searchParams: Promise<{ account?: string; from?: string; to?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to } = range(sp);
  const all = await db.select().from(accounts).orderBy(asc(accounts.code));
  const acc = all.find((a) => a.id === Number(sp.account)) ?? all.find((a) => a.sysKey === "cash") ?? all[0];
  const nature = acc && debitNature(acc.type) ? 1 : -1;
  const { opening, lines } = acc ? await ledgerLines([acc.id], from, to) : { opening: 0, lines: [] };

  let bal = nature * opening;
  let td = 0,
    tc = 0;

  return (
    <div className="space-y-4">
      <ReportHead title={bn ? "লেজার" : "Ledger"} sub={acc ? `${acc.code} — ${bn && acc.nameBn ? acc.nameBn : acc.name}` : ""} action="/reports/ledger" lang={lang}>
        <Field label={bn ? "খাত" : "Account"}>
          <select name="account" defaultValue={acc?.id} className="input w-72">
            {all.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {bn && a.nameBn ? a.nameBn : a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "ধরন" : "Type"}</th>
              <th>{bn ? "ডকুমেন্ট" : "Doc"}</th>
              <th>{bn ? "বিবরণ" : "Particulars"}</th>
              <th className="text-right">{bn ? "ডেবিট" : "Debit"}</th>
              <th className="text-right">{bn ? "ক্রেডিট" : "Credit"}</th>
              <th className="text-right">{bn ? "ব্যালান্স" : "Balance"}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-gray-50 font-medium">
              <td colSpan={6}>{bn ? "প্রারম্ভিক ব্যালান্স" : "Opening balance"}</td>
              <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
            </tr>
            {lines.map((l) => {
              bal += nature * (l.debit - l.credit);
              td += l.debit;
              tc += l.credit;
              const link = refLink(l.ref_type, l.ref_id, { saleId: l.sale_id, purchaseId: l.purchase_id, kind: l.vkind });
              return (
                <tr key={l.line_id}>
                  <td className="whitespace-nowrap">{fmtDate(l.doc_date, lang)}</td>
                  <td>{REF_LABEL[l.ref_type] ? tr(REF_LABEL[l.ref_type], lang) : l.ref_type}</td>
                  <td>
                    <Link href={link.href} className="text-brand hover:underline">{link.no}</Link>
                  </td>
                  <td className="text-gray-600">{[l.party, l.others, l.memo].filter(Boolean).join(" · ")}</td>
                  <td className="text-right tabular-nums">{l.debit ? fmt(l.debit) : ""}</td>
                  <td className="text-right tabular-nums">{l.credit ? fmt(l.credit) : ""}</td>
                  <td className="text-right font-medium tabular-nums">{fmtSigned(bal)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={4}>{bn ? "মোট / সমাপনী ব্যালান্স" : "Total / closing balance"}</td>
              <td className="text-right tabular-nums">{fmt(td)}</td>
              <td className="text-right tabular-nums">{fmt(tc)}</td>
              <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {lines.length === 5000 && <p className="text-xs text-gray-500">{bn ? "প্রথম ৫০০০টি লেনদেন দেখানো হচ্ছে — তারিখের সীমা ছোট করুন" : "Showing first 5000 lines — narrow the dates"}</p>}
    </div>
  );
}
