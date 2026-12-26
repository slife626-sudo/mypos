import Link from "next/link";
import type { ReactNode } from "react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, closedWarehouses, fmtDate, todayDhaka } from "@/lib/docs";
import { MONTHS_BN, bnNum, loadSummary, sumPeriod } from "@/lib/summary";
import { PrintButton } from "@/components/PrintButton";
import { CoLogo } from "@/components/print/CoLogo";

export const metadata = { title: "Business summary" };

const tk = (v: number) => (Math.round(v) || 0).toLocaleString("en-IN");
const tks = (v: number) => (Math.round(v) < 0 ? `(${tk(-v)})` : tk(v));
const qty = (v: number) => (Math.round(v * 100) / 100).toLocaleString("en-IN");

/** আগের সময়ের তুলনায় কত % বাড়ল/কমল */
function Delta({ cur, prev, good = "up" }: { cur: number; prev: number; good?: "up" | "down" }) {
  if (Math.abs(prev) < 1) return cur > 0 ? <span className="text-xs text-gray-400">নতুন</span> : null;
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  if (Math.abs(p) < 0.5) return <span className="text-xs text-gray-400">≈ আগের মতো</span>;
  const up = p > 0;
  const ok = good === "up" ? up : !up;
  return (
    <span className={`text-xs font-semibold ${ok ? "text-emerald-600" : "text-red-600"}`}>
      {up ? "▲" : "▼"} {bnNum(Math.abs(p) >= 100 ? Math.round(p) : p.toFixed(1))}%
    </span>
  );
}

function Kpi({ label, v, prev, color, good, sub, href }: { label: string; v: number; prev?: number; color: string; good?: "up" | "down"; sub?: string; href?: string }) {
  const body = (
    <div className="h-full rounded-xl border border-gray-200 bg-white p-3 print:p-2" style={{ borderTop: `4px solid ${color}` }}>
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-xl font-bold tabular-nums print:text-base ${v < 0 ? "text-red-600" : ""}`}>৳ {tks(v)}</div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500">
        {prev !== undefined && <Delta cur={v} prev={prev} good={good} />}
        {prev !== undefined && <span>আগে ৳ {tks(prev)}</span>}
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block hover:opacity-90">
      {body}
    </Link>
  ) : (
    body
  );
}

function Sec({ no, title, more, children, cls = "" }: { no: string; title: string; more?: [string, string]; children: ReactNode; cls?: string }) {
  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-4 break-inside-avoid print:rounded-none print:border-0 print:border-t print:p-2 ${cls}`}>
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand text-xs font-bold text-white">{no}</span>
        <h2 className="font-semibold">{title}</h2>
        {more && (
          <Link href={more[1]} className="no-print ml-auto text-xs text-brand hover:underline">
            {more[0]} →
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const th = "border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-xs font-semibold text-gray-600";
const td = "border-b border-gray-100 px-2 py-1.5";

/** মাসিক / বার্ষিক সারসংক্ষেপ — এক পাতায় ব্যবসার সব হিসাব */
export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ p?: string; m?: string; y?: string; from?: string; to?: string; wh?: string }> }) {
  const user = await requirePerm("reports.view");
  const sp = await searchParams;
  const today = todayDhaka();
  const P = sumPeriod(sp, today);
  const [whs, closed] = await Promise.all([allowedWarehouses(user), closedWarehouses(user)]);
  const whId = Number(sp.wh) || 0;
  // বন্ধ হওয়া মেলা/শাখার আগের বিক্রিও "সব শাখা"-র হিসাবে ধরা হয়
  const one = [...whs, ...closed].find((w) => w.id === whId);
  const wh = one ? [one.id] : [...whs, ...closed].map((w) => w.id);
  const [S, [co]] = await Promise.all([
    wh.length ? loadSummary(P, wh, !one) : Promise.resolve(null),
    db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1),
  ]);
  const coName = co ? co.nameBn || co.name : "MY ERP";
  const range = P.kind === "custom" ? `${fmtDate(P.from, "bn")} — ${fmtDate(P.to, "bn")}` : P.label;
  const q = (o: Record<string, string>) => {
    const p = new URLSearchParams({ p: P.kind, ...(P.kind === "month" ? { m: P.month } : P.kind === "year" ? { y: P.year } : { from: P.from, to: P.to }), ...(whId ? { wh: String(whId) } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/reports/summary?${p}`;
  };
  const shiftMonth = (k: number) => {
    const d = new Date(Date.UTC(Number(P.month.slice(0, 4)), Number(P.month.slice(5, 7)) - 1 + k, 1));
    return d.toISOString().slice(0, 7);
  };
  const dr = `from=${P.from}&to=${P.to}`;
  const years = Array.from({ length: 6 }, (_, i) => String(Number(today.slice(0, 4)) - i));
  const seg = (on: boolean) => `rounded-lg border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand font-semibold text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`;

  // ক্রমিক নম্বর: যে অংশগুলো আসলে দেখাচ্ছে শুধু সেগুলোই গোনা (শাখা একটা হলে বা মাসিক রিপোর্টে কিছু অংশ থাকে না)
  let secNo = 0;
  const no = () => bnNum(++secNo);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 print:max-w-none print:space-y-2">
      {/* শিরোনাম */}
      <div className="no-print flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full bg-brand" />
        <div>
          <h1 className="text-xl leading-tight font-bold">ব্যবসার সারসংক্ষেপ</h1>
          <p className="text-xs text-gray-500">বিক্রয়, ক্রয়, লাভ, নগদ, দেনা-পাওনা, স্টক, শাখার লেনদেন — এক পাতায়</p>
        </div>
        <div className="ml-auto">
          <PrintButton label="প্রিন্ট / PDF" />
        </div>
      </div>

      {/* ফিল্টার */}
      <form method="get" action="/reports/summary" className="no-print card space-y-2 p-3">
        <input type="hidden" name="p" value={P.kind} />
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex gap-1">
            <Link href={q({ p: "month", m: P.month, y: "", from: "", to: "" })} className={seg(P.kind === "month")}>
              মাসিক
            </Link>
            <Link href={q({ p: "year", y: P.year, m: "", from: "", to: "" })} className={seg(P.kind === "year")}>
              বার্ষিক
            </Link>
            <Link href={q({ p: "custom", from: P.from, to: P.to, m: "", y: "" })} className={seg(P.kind === "custom")}>
              তারিখ দিয়ে
            </Link>
          </div>
          {P.kind === "month" && (
            <div className="flex items-end gap-1">
              <Link href={q({ m: shiftMonth(-1) })} className="btn-outline px-2 py-1.5 text-sm" title="আগের মাস">
                ‹
              </Link>
              <input type="month" name="m" defaultValue={P.month} max={today.slice(0, 7)} className="input" />
              <Link href={q({ m: shiftMonth(1) })} className={`btn-outline px-2 py-1.5 text-sm ${shiftMonth(1) > today.slice(0, 7) ? "pointer-events-none opacity-30" : ""}`} title="পরের মাস">
                ›
              </Link>
            </div>
          )}
          {P.kind === "year" && (
            <select name="y" defaultValue={P.year} className="input">
              {years.map((y) => (
                <option key={y} value={y}>
                  {bnNum(y)}
                </option>
              ))}
            </select>
          )}
          {P.kind === "custom" && (
            <>
              <input type="date" name="from" defaultValue={P.from} className="input" />
              <input type="date" name="to" defaultValue={P.to} className="input" />
            </>
          )}
          {(whs.length > 1 || (one && !whs.includes(one))) && (
            <select name="wh" defaultValue={whId || ""} className="input min-w-44">
              <option value="">সব শাখা</option>
              {(one && !whs.includes(one) ? [...whs, one] : whs).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          <button className="btn-primary">দেখুন</button>
        </div>
      </form>

      {!S ? (
        <div className="card text-sm text-gray-500">আপনার কোনো শাখার অনুমতি নেই।</div>
      ) : (
        <>
          {/* লেটারহেড / সময় */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 print:rounded-none print:border-0 print:border-b-2 print:border-gray-900 print:px-0">
            <div className="hidden print:block">
              <CoLogo src={co?.logoUrl} h={48} center={false} />
            </div>
            <div>
              <div className="hidden text-[16pt] font-bold print:block">{coName}</div>
              <div className="text-lg font-bold print:text-[12pt]">ব্যবসার সারসংক্ষেপ — {range}</div>
              <div className="text-xs text-gray-500">
                {fmtDate(P.from, "bn")} থেকে {fmtDate(P.to, "bn")} · {one ? `শাখা: ${one.name}` : whs.length + closed.length > 1 ? `সব শাখা${closed.length ? " (বন্ধ মেলাসহ)" : ""}` : whs[0]?.name} · তুলনা: {P.pLabel || `${fmtDate(P.pFrom, "bn")} — ${fmtDate(P.pTo, "bn")}`}
              </div>
            </div>
            {P.to === today && <span className="ml-auto rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-800">চলমান — আজ পর্যন্ত</span>}
          </div>

          {/* ১. মূল সংখ্যা */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
            <Kpi label="নিট বিক্রয়" v={S.cur.netSales} prev={S.prev.netSales} color="#16a34a" href={`/reports/sales?${dr}`} />
            <Kpi label="নিট ক্রয়" v={S.cur.netPurchase} prev={S.prev.netPurchase} color="#2563eb" good="down" href={`/reports/purchases?${dr}`} />
            <Kpi label="মোট লাভ (বিক্রয় − ক্রয়মূল্য)" v={S.cur.gross} prev={S.prev.gross} color="#0d9488" sub={S.cur.netSales ? `মার্জিন ${bnNum(((S.cur.gross / S.cur.netSales) * 100).toFixed(1))}%` : undefined} />
            <Kpi label="খরচ" v={S.pl.expense} prev={S.plPrev.expense} color="#ea580c" good="down" sub={one ? "পুরো ব্যবসার" : undefined} />
            <Kpi label="নিট লাভ" v={S.pl.net} prev={S.plPrev.net} color={S.pl.net >= 0 ? "#15803d" : "#dc2626"} href={`/reports/profit-loss?${dr}`} sub={one ? "পুরো ব্যবসার" : undefined} />
            <Kpi label="নগদ/ব্যাংকে এখন" v={S.cash.closing} color="#7c3aed" sub={`শুরুতে ৳ ${tks(S.cash.opening)}`} href={`/reports/cash-flow?${dr}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-2">
            {/* ২. লেনদেনের সারাংশ */}
            <Sec no={no()} title="লেনদেনের সারাংশ">
              <table className="w-full text-sm print:text-[8.5pt]">
                <thead>
                  <tr>
                    <th className={`${th} text-left`}>ধরন</th>
                    <th className={`${th} text-right`}>সংখ্যা</th>
                    <th className={`${th} text-right`}>টাকা</th>
                    <th className={`${th} text-right`}>আগের তুলনায়</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["বিক্রয়", S.cur.salesN, S.cur.sales, S.prev.sales, "up", `/reports/sales?${dr}`],
                      ["বিক্রয় ফেরত", S.cur.sRetN, S.cur.sRet, S.prev.sRet, "down", "/sales/returns"],
                      ["ক্রয়", S.cur.purchaseN, S.cur.purchase, S.prev.purchase, "down", `/reports/purchases?${dr}`],
                      ["ক্রয় ফেরত", S.cur.pRetN, S.cur.pRet, S.prev.pRet, "up", "/purchases"],
                    ] as [string, number, number, number, "up" | "down", string][]
                  ).map(([l, c, v, pv, g, h]) => (
                    <tr key={l}>
                      <td className={td}>
                        <Link href={h} className="hover:text-brand hover:underline">
                          {l}
                        </Link>
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{bnNum(c)}</td>
                      <td className={`${td} text-right font-medium tabular-nums`}>{tk(v)}</td>
                      <td className={`${td} text-right`}>
                        <Delta cur={v} prev={pv} good={g} />
                      </td>
                    </tr>
                  ))}
                  {S.vouchers.map((x) => (
                    <tr key={x.kind}>
                      <td className={td}>
                        <Link href={`/vouchers?kind=${x.kind}&${dr}`} className="hover:text-brand hover:underline">
                          {x.label}
                        </Link>
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{bnNum(x.count)}</td>
                      <td className={`${td} text-right font-medium tabular-nums`}>{tk(x.amount)}</td>
                      <td className={td} />
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-gray-50 p-2">
                  বিক্রয়ে নগদ পাওয়া
                  <div className="text-sm font-bold">৳ {tk(S.cur.salesPaid)}</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2">
                  বিক্রয়ে বাকি পড়েছে
                  <div className="text-sm font-bold text-amber-700">৳ {tk(S.cur.salesDue)}</div>
                </div>
                <div className="rounded-lg bg-gray-50 p-2">
                  বিক্রয়ে মোট ছাড়
                  <div className="text-sm font-bold">৳ {tk(S.cur.salesDisc)}</div>
                </div>
              </div>
            </Sec>

            {/* ৩. ক্যাশ ফ্লো */}
            <Sec no={no()} title="ক্যাশ ফ্লো (নগদ · মোবাইল ব্যাংকিং · ব্যাংক)" more={["বিস্তারিত", `/reports/cash-flow?${dr}`]}>
              <div className="mb-2 grid grid-cols-4 gap-1 text-center text-xs">
                <div className="rounded-lg bg-gray-50 p-2">
                  শুরুতে<div className="text-sm font-bold tabular-nums">{tks(S.cash.opening)}</div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2">
                  এসেছে<div className="text-sm font-bold text-emerald-700 tabular-nums">+{tk(S.cash.totalIn)}</div>
                </div>
                <div className="rounded-lg bg-red-50 p-2">
                  গেছে<div className="text-sm font-bold text-red-600 tabular-nums">−{tk(S.cash.totalOut)}</div>
                </div>
                <div className="rounded-lg bg-blue-50 p-2">
                  শেষে<div className="text-sm font-bold text-blue-700 tabular-nums">{tks(S.cash.closing)}</div>
                </div>
              </div>
              <table className="w-full text-sm print:text-[8.5pt]">
                <thead>
                  <tr>
                    <th className={`${th} text-left`}>হিসাব</th>
                    <th className={`${th} text-right`}>শুরুতে</th>
                    <th className={`${th} text-right`}>এসেছে</th>
                    <th className={`${th} text-right`}>গেছে</th>
                    <th className={`${th} text-right`}>শেষে</th>
                  </tr>
                </thead>
                <tbody>
                  {S.cash.accounts.map((a) => (
                    <tr key={a.id}>
                      <td className={td}>{a.name}</td>
                      <td className={`${td} text-right tabular-nums`}>{tks(a.opening)}</td>
                      <td className={`${td} text-right text-emerald-700 tabular-nums`}>{a.inflow ? tk(a.inflow) : "—"}</td>
                      <td className={`${td} text-right text-red-600 tabular-nums`}>{a.outflow ? tk(a.outflow) : "—"}</td>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{tks(a.closing)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
                {(
                  [
                    ["টাকা এসেছে", S.cash.inflows, "text-emerald-700"],
                    ["টাকা গেছে", S.cash.outflows, "text-red-600"],
                  ] as const
                ).map(([t, l, c]) => (
                  <div key={t}>
                    <div className="mb-1 font-semibold text-gray-600">{t}</div>
                    {l.slice(0, 6).map((g) => (
                      <div key={g.label} className="flex justify-between gap-2 border-b border-dashed border-gray-100 py-0.5">
                        <span className="truncate">{g.label}</span>
                        <b className={`tabular-nums ${c}`}>{tk(g.amount)}</b>
                      </div>
                    ))}
                    {!l.length && <div className="text-gray-400">—</div>}
                  </div>
                ))}
              </div>
            </Sec>

            {/* ৪. দেনা-পাওনা */}
            <Sec no={no()} title="দেনা-পাওনা" more={["বাকির তালিকা", `/reports/dues?${dr}`]}>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["কাস্টমারের কাছে পাওনা", S.dues.recOpen, S.dues.recClose, S.dues.recCount, S.dues.recTop, "customer", "up"],
                    ["সাপ্লায়ারকে দেনা", S.dues.payOpen, S.dues.payClose, S.dues.payCount, S.dues.payTop, "supplier", "down"],
                  ] as const
                ).map(([t, o, c, cnt, top, kind]) => (
                  <div key={t} className="rounded-lg border border-gray-100 p-2">
                    <div className="text-xs text-gray-500">{t}</div>
                    <div className={`text-lg font-bold tabular-nums ${kind === "customer" ? "text-amber-700" : "text-red-600"}`}>৳ {tk(c)}</div>
                    <div className="text-[11px] text-gray-500">
                      শুরুতে ৳ {tk(o)} · {c > o ? "▲ বেড়েছে" : c < o ? "▼ কমেছে" : "একই"} ৳ {tk(Math.abs(c - o))} · {bnNum(cnt)} জন
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-xs">
                      {top.map((x) => (
                        <div key={x.id} className="flex justify-between gap-2">
                          <Link href={`/reports/ledger?type=${kind}&id=${x.id}&${dr}`} className="truncate hover:text-brand hover:underline">
                            {x.name}
                          </Link>
                          <b className="tabular-nums">{tk(x.v)}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Sec>

            {/* ৫. লাভ-ক্ষতি ও খরচ */}
            <Sec no={no()} title="লাভ-ক্ষতি ও খরচ" more={["লাভ-ক্ষতি", `/reports/profit-loss?${dr}`]}>
              <table className="w-full text-sm print:text-[8.5pt]">
                <tbody>
                  <tr>
                    <td className={td}>মোট লাভ (বিক্রয় − বিক্রিত বইয়ের ক্রয়মূল্য)</td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{tks(S.pl.gross)}</td>
                  </tr>
                  {Math.abs(S.pl.other) > 0.5 && (
                    <tr>
                      <td className={td}>+ অন্যান্য আয়</td>
                      <td className={`${td} text-right tabular-nums`}>{tks(S.pl.other)}</td>
                    </tr>
                  )}
                  {S.pl.expenses.slice(0, 8).map((e) => (
                    <tr key={e.name}>
                      <td className={`${td} pl-5 text-gray-600`}>− {e.name}</td>
                      <td className={`${td} text-right text-gray-600 tabular-nums`}>{tk(e.v)}</td>
                    </tr>
                  ))}
                  {S.pl.expenses.length > 8 && (
                    <tr>
                      <td className={`${td} pl-5 text-gray-500`}>− অন্যান্য {bnNum(S.pl.expenses.length - 8)}টা খাত</td>
                      <td className={`${td} text-right text-gray-500 tabular-nums`}>{tk(S.pl.expenses.slice(8).reduce((a, e) => a + e.v, 0))}</td>
                    </tr>
                  )}
                  <tr className="font-bold">
                    <td className="px-2 py-2">নিট লাভ</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${S.pl.net < 0 ? "text-red-600" : "text-emerald-700"}`}>{tks(S.pl.net)}</td>
                  </tr>
                </tbody>
              </table>
              {one && <p className="mt-1 text-[11px] text-gray-500">খরচ ও নিট লাভ পুরো ব্যবসার — হিসাবের খাতায় শাখা আলাদা থাকে না।</p>}
            </Sec>
          </div>

          {/* ৬. স্টক */}
          <Sec no={no()} title="স্টক (ক্রয়মূল্যে)" more={["স্টক", "/inventory"]}>
            <div className="grid gap-4 lg:grid-cols-3 print:grid-cols-3 print:gap-2">
              <div>
                <table className="w-full text-sm print:text-[8.5pt]">
                  <thead>
                    <tr>
                      <th className={`${th} text-left`} />
                      <th className={`${th} text-right`}>পরিমাণ</th>
                      <th className={`${th} text-right`}>মূল্য</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-semibold">
                      <td className={td}>শুরুর স্টক</td>
                      <td className={`${td} text-right tabular-nums`}>{qty(S.stock.openQ)}</td>
                      <td className={`${td} text-right tabular-nums`}>{tk(S.stock.openV)}</td>
                    </tr>
                    {S.stock.rows.map((r) => (
                      <tr key={r.label}>
                        <td className={`${td} pl-4`}>{r.label}</td>
                        <td className={`${td} text-right tabular-nums ${r.qty < 0 ? "text-red-600" : "text-emerald-700"}`}>
                          {r.qty > 0 ? "+" : ""}
                          {qty(r.qty)}
                        </td>
                        <td className={`${td} text-right tabular-nums`}>{tks(r.value)}</td>
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td className="px-2 py-2">শেষের স্টক</td>
                      <td className="px-2 py-2 text-right tabular-nums">{qty(S.stock.closeQ)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{tk(S.stock.closeV)}</td>
                    </tr>
                  </tbody>
                </table>
                {Math.abs(S.wip) >= 1 && (
                  <Link href="/production/stock" className="mt-2 flex justify-between rounded-lg bg-orange-50 px-2 py-1.5 text-xs text-orange-900 hover:underline">
                    <span>এর বাইরে প্রোডাকশনে আটকে আছে (অসম্পূর্ণ বই)</span>
                    <b className="tabular-nums">৳ {tk(S.wip)}</b>
                  </Link>
                )}
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-gray-600">সবচেয়ে বেশি বিক্রি</div>
                <ol className="space-y-0.5 text-xs">
                  {S.top.map((x, i) => (
                    <li key={x.id} className="flex items-center gap-2 border-b border-dashed border-gray-100 py-0.5">
                      <span className="w-4 text-gray-400">{bnNum(i + 1)}</span>
                      <Link href={`/items/${x.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline">
                        {x.name}
                      </Link>
                      <span className="text-gray-500 tabular-nums">{qty(x.qty)}টি</span>
                      <b className="w-16 text-right tabular-nums">{tk(x.amount)}</b>
                    </li>
                  ))}
                  {!S.top.length && <li className="text-gray-400">এই সময়ে বিক্রি নেই</li>}
                </ol>
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-gray-600">
                  আটকে থাকা স্টক <span className="font-normal text-gray-400">(৯০ দিনে একটাও বিক্রি হয়নি)</span>
                </div>
                <div className="mb-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">
                  {bnNum(S.dead.count)}টা বই · ৳ {tk(S.dead.value)} টাকার স্টক
                </div>
                <ol className="space-y-0.5 text-xs">
                  {S.dead.list.map((x) => (
                    <li key={x.id} className="flex items-center gap-2 border-b border-dashed border-gray-100 py-0.5">
                      <Link href={`/items/${x.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline">
                        {x.name}
                      </Link>
                      <span className="text-gray-500 tabular-nums">{qty(x.qty)}টি</span>
                      <b className="w-16 text-right tabular-nums">{tk(x.value)}</b>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Sec>

          {/* ৭. শাখা */}
          {(S.branches.length > 1 || S.transfers.length > 0) && (
            <Sec no={no()} title="শাখা ও আন্তঃশাখা লেনদেন" more={["ট্রান্সফার", "/transfers"]}>
              <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-2">
                {S.branches.length > 1 && (
                  <table className="w-full text-sm print:text-[8.5pt]">
                    <thead>
                      <tr>
                        <th className={`${th} text-left`}>শাখা</th>
                        <th className={`${th} text-right`}>নিট বিক্রয়</th>
                        <th className={`${th} text-right`}>মোট লাভ</th>
                        <th className={`${th} text-right`}>ক্রয়</th>
                        <th className={`${th} text-right`}>স্টক</th>
                      </tr>
                    </thead>
                    <tbody>
                      {S.branches.map((b) => (
                        <tr key={b.id}>
                          <td className={td}>
                            <Link href={q({ wh: String(b.id) })} className="hover:text-brand hover:underline">
                              {b.name}
                            </Link>
                          </td>
                          <td className={`${td} text-right font-medium tabular-nums`}>{tk(b.netSales)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(b.gross)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(b.purchase)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(b.stock)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div>
                  <div className="mb-1 text-xs font-semibold text-gray-600">এক শাখা থেকে আরেক শাখায় বই (ক্রয়মূল্যে)</div>
                  {!S.transfers.length && <p className="text-xs text-gray-400">এই সময়ে কোনো ট্রান্সফার নেই</p>}
                  {S.transfers.map((x) => (
                    <div key={x.from + x.to} className="flex flex-wrap items-center gap-2 border-b border-dashed border-gray-100 py-1 text-sm">
                      <span>
                        {x.from} <span className="text-gray-400">→</span> {x.to}
                      </span>
                      <span className="text-xs text-gray-500">{bnNum(x.count)}টা</span>
                      <b className="ml-auto tabular-nums">৳ {tk(x.value)}</b>
                      {x.pendingCount > 0 && (
                        <span className="w-full text-[11px] text-amber-700">
                          ⏳ {bnNum(x.pendingCount)}টা এখনো পথে — ৳ {tk(x.pendingValue)}
                        </span>
                      )}
                      {x.shortValue > 0.5 && <span className="w-full text-[11px] text-red-600">গ্রহণে কম পাওয়া গেছে — ৳ {tk(x.shortValue)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            </Sec>
          )}

          {/* ৮. মাস অনুযায়ী (বার্ষিক) */}
          {S.months.length > 0 && (
            <Sec no={no()} title={`মাস অনুযায়ী — ${bnNum(P.year)}`}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm print:text-[8.5pt]">
                  <thead>
                    <tr>
                      <th className={`${th} text-left`}>মাস</th>
                      <th className={`${th} text-right`}>নিট বিক্রয়</th>
                      <th className={`${th} text-right`}>ক্রয়</th>
                      <th className={`${th} text-right`}>মোট লাভ</th>
                      <th className={`${th} text-right`}>খরচ</th>
                      <th className={`${th} text-right`}>লাভ − খরচ</th>
                      <th className={`${th} w-1/4`} />
                    </tr>
                  </thead>
                  <tbody>
                    {S.months.map((m) => {
                      const max = Math.max(1, ...S.months.map((x) => x.sales));
                      const r = m.gross - m.expense;
                      return (
                        <tr key={m.ym}>
                          <td className={td}>
                            <Link href={`/reports/summary?p=month&m=${m.ym}${whId ? `&wh=${whId}` : ""}`} className="hover:text-brand hover:underline">
                              {m.label}
                            </Link>
                          </td>
                          <td className={`${td} text-right font-medium tabular-nums`}>{tk(m.sales)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(m.purchase)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(m.gross)}</td>
                          <td className={`${td} text-right tabular-nums`}>{tk(m.expense)}</td>
                          <td className={`${td} text-right font-semibold tabular-nums ${r < 0 ? "text-red-600" : "text-emerald-700"}`}>{tks(r)}</td>
                          <td className={td}>
                            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.max(2, (m.sales / max) * 100)}%` }} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="font-bold">
                      <td className="px-2 py-2">মোট</td>
                      {(["sales", "purchase", "gross", "expense"] as const).map((k) => (
                        <td key={k} className="px-2 py-2 text-right tabular-nums">
                          {tk(S.months.reduce((a, m) => a + m[k], 0))}
                        </td>
                      ))}
                      <td className="px-2 py-2 text-right tabular-nums">{tks(S.months.reduce((a, m) => a + m.gross - m.expense, 0))}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Sec>
          )}

          {/* ৯. ওয়েবসাইট */}
          {(S.cur.webN > 0 || S.pendingWeb.count > 0) && (
            <Sec no={no()} title="ওয়েবসাইটের অর্ডার" more={["অর্ডার বক্স", "/sales/drafts?src=ecommerce"]}>
              <div className="flex flex-wrap gap-6 text-sm">
                <div>
                  এই সময়ে বিক্রয় হয়েছে: <b>{bnNum(S.cur.webN)}টা</b> · ৳ <b>{tk(S.cur.web)}</b>
                  {S.prev.webN > 0 && <span className="ml-2 text-xs text-gray-500">(আগে {bnNum(S.prev.webN)}টা)</span>}
                </div>
                {S.pendingWeb.count > 0 && (
                  <div className="text-amber-700">
                    ⏳ এখনো নিশ্চিত করা বাকি: <b>{bnNum(S.pendingWeb.count)}টা</b> · ৳ {tk(S.pendingWeb.value)}
                  </div>
                )}
              </div>
            </Sec>
          )}

          <p className="text-[11px] text-gray-500 print:text-[7pt]">
            টাকার অঙ্ক পূর্ণ টাকায় (পয়সা বাদ)। মোট লাভ = বিক্রয়ের দাম − বিক্রিত বইয়ের ক্রয়মূল্য; স্টকের মূল্য ক্রয়মূল্যে — কোনো বইয়ের ক্রয়মূল্য ভুল থাকলে এখানেও ভুল আসবে। নগদ, দেনা-পাওনা, খরচ ও নিট লাভ পুরো ব্যবসার। প্রিন্টের সময়:{" "}
            {new Intl.DateTimeFormat("bn-BD", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date())}
            {P.kind === "month" && ` · ${MONTHS_BN[Number(P.month.slice(5, 7)) - 1]}`}
          </p>
        </>
      )}
    </div>
  );
}
