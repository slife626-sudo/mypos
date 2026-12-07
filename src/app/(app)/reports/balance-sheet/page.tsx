import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { accountTotals, type AcctBal } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmtSigned } from "../params";

export const metadata = { title: "Balance Sheet" };

export default async function BalanceSheet({ searchParams }: { searchParams: Promise<{ upto?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const upto = isDate(sp.upto) ? sp.upto : todayDhaka();
  const rows = await accountTotals({ to: upto });
  const dr = (r: AcctBal) => r.debit - r.credit;
  const cr = (r: AcctBal) => r.credit - r.debit;
  const nz = (v: number) => Math.round(v * 100) !== 0;

  const assets = rows.filter((r) => r.type === "asset" && nz(dr(r)));
  const liabilities = rows.filter((r) => r.type === "liability" && nz(cr(r)));
  const equity = rows.filter((r) => r.type === "equity" && nz(cr(r)));
  // এখন পর্যন্ত সব আয় − সব খরচ = সঞ্চিত লাভ
  const profit = rows.filter((r) => r.type === "income").reduce((a, r) => a + cr(r), 0) - rows.filter((r) => r.type === "expense").reduce((a, r) => a + dr(r), 0);

  const tA = assets.reduce((a, r) => a + dr(r), 0);
  const tL = liabilities.reduce((a, r) => a + cr(r), 0);
  const tE = equity.reduce((a, r) => a + cr(r), 0) + profit;
  const ok = Math.abs(tA - (tL + tE)) < 0.005;
  const nm = (r: AcctBal) => (bn && r.name_bn ? r.name_bn : r.name);
  const led = (r: AcctBal) => `/reports/ledger?account=${r.id}&from=2000-01-01&to=${upto}`;

  const Section = ({ title, list, val, total, extra }: { title: string; list: AcctBal[]; val: (r: AcctBal) => number; total: number; extra?: React.ReactNode }) => (
    <>
      <tr>
        <td colSpan={2} className="bg-gray-50 pt-3 font-semibold">{title}</td>
      </tr>
      {list.map((r) => (
        <tr key={r.id}>
          <td className="pl-8">
            <Link href={led(r)} className="hover:text-brand hover:underline">{nm(r)}</Link>
          </td>
          <td className="text-right tabular-nums">{fmtSigned(val(r))}</td>
        </tr>
      ))}
      {extra}
      <tr className="font-bold">
        <td>{bn ? `মোট ${title}` : `Total ${title.toLowerCase()}`}</td>
        <td className="text-right tabular-nums">{fmtSigned(total)}</td>
      </tr>
    </>
  );

  return (
    <div className="space-y-4">
      <ReportHead title={bn ? "ব্যালান্স শিট" : "Balance Sheet"} sub={(bn ? "তারিখ: " : "As of ") + fmtDate(upto, lang)} action="/reports/balance-sheet" lang={lang}>
        <Field label={bn ? "তারিখ" : "As of"}>
          <input type="date" name="upto" defaultValue={upto} className="input" />
        </Field>
      </ReportHead>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-0">
          <table className="data-table">
            <tbody>
              <Section title={bn ? "সম্পদ" : "Assets"} list={assets} val={dr} total={tA} />
            </tbody>
          </table>
        </div>
        <div className="card p-0">
          <table className="data-table">
            <tbody>
              <Section title={bn ? "দায়" : "Liabilities"} list={liabilities} val={cr} total={tL} />
              <Section
                title={bn ? "মূলধন" : "Equity"}
                list={equity}
                val={cr}
                total={tE}
                extra={
                  <tr>
                    <td className="pl-8">
                      <Link href={`/reports/profit-loss?from=2000-01-01&to=${upto}`} className="hover:text-brand hover:underline">
                        {bn ? "সঞ্চিত লাভ/ক্ষতি" : "Retained earnings"}
                      </Link>
                    </td>
                    <td className="text-right tabular-nums">{fmtSigned(profit)}</td>
                  </tr>
                }
              />
              <tr className="text-base font-bold">
                <td>{bn ? "দায় + মূলধন" : "Liabilities + equity"}</td>
                <td className="text-right tabular-nums">{fmtSigned(tL + tE)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p className={`text-sm ${ok ? "text-green-700" : "font-semibold text-red-600"}`}>
        {ok ? (bn ? "✓ সম্পদ = দায় + মূলধন" : "✓ Assets = liabilities + equity") : bn ? "⚠ হিসাব মিলছে না" : "⚠ Does not balance"}
      </p>
    </div>
  );
}
