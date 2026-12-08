import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { accountTotals, type AcctBal } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmtSigned, range } from "../params";

export const metadata = { title: "Profit & Loss" };

export default async function ProfitLoss({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to } = range(sp);
  const rows = await accountTotals({ from, to, types: ["income", "expense"] });
  const inc = (r: AcctBal) => r.credit - r.debit; // আয়ের খাতে ক্রেডিট ধনাত্মক
  const exp = (r: AcctBal) => r.debit - r.credit;
  const k = (key: string) => rows.find((r) => r.sys_key === key);

  const sales = k("sales") ? inc(k("sales")!) : 0;
  const returns = k("sales_return") ? -inc(k("sales_return")!) : 0;
  // বিক্রয় ছাড় (লাইনের ছাড়, অতিরিক্ত ছাড়, আদায়ে ছাড়) বিক্রয় থেকে বাদ — অন্যান্য আয়ে নয়
  const disc = k("sales_discount") ? -inc(k("sales_discount")!) : 0;
  const netSales = sales - returns - disc;
  const cogs = k("cogs") ? exp(k("cogs")!) : 0;
  const gross = netSales - cogs;
  const otherInc = rows.filter((r) => r.type === "income" && !["sales", "sales_return", "sales_discount"].includes(r.sys_key ?? "") && inc(r) !== 0);
  const expenses = rows.filter((r) => r.type === "expense" && r.sys_key !== "cogs" && exp(r) !== 0);
  const otherTotal = otherInc.reduce((a, r) => a + inc(r), 0);
  const expTotal = expenses.reduce((a, r) => a + exp(r), 0);
  const net = gross + otherTotal - expTotal;
  const nm = (r: AcctBal) => (bn && r.name_bn ? r.name_bn : r.name);
  const led = (r: AcctBal) => `/reports/ledger?account=${r.id}&from=${from}&to=${to}`;

  const Row = ({ label, v, strong, indent, href }: { label: string; v: number; strong?: boolean; indent?: boolean; href?: string }) => (
    <tr className={strong ? "font-bold" : ""}>
      <td className={indent ? "pl-8" : ""}>{href ? <Link href={href} className="hover:text-brand hover:underline">{label}</Link> : label}</td>
      <td className="text-right tabular-nums">{fmtSigned(v)}</td>
    </tr>
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 print:max-w-none">
      <ReportHead title={bn ? "লাভ-ক্ষতির হিসাব" : "Profit & Loss"} sub={`${fmtDate(from, lang)} — ${fmtDate(to, lang)}`} action="/reports/profit-loss" lang={lang}>
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>
      <div className="card p-0">
        <table className="data-table">
          <tbody>
            <Row label={bn ? "বিক্রয়" : "Sales"} v={sales} href={k("sales") ? led(k("sales")!) : undefined} />
            <Row label={bn ? "বাদ: বিক্রয় ফেরত" : "Less: sales returns"} v={-returns} indent />
            {Math.abs(disc) > 0.004 && (
              <Row label={bn ? "বাদ: বিক্রয় ছাড়" : "Less: sales discount"} v={-disc} indent href={led(k("sales_discount")!)} />
            )}
            <Row label={bn ? "নিট বিক্রয়" : "Net sales"} v={netSales} strong />
            <Row label={bn ? "বাদ: বিক্রিত মালের ক্রয়মূল্য" : "Less: cost of goods sold"} v={-cogs} indent href={k("cogs") ? led(k("cogs")!) : undefined} />
            <tr className="bg-gray-50 text-base font-bold">
              <td>{bn ? "মোট লাভ (Gross profit)" : "Gross profit"}</td>
              <td className="text-right tabular-nums">{fmtSigned(gross)}</td>
            </tr>
            {otherInc.length > 0 && (
              <tr>
                <td colSpan={2} className="pt-4 font-semibold text-gray-600">{bn ? "অন্যান্য আয়" : "Other income"}</td>
              </tr>
            )}
            {otherInc.map((r) => (
              <Row key={r.id} label={nm(r)} v={inc(r)} indent href={led(r)} />
            ))}
            <tr>
              <td colSpan={2} className="pt-4 font-semibold text-gray-600">{bn ? "খরচ" : "Expenses"}</td>
            </tr>
            {expenses.map((r) => (
              <Row key={r.id} label={nm(r)} v={-exp(r)} indent href={led(r)} />
            ))}
            <Row label={bn ? "মোট খরচ" : "Total expenses"} v={-expTotal} strong />
            <tr className={`text-lg font-bold ${net >= 0 ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
              <td>{net >= 0 ? (bn ? "নিট লাভ" : "Net profit") : bn ? "নিট ক্ষতি" : "Net loss"}</td>
              <td className="text-right tabular-nums">{fmtSigned(net)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        {bn
          ? "স্টক সমন্বয়ের লাভ বন্ধনী ছাড়া খরচে কম দেখায়; ওপেনিং স্টক লাভ-ক্ষতিতে আসে না।"
          : "Stock adjustment gains reduce expenses; opening stock does not affect profit."}
      </p>
    </div>
  );
}
