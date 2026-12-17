import { sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { accountTotals, type AcctBal } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt } from "../params";

export const metadata = { title: "Loans & advances" };

/** কার কাছ থেকে কত ঋণ নেওয়া আছে, কাকে কত ঋণ/অগ্রিম দেওয়া আছে */
export default async function Loans({ searchParams }: { searchParams: Promise<{ upto?: string }> }) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const upto = isDate(sp.upto) ? sp.upto : todayDhaka();
  const rows = await accountTotals({ to: upto, types: ["liability", "asset"] });
  // দেনা-পাওনা পাতায় "ঋণ নয়" বলে দেওয়া খাত (আসবাব ইত্যাদি) এখানে আসে না
  const not = new Set((await db.execute(sql`select id from accounts a where to_jsonb(a) ->> 'loan_type' = 'none'`)).rows.map((r) => Number((r as { id: number }).id)));
  const taken = rows.filter((r) => r.type === "liability" && (r.sys_key ?? "loan_taken") === "loan_taken" && !not.has(Number(r.id)));
  const given = rows.filter((r) => r.type === "asset" && (r.sys_key ?? "loan_given") === "loan_given" && !not.has(Number(r.id)) && !["cash", "bkash", "nagad", "bank"].includes(r.sys_key ?? ""));
  const nm = (r: AcctBal) => (bn && r.name_bn ? r.name_bn : r.name);
  const canV = user.perms.has("vouchers.create");

  const Table = ({ title, list, sign, add, back }: { title: string; list: AcctBal[]; sign: 1 | -1; add: string; back: string }) => {
    const total = list.reduce((a, r) => a + sign * (r.debit - r.credit), 0);
    return (
      <div className="card p-0">
        <div className="flex items-center border-b px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          {canV && (
            <div className="no-print ml-auto flex gap-2 text-sm">
              <Link href={`/vouchers/new?kind=${add}`} className="text-brand hover:underline">+ {add === "loan_take" ? (bn ? "ঋণ গ্রহণ" : "Take") : bn ? "ঋণ প্রদান" : "Give"}</Link>
              <Link href={`/vouchers/new?kind=${back}`} className="text-brand hover:underline">{back === "loan_repay" ? (bn ? "পরিশোধ" : "Repay") : bn ? "আদায়" : "Collect"}</Link>
            </div>
          )}
        </div>
        <table className="data-table">
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/reports/ledger?account=${r.id}&from=2000-01-01&to=${upto}`} className="hover:text-brand hover:underline">
                    <span className="font-mono text-xs text-gray-500">{r.code}</span> {nm(r)}
                  </Link>
                </td>
                <td className="text-right tabular-nums">{fmt(sign * (r.debit - r.credit))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td>{bn ? "মোট" : "Total"}</td>
              <td className="text-right tabular-nums">{fmt(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <ReportHead title={bn ? "ঋণ ও অগ্রিমের হিসাব" : "Loans & advances"} sub={(bn ? "তারিখ: " : "As of ") + fmtDate(upto, lang)} action="/reports/loans" lang={lang}>
        <Field label={bn ? "তারিখ" : "As of"}>
          <input type="date" name="upto" defaultValue={upto} className="input" />
        </Field>
      </ReportHead>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Table title={bn ? "গৃহীত ঋণ (আমাদের দেনা)" : "Loans taken (we owe)"} list={taken} sign={-1} add="loan_take" back="loan_repay" />
        <Table title={bn ? "প্রদত্ত ঋণ ও অগ্রিম (আমাদের পাওনা)" : "Loans & advances given (owed to us)"} list={given} sign={1} add="loan_give" back="loan_collect" />
      </div>
      <p className="text-xs text-gray-500">
        {bn
          ? "প্রতিটা ঋণদাতা বা কর্মচারীর আলাদা হিসাব রাখতে হিসাব → হিসাবের খাত থেকে নতুন খাত যোগ করুন (গৃহীত ঋণ = ধরন \"দায়\", প্রদত্ত ঋণ = ধরন \"সম্পদ\")।"
          : "Add a separate account per lender/borrower in the chart of accounts (liability for loans taken, asset for loans given)."}
      </p>
    </div>
  );
}
