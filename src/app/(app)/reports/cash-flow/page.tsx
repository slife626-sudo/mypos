import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { cashBook, type CfEntry } from "@/lib/cashbook";
import { refLink } from "@/lib/accounting";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { PrintButton } from "@/components/PrintButton";
import { range } from "../params";

export const metadata = { title: "Cash Flow Statement" };

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const fmt = (v: number) => (Math.round(v * 100) / 100 || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sgn = (v: number) => (Math.round(v * 100) < 0 ? `(${fmt(-v)})` : fmt(v));

/**
 * ক্যাশ ফ্লো স্টেটমেন্ট
 * ১) হিসাব অনুযায়ী: শুরুর ব্যালান্স · জমা · খরচ · শেষ ব্যালান্স
 * ২) টাকা এসেছে / গেছে — ধরন অনুযায়ী, চাপলে প্রতিটা লেনদেন
 * ৩) প্রচলিত ক-খ-গ সারাংশ ও দিন অনুযায়ী হিসাব
 */
export default async function CashFlow({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; acc?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to, today } = range(sp);
  const accId = Number(sp.acc) || 0;
  const cf = await cashBook(from, to, accId || undefined);
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const coName = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const accName = cf.allAccounts.find((a) => a.id === accId)?.name;
  const ledger = (id: number) => `/reports/ledger?type=account&id=${id}&from=${from}&to=${to}`;
  const link = (o: Record<string, string>) => {
    const p = new URLSearchParams({ from, to, ...(accId ? { acc: String(accId) } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/reports/cash-flow?${p}`;
  };
  const presets: [string, string, string][] = [
    [bn ? "আজ" : "Today", today, today],
    [bn ? "গতকাল" : "Yesterday", addDays(today, -1), addDays(today, -1)],
    [bn ? "৭ দিন" : "7 days", addDays(today, -6), today],
    [bn ? "এই মাস" : "This month", today.slice(0, 8) + "01", today],
    [bn ? "গত মাস" : "Last month", (() => {
      const d = new Date(today.slice(0, 8) + "01T00:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - 1);
      return d.toISOString().slice(0, 10);
    })(), addDays(today.slice(0, 8) + "01", -1)],
    [bn ? "এই বছর" : "This year", today.slice(0, 4) + "-01-01", today],
  ];
  const printedAt = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const SEC_LABEL = {
    operating: bn ? "ক. ব্যবসায়িক কার্যক্রম" : "A. Operating activities",
    investing: bn ? "খ. বিনিয়োগ কার্যক্রম" : "B. Investing activities",
    financing: bn ? "গ. অর্থায়ন কার্যক্রম" : "C. Financing activities",
    transfer: bn ? "ঘ. অন্য হিসাবের সাথে ট্রান্সফার" : "D. Transfers with other accounts",
  };
  const maxBar = Math.max(1, ...cf.inflows.map((g) => g.amount), ...cf.outflows.map((g) => g.amount));

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 print:max-w-none">
      {/* শিরোনাম + ফিল্টার */}
      <div className="no-print flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full bg-emerald-600" />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "ক্যাশ ফ্লো স্টেটমেন্ট" : "Cash Flow Statement"}</h1>
          <p className="text-xs text-gray-500">{bn ? "নগদ, মোবাইল ব্যাংকিং ও ব্যাংক হিসাবে টাকা আসা-যাওয়া" : "Money in and out of cash, mobile banking and bank accounts"}</p>
        </div>
        <div className="ml-auto">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
        </div>
      </div>
      <form method="get" action="/reports/cash-flow" className="no-print card space-y-2 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label">{bn ? "তারিখ থেকে" : "From"}</label>
            <input type="date" name="from" defaultValue={from} className="input" />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ পর্যন্ত" : "To"}</label>
            <input type="date" name="to" defaultValue={to} className="input" />
          </div>
          <div className="min-w-56">
            <label className="label">{bn ? "হিসাব" : "Account"}</label>
            <select name="acc" defaultValue={accId || ""} className="input">
              <option value="">{bn ? "সব নগদ / ব্যাংক হিসাব" : "All cash / bank accounts"}</option>
              {cf.allAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {presets.map(([l, f, t]) => (
            <Link
              key={l}
              href={link({ from: f, to: t })}
              className={`rounded-full border px-2.5 py-0.5 ${from === f && to === t ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
        </div>
      </form>

      <div className="rounded-[10px] border border-gray-200 bg-white p-4 print:border-0 print:p-0">
        {/* প্রিন্টের লেটারহেড */}
        <div className="mb-3 hidden items-end justify-between border-b-2 border-gray-900 pb-2 print:flex">
          <div>
            <div className="text-[18pt] font-bold">{coName}</div>
            {co?.address && <div className="text-[9pt] text-gray-600">{co.address}</div>}
          </div>
          <div className="text-right">
            <div className="text-[13pt] font-bold uppercase">{bn ? "ক্যাশ ফ্লো স্টেটমেন্ট" : "Cash Flow Statement"}</div>
            <div className="text-[9pt]">
              {fmtDate(from, lang)} – {fmtDate(to, lang)}
              {accName ? ` · ${accName}` : ""}
            </div>
          </div>
        </div>
        <p className="mb-3 text-sm text-gray-600 print:hidden">
          <b>{fmtDate(from, lang)}</b> – <b>{fmtDate(to, lang)}</b> · {accName ?? (bn ? "সব নগদ / ব্যাংক হিসাব" : "All cash / bank accounts")}
        </p>

        {/* কার্ড */}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5 print:grid-cols-5 print:gap-1.5">
          <Kpi k={bn ? "শুরুর ব্যালান্স" : "Opening"} v={sgn(cf.opening)} color="#64748b" />
          <Kpi k={bn ? "টাকা এসেছে" : "Cash in"} v={cf.totalIn > 0.004 ? `+ ${fmt(cf.totalIn)}` : fmt(0)} color="#16a34a" tone="text-emerald-700" />
          <Kpi k={bn ? "টাকা গেছে" : "Cash out"} v={cf.totalOut > 0.004 ? `− ${fmt(cf.totalOut)}` : fmt(0)} color="#dc2626" tone="text-red-600" />
          <Kpi k={bn ? "নিট প্রবাহ" : "Net flow"} v={sgn(cf.net)} color={cf.net >= 0 ? "#16a34a" : "#dc2626"} tone={cf.net >= 0 ? "text-emerald-700" : "text-red-600"} />
          <Kpi k={bn ? "শেষ ব্যালান্স" : "Closing"} v={sgn(cf.closing)} color="#2563eb" tone="text-blue-700" big />
        </div>

        {/* ১. হিসাব অনুযায়ী সারাংশ */}
        <h2 className="mt-5 mb-2 font-semibold">{bn ? "১. হিসাব অনুযায়ী সারাংশ" : "1. Summary by account"}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm print:min-w-0 print:text-[9pt]">
            <thead>
              <tr className="border-y border-gray-300 bg-gray-50 text-xs font-semibold text-gray-600 [&_th]:px-3 [&_th]:py-2">
                <th className="text-left">{bn ? "হিসাব" : "Account"}</th>
                <th className="text-right">{bn ? "শুরুর ব্যালান্স" : "Opening"}</th>
                <th className="text-right">{bn ? "জমা (DR)" : "In (DR)"}</th>
                <th className="text-right">{bn ? "খরচ (CR)" : "Out (CR)"}</th>
                <th className="text-right">{bn ? "শেষ ব্যালান্স" : "Closing"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-1.5">
              {cf.accounts.map((a) => (
                <tr key={a.id} className={Math.abs(a.inflow) + Math.abs(a.outflow) < 0.005 ? "text-gray-400" : ""}>
                  <td>
                    <Link href={ledger(a.id)} className="font-medium hover:text-brand hover:underline">
                      {a.name}
                    </Link>
                  </td>
                  <td className="text-right tabular-nums">{sgn(a.opening)}</td>
                  <td className="text-right text-emerald-700 tabular-nums">{a.inflow ? fmt(a.inflow) : "—"}</td>
                  <td className="text-right text-red-600 tabular-nums">{a.outflow ? fmt(a.outflow) : "—"}</td>
                  <td className={`text-right font-semibold tabular-nums ${a.closing < 0 ? "text-red-600" : ""}`}>{sgn(a.closing)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-300 font-bold [&_td]:px-3 [&_td]:py-2">
                <td>{bn ? "মোট" : "Total"}</td>
                <td className="text-right tabular-nums">{sgn(cf.opening)}</td>
                <td className="text-right tabular-nums">{fmt(cf.accounts.reduce((s, a) => s + a.inflow, 0))}</td>
                <td className="text-right tabular-nums">{fmt(cf.accounts.reduce((s, a) => s + a.outflow, 0))}</td>
                <td className="text-right tabular-nums">{sgn(cf.closing)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {!accId && <p className="mt-1 text-[11px] text-gray-500">{bn ? "জমা/খরচ কলামে এক হিসাব থেকে আরেক হিসাবে ট্রান্সফারও আছে; নিচের বিস্তারিত অংশে ট্রান্সফার ধরা হয়নি।" : "In/Out columns include inter-account transfers; the details below exclude them."}</p>}

        {/* ২. টাকা এসেছে / গেছে */}
        <h2 className="mt-6 mb-2 font-semibold">{bn ? "২. নগদ প্রবাহের বিস্তারিত" : "2. Cash flow details"}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm print:min-w-0 print:text-[9pt]">
            <tbody className="[&_td]:px-3 [&_td]:py-1.5">
              <tr className="bg-gray-50 font-semibold">
                <td>{bn ? "শুরুর ব্যালান্স" : "Opening balance"} ({fmtDate(from, lang)})</td>
                <td />
                <td className="w-40 text-right tabular-nums">{sgn(cf.opening)}</td>
              </tr>
              <FlowGroup title={bn ? "টাকা এসেছে (Cash inflows)" : "Cash inflows"} total={cf.totalIn} groups={cf.inflows} sign={1} lang={lang} max={maxBar} />
              <FlowGroup title={bn ? "টাকা গেছে (Cash outflows)" : "Cash outflows"} total={cf.totalOut} groups={cf.outflows} sign={-1} lang={lang} max={maxBar} />
              <tr className="border-t-2 border-gray-300 font-bold">
                <td>{bn ? "নিট নগদ প্রবাহ" : "Net cash flow"}</td>
                <td />
                <td className={`text-right tabular-nums ${cf.net < 0 ? "text-red-600" : "text-emerald-700"}`}>{sgn(cf.net)}</td>
              </tr>
              <tr className="bg-blue-50 text-base font-bold">
                <td>{bn ? "শেষ ব্যালান্স" : "Closing balance"} ({fmtDate(to, lang)})</td>
                <td />
                <td className="text-right tabular-nums">{sgn(cf.opening + cf.net)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {Math.abs(cf.gap) > 0.009 && (
          <p className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-800">
            {bn ? "সতর্কতা: হিসাবের শেষ ব্যালান্সের সাথে অমিল " : "Warning: differs from account closing by "}
            {fmt(cf.gap)}
          </p>
        )}
        {cf.truncated && <p className="mt-2 text-xs text-amber-700">{bn ? "অনেক লেনদেন — প্রথম ৮০০০টি দেখানো হচ্ছে, তারিখ ছোট করুন।" : "Showing first 8000 entries — narrow the dates."}</p>}

        {/* ৩. ক-খ-গ ও দিন অনুযায়ী */}
        <div className="mt-6 grid gap-4 lg:grid-cols-2 print:block">
          <div>
            <h2 className="mb-2 font-semibold">{bn ? "৩. কার্যক্রম অনুযায়ী (প্রচলিত বিবরণী)" : "3. By activity (standard)"}</h2>
            <table className="w-full text-sm print:text-[9pt]">
              <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-1.5">
                {(["operating", "investing", "financing", "transfer"] as const)
                  .filter((k) => k !== "transfer" || Math.abs(cf.sections.transfer) > 0.004)
                  .map((k) => (
                    <tr key={k}>
                      <td>{SEC_LABEL[k]}</td>
                      <td className={`text-right tabular-nums ${cf.sections[k] < 0 ? "text-red-600" : ""}`}>{sgn(cf.sections[k])}</td>
                    </tr>
                  ))}
                <tr className="border-t-2 border-gray-300 font-bold">
                  <td>{bn ? "নিট নগদ বৃদ্ধি / (হ্রাস)" : "Net increase / (decrease)"}</td>
                  <td className="text-right tabular-nums">{sgn(cf.net)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {cf.days.length > 0 && cf.days.length <= 93 && (
            <div className="print:mt-4">
              <h2 className="mb-2 font-semibold">{bn ? "৪. দিন অনুযায়ী" : "4. Day by day"}</h2>
              <div className="max-h-80 overflow-auto print:max-h-none">
                <table className="w-full text-sm print:text-[9pt]">
                  <thead className="sticky top-0 bg-gray-50 text-xs text-gray-600">
                    <tr className="[&_th]:px-2 [&_th]:py-1.5">
                      <th className="text-left">{bn ? "তারিখ" : "Date"}</th>
                      <th className="text-right">{bn ? "এসেছে" : "In"}</th>
                      <th className="text-right">{bn ? "গেছে" : "Out"}</th>
                      <th className="text-right">{bn ? "দিনশেষে" : "Balance"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 [&_td]:px-2 [&_td]:py-1">
                    {cf.days.map((d) => (
                      <tr key={d.date}>
                        <td className="whitespace-nowrap">{fmtDate(d.date, lang)}</td>
                        <td className="text-right text-emerald-700 tabular-nums">{d.inflow ? fmt(d.inflow) : "—"}</td>
                        <td className="text-right text-red-600 tabular-nums">{d.outflow ? fmt(d.outflow) : "—"}</td>
                        <td className="text-right font-medium tabular-nums">{sgn(d.closing)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 hidden justify-between border-t border-gray-300 pt-1 text-[8pt] text-gray-500 print:flex">
          <span>
            {bn ? "প্রিন্ট: " : "Printed: "}
            {printedAt}
          </span>
          <span>MY ERP</span>
        </div>
      </div>
      <p className="no-print text-xs text-gray-500">
        {bn
          ? "প্রতিটা ধরনের নামে চাপলে সেই ধরনের সব লেনদেন খুলবে; রেফারেন্সে চাপলে মূল ভাউচার/ইনভয়েস। হিসাবের নামে চাপলে লেজার।"
          : "Click a category to expand its entries; click a reference to open it; click an account for its ledger."}
      </p>
    </div>
  );
}

function FlowGroup({
  title,
  total,
  groups,
  sign,
  lang,
  max,
}: {
  title: string;
  total: number;
  groups: { cat: string; label: { en: string; bn: string }; amount: number; entries: CfEntry[] }[];
  sign: 1 | -1;
  lang: "bn" | "en";
  max: number;
}) {
  const bn = lang === "bn";
  const color = sign > 0 ? "#16a34a" : "#dc2626";
  return (
    <>
      <tr>
        <td colSpan={2} className="pt-4 text-base font-bold" style={{ color }}>
          {sign > 0 ? "▲" : "▼"} {title}
        </td>
        <td className="pt-4 text-right text-base font-bold tabular-nums" style={{ color }}>
          {sign < 0 && total > 0.004 ? "− " : ""}
          {fmt(total)}
        </td>
      </tr>
      {groups.length === 0 && (
        <tr>
          <td colSpan={3} className="pl-8 text-gray-400">
            {bn ? "কিছু নেই" : "None"}
          </td>
        </tr>
      )}
      {groups.map((g) => (
        <tr key={g.cat}>
          <td colSpan={3} className="p-0!">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-1.5 pl-6 hover:bg-gray-50">
                <span className="w-3 text-gray-400 transition group-open:rotate-90">▸</span>
                <span className="min-w-0 flex-1">
                  {g.cat.startsWith("exp:") && <span className="text-gray-500">{bn ? "খরচ: " : "Expense: "}</span>}
                  {g.cat.startsWith("inc:") && <span className="text-gray-500">{bn ? "আয়: " : "Income: "}</span>}
                  {tr(g.label, lang)}
                  <span className="ml-2 text-xs text-gray-400">({g.entries.length})</span>
                </span>
                <span className="hidden h-1.5 w-32 rounded bg-gray-100 sm:block print:hidden">
                  <span className="block h-1.5 rounded" style={{ width: `${(g.amount / max) * 100}%`, background: color }} />
                </span>
                <span className="w-36 text-right font-medium tabular-nums">{fmt(g.amount)}</span>
              </summary>
              <div className="mb-2 ml-10 overflow-x-auto rounded border border-gray-100">
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-gray-100 [&_td]:px-2 [&_td]:py-1">
                    {g.entries.map((e) => {
                      const r = refLink(e.refType, e.refId, { saleId: e.saleId, purchaseId: e.purchaseId, kind: e.kind });
                      return (
                        <tr key={e.id}>
                          <td className="whitespace-nowrap text-gray-500">{fmtDate(e.date, lang)}</td>
                          <td className="whitespace-nowrap">
                            <Link href={r.href} className="font-mono text-brand hover:underline">
                              {r.no}
                            </Link>
                          </td>
                          <td className="max-w-[260px] truncate" title={e.memo ?? ""}>
                            {e.party ?? e.memo ?? e.counter ?? "—"}
                          </td>
                          <td className="whitespace-nowrap text-gray-500">{e.accs}</td>
                          <td className="text-right font-medium whitespace-nowrap tabular-nums">{fmt(Math.abs(e.net))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </td>
        </tr>
      ))}
    </>
  );
}

function Kpi({ k, v, color, tone, big }: { k: string; v: string; color: string; tone?: string; big?: boolean }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 print:rounded print:px-2 print:py-1" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] text-gray-500 print:text-[7.5pt]">{k}</div>
      <div className={`leading-tight font-bold whitespace-nowrap tabular-nums ${big ? "text-xl" : "text-lg"} ${tone ?? ""} print:text-[10.5pt]`}>{v}</div>
    </div>
  );
}
