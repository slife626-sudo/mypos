import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { partyDues } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt } from "../params";

export const metadata = { title: "Dues" };

/** কার কাছে কত পাওনা (কাস্টমার) / কাকে কত দেনা (সাপ্লায়ার) */
export default async function Dues({ searchParams }: { searchParams: Promise<{ type?: string; upto?: string }> }) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind = sp.type === "supplier" ? "supplier" : "customer";
  const upto = isDate(sp.upto) ? sp.upto : todayDhaka();
  const rows = await partyDues(kind, upto);
  const total = rows.reduce((a, r) => a + r.balance, 0);

  return (
    <div className="space-y-4">
      <ReportHead
        title={kind === "customer" ? (bn ? "কাস্টমারের বাকির তালিকা" : "Customer dues (receivable)") : bn ? "সাপ্লায়ারের দেনার তালিকা" : "Supplier dues (payable)"}
        sub={(bn ? "তারিখ পর্যন্ত: " : "As of ") + fmtDate(upto, lang)}
        action="/reports/dues"
        lang={lang}
      >
        <Field label={bn ? "ধরন" : "Type"}>
          <select name="type" defaultValue={kind} className="input w-44">
            <option value="customer">{bn ? "কাস্টমার (পাওনা)" : "Customers"}</option>
            <option value="supplier">{bn ? "সাপ্লায়ার (দেনা)" : "Suppliers"}</option>
          </select>
        </Field>
        <Field label={bn ? "তারিখ পর্যন্ত" : "As of"}>
          <input type="date" name="upto" defaultValue={upto} className="input" />
        </Field>
      </ReportHead>

      <div className="card py-3">
        <span className="text-sm text-gray-500">{bn ? "মোট: " : "Total: "}</span>
        <span className="text-lg font-bold text-red-600 tabular-nums">৳ {fmt(total)}</span>
        <span className="ml-3 text-sm text-gray-500">({rows.length})</span>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{bn ? "নাম" : "Name"}</th>
              <th>{bn ? "ফোন" : "Phone"}</th>
              <th>{bn ? "শেষ লেনদেন" : "Last activity"}</th>
              <th className="text-right">{kind === "customer" ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable"}</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "কোনো বাকি নেই" : "Nothing outstanding"}</td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td className="text-gray-400">{i + 1}</td>
                <td>
                  <Link href={`/reports/ledger?type=${kind}&id=${r.id}`} className="text-brand hover:underline">{r.name}</Link>
                </td>
                <td className="text-gray-600">{r.phone}</td>
                <td className="text-gray-600">{fmtDate(r.last_date, lang)}</td>
                <td className={`text-right font-medium tabular-nums ${r.balance > 0 ? "text-red-600" : "text-green-700"}`}>
                  {r.balance < 0 ? `(${fmt(-r.balance)})` : fmt(r.balance)}
                </td>
                <td className="no-print text-right">
                  {r.balance > 0 && user.perms.has("vouchers.create") && (
                    <Link href={`/vouchers/new?kind=${kind === "customer" ? "receive" : "payment"}&party=${r.id}`} className="text-sm text-brand hover:underline">
                      {kind === "customer" ? (bn ? "আদায়" : "Receive") : bn ? "পরিশোধ" : "Pay"}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        {bn ? "বন্ধনীতে থাকা মানে উল্টো — যেমন কাস্টমার আগাম দিয়ে রেখেছে।" : "Amounts in brackets are advances (the other way round)."}
      </p>
    </div>
  );
}
