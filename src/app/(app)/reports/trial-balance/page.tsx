import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { accountTotals } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt } from "../params";

export const metadata = { title: "Trial Balance" };

export default async function TrialBalance({ searchParams }: { searchParams: Promise<{ upto?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const upto = isDate(sp.upto) ? sp.upto : todayDhaka();
  const rows = (await accountTotals({ to: upto })).map((r) => ({ ...r, net: Math.round((r.debit - r.credit) * 100) / 100 })).filter((r) => r.net !== 0);
  const dr = rows.reduce((a, r) => a + Math.max(r.net, 0), 0);
  const cr = rows.reduce((a, r) => a + Math.max(-r.net, 0), 0);
  const balanced = Math.abs(dr - cr) < 0.005;

  return (
    <div className="space-y-4">
      <ReportHead title={bn ? "ট্রায়াল ব্যালান্স" : "Trial Balance"} sub={(bn ? "তারিখ পর্যন্ত: " : "As of ") + fmtDate(upto, lang)} action="/reports/trial-balance" lang={lang}>
        <Field label={bn ? "তারিখ পর্যন্ত" : "As of"}>
          <input type="date" name="upto" defaultValue={upto} className="input" />
        </Field>
      </ReportHead>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "কোড" : "Code"}</th>
              <th>{bn ? "খাত" : "Account"}</th>
              <th className="text-right">{bn ? "ডেবিট" : "Debit"}</th>
              <th className="text-right">{bn ? "ক্রেডিট" : "Credit"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-xs text-gray-500">{r.code}</td>
                <td>
                  <Link href={`/reports/ledger?account=${r.id}&from=2000-01-01&to=${upto}`} className="hover:text-brand hover:underline">
                    {bn && r.name_bn ? r.name_bn : r.name}
                  </Link>
                </td>
                <td className="text-right tabular-nums">{r.net > 0 ? fmt(r.net) : ""}</td>
                <td className="text-right tabular-nums">{r.net < 0 ? fmt(-r.net) : ""}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={2}>{bn ? "মোট" : "Total"}</td>
              <td className="text-right tabular-nums">{fmt(dr)}</td>
              <td className="text-right tabular-nums">{fmt(cr)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={`text-sm ${balanced ? "text-green-700" : "font-semibold text-red-600"}`}>
        {balanced ? (bn ? "✓ ডেবিট ও ক্রেডিট সমান" : "✓ Debits equal credits") : bn ? "⚠ ডেবিট ও ক্রেডিট মিলছে না" : "⚠ Debits and credits do not match"}
      </p>
    </div>
  );
}
