import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { cashFlow } from "@/lib/cashflow";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";

export const metadata = { title: "Cash Flow Statement" };

/** ক্যাশ ফ্লো স্টেটমেন্ট — শুরুর নগদ + ব্যবসায়িক ± বিনিয়োগ ± অর্থায়ন = শেষের নগদ */
export default async function CashFlow({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to } = range(sp);
  const cf = await cashFlow(from, to);
  const amt = (v: number) => <span className={v < 0 ? "text-red-700" : ""}>{fmtSigned(v)}</span>;
  const ledger = (id: number) => `/reports/ledger?type=account&id=${id}&from=${from}&to=${to}`;

  return (
    <div className="space-y-4">
      <ReportHead
        title={bn ? "ক্যাশ ফ্লো স্টেটমেন্ট (নগদ প্রবাহ বিবরণী)" : "Cash Flow Statement"}
        sub={`${fmtDate(from, lang)} — ${fmtDate(to, lang)} · ${bn ? "সব নগদ, মোবাইল ব্যাংকিং ও ব্যাংক হিসাব" : "All cash, mobile banking & bank accounts"}`}
        action="/reports/cash-flow"
        lang={lang}
      >
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>

      <div className="card max-w-4xl overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "বিবরণ" : "Particulars"}</th>
              <th className="text-right">{bn ? "লেনদেন" : "Entries"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-blue-50 font-semibold">
              <td>{bn ? "শুরুর নগদ ও ব্যাংক ব্যালান্স" : "Opening cash & bank balance"} ({fmtDate(from, lang)})</td>
              <td />
              <td className="text-right tabular-nums">{amt(cf.opening)}</td>
            </tr>
            {cf.sections.map((s) => (
              <SectionRows key={s.key} s={s} lang={lang} amt={amt} />
            ))}
            <tr className="font-semibold">
              <td>{bn ? "নিট নগদ বৃদ্ধি / (হ্রাস)  [ক + খ + গ]" : "Net increase / (decrease) in cash  [A + B + C]"}</td>
              <td />
              <td className="text-right tabular-nums">{amt(cf.netChange)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-blue-50 font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={2}>{bn ? "শেষের নগদ ও ব্যাংক ব্যালান্স" : "Closing cash & bank balance"} ({fmtDate(to, lang)})</td>
              <td className="text-right tabular-nums">{amt(cf.opening + cf.netChange)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {Math.abs(cf.gap) > 0.009 && (
        <p className="max-w-4xl rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
          {bn ? "সতর্কতা: হিসাবের শেষ ব্যালান্সের সাথে " : "Warning: differs from ledger closing by "}
          {fmt(cf.gap)}
          {bn ? " টাকা অমিল" : ""}
        </p>
      )}

      <div className="card max-w-4xl overflow-x-auto p-0">
        <h2 className="px-4 pt-3 font-semibold">{bn ? "শেষের ব্যালান্স — হিসাব অনুযায়ী" : "Closing balance by account"}</h2>
        <table className="data-table">
          <tbody>
            {cf.accounts.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link href={ledger(a.id)} className="text-brand hover:underline">
                    {a.code} — {bn && a.name_bn ? a.name_bn : a.name}
                  </Link>
                </td>
                <td className="text-right tabular-nums">{amt(a.bal)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td>{bn ? "মোট" : "Total"}</td>
              <td className="text-right tabular-nums">{amt(cf.closing)}</td>
            </tr>
          </tbody>
        </table>
        <p className="px-4 pb-3 text-xs text-gray-500">
          {bn ? "প্রতিটা লেনদেন দেখতে হিসাবের নামে চাপুন (লেজার খুলবে)। এক হিসাব থেকে আরেক হিসাবে ট্রান্সফার নগদ প্রবাহে ধরা হয় না।" : "Click an account to see every entry. Transfers between cash/bank accounts are not counted as flows."}
        </p>
      </div>
    </div>
  );
}

function SectionRows({
  s,
  lang,
  amt,
}: {
  s: { label: { en: string; bn: string }; lines: { key: string; label: { en: string; bn: string }; amount: number; count: number }[]; total: number };
  lang: "bn" | "en";
  amt: (v: number) => React.ReactNode;
}) {
  const bn = lang === "bn";
  const isHead = (k: string) => k.startsWith("exp:") || k.startsWith("inc:");
  return (
    <>
      <tr>
        <td colSpan={3} className="bg-gray-50 pt-3 font-semibold text-gray-800">{tr(s.label, lang)}</td>
      </tr>
      {s.lines.length === 0 && (
        <tr>
          <td colSpan={3} className="pl-8 text-sm text-gray-400">{bn ? "কোনো লেনদেন নেই" : "None"}</td>
        </tr>
      )}
      {s.lines.map((l) => (
        <tr key={l.key}>
          <td className="pl-8">
            {isHead(l.key) && <span className="text-gray-500">{l.key.startsWith("exp:") ? (bn ? "খরচ: " : "Expense: ") : bn ? "আয়: " : "Income: "}</span>}
            {tr(l.label, lang)}
          </td>
          <td className="text-right text-gray-500 tabular-nums">{l.count}</td>
          <td className="text-right tabular-nums">{amt(l.amount)}</td>
        </tr>
      ))}
      <tr className="font-semibold">
        <td className="pl-4">{bn ? "নিট" : "Net"} — {tr(s.label, lang).replace(/^.\.\s*/, "")}</td>
        <td />
        <td className="border-t text-right tabular-nums">{amt(s.total)}</td>
      </tr>
    </>
  );
}
