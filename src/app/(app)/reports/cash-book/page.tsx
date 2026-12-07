import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, REF_LABEL, refLink } from "@/lib/accounting";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { ledgerLines } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";

export const metadata = { title: "Receipts & Payments" };

/** ক্যাশ বুক — নগদ/ব্যাংকে কী এল, কী গেল */
export default async function CashBook({ searchParams }: { searchParams: Promise<{ account?: string; from?: string; to?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to } = range(sp);
  const cash = await cashAccounts();
  const one = cash.find((a) => a.id === Number(sp.account));
  const ids = one ? [one.id] : cash.map((a) => a.id);
  const { opening, lines } = await ledgerLines(ids, from, to);

  let bal = opening;
  let tin = 0,
    tout = 0;

  return (
    <div className="space-y-4">
      <ReportHead
        title={bn ? "ক্যাশ বুক (আয়-ব্যয়)" : "Receipts & Payments"}
        sub={one ? acctLabel(one, lang) : bn ? "সব নগদ/ব্যাংক হিসাব" : "All cash & bank accounts"}
        action="/reports/cash-book"
        lang={lang}
      >
        <Field label={bn ? "হিসাব" : "Account"}>
          <select name="account" defaultValue={one?.id ?? ""} className="input w-64">
            <option value="">{bn ? "সব নগদ/ব্যাংক" : "All cash & bank"}</option>
            {cash.map((a) => (
              <option key={a.id} value={a.id}>{acctLabel(a, lang)}</option>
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
              <th className="text-right">{bn ? "জমা (এসেছে)" : "Receipts"}</th>
              <th className="text-right">{bn ? "খরচ (গেছে)" : "Payments"}</th>
              <th className="text-right">{bn ? "ব্যালান্স" : "Balance"}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-gray-50 font-medium">
              <td colSpan={6}>{bn ? "প্রারম্ভিক জের" : "Opening balance"}</td>
              <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
            </tr>
            {lines.map((l) => {
              bal += l.debit - l.credit;
              tin += l.debit;
              tout += l.credit;
              const link = refLink(l.ref_type, l.ref_id, { saleId: l.sale_id, purchaseId: l.purchase_id, kind: l.vkind });
              return (
                <tr key={l.line_id}>
                  <td className="whitespace-nowrap">{fmtDate(l.doc_date, lang)}</td>
                  <td>{REF_LABEL[l.ref_type] ? tr(REF_LABEL[l.ref_type], lang) : l.ref_type}</td>
                  <td>
                    <Link href={link.href} className="text-brand hover:underline">{link.no}</Link>
                  </td>
                  <td className="text-gray-600">{[l.others, l.memo].filter(Boolean).join(" · ")}</td>
                  <td className="text-right text-green-700 tabular-nums">{l.debit ? fmt(l.debit) : ""}</td>
                  <td className="text-right text-red-700 tabular-nums">{l.credit ? fmt(l.credit) : ""}</td>
                  <td className="text-right font-medium tabular-nums">{fmtSigned(bal)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={4}>{bn ? "মোট / সমাপনী জের" : "Total / closing balance"}</td>
              <td className="text-right tabular-nums">{fmt(tin)}</td>
              <td className="text-right tabular-nums">{fmt(tout)}</td>
              <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
