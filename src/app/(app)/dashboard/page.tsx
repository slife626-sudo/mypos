import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { backupState } from "@/lib/backup/state";
import { allowedWarehouses, closedWarehouses, docNo } from "@/lib/docs";
import { bnNum, HOURS, loadDashboard, RANGES, type Range } from "@/lib/dashboard";
import { getT } from "@/lib/i18n";
import { DashControls } from "@/components/dash/DashControls";
import { HBars } from "@/components/dash/HBars";
import { HeatChart, HeatLegend } from "@/components/dash/HeatChart";
import { Spark } from "@/components/dash/Spark";
import { TargetForm } from "@/components/dash/TargetForm";
import { TrendChart } from "@/components/dash/TrendChart";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const tk = (n: number) => "৳ " + bnNum(Math.round(n).toLocaleString("en-IN"));
const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null);

/* ── ছোট অংশগুলো ── */
function Ico({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[1em] w-[1em] flex-none fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
      <path d={d} />
    </svg>
  );
}
const I = {
  cash: "M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 9v.01M18 15v.01",
  rcpt: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4",
  avg: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  profit: "M3 17l6-6 4 4 8-8M15 7h6v6",
  ret: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  credit: "M12 8v4l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  user: "M20 21a8 8 0 0 0-16 0M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
};

/** রঙের জোড়া: [গাঢ়, হালকা] — প্রতিটা কার্ডের নিজের রং, তাই এক নজরে আলাদা করা যায় */
const TONE = {
  green: ["#059669", "#ecfdf5"],
  blue: ["#2563eb", "#eff6ff"],
  indigo: ["#4f46e5", "#eef2ff"],
  violet: ["#7c3aed", "#f5f3ff"],
  amber: ["#d97706", "#fffbeb"],
  rose: ["#e11d48", "#fff1f2"],
  teal: ["#0d9488", "#f0fdfa"],
  sky: ["#0284c7", "#f0f9ff"],
} as const;
type Tone = keyof typeof TONE;

function Panel({ title, hint, right, children, className = "", tone = "blue" }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; className?: string; tone?: Tone }) {
  const [c] = TONE[tone];
  return (
    <div className={`flex flex-col rounded-[.6rem] border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(0,0,0,.03)] ${className}`} style={{ borderTop: `3px solid ${c}` }}>
      <div className="flex items-center gap-2 px-4 pt-3 pb-1">
        <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: c }} />
        <h2 className="m-0 text-[.95rem] font-semibold">{title}</h2>
        {hint && <span className="text-[.75rem] text-[#666]">{hint}</span>}
        {right && <div className="ml-auto">{right}</div>}
      </div>
      <div className="flex flex-1 flex-col px-4 pt-2 pb-4">{children}</div>
    </div>
  );
}

function Delta({ v, vs, invert = false }: { v: number | null; vs: string; invert?: boolean }) {
  if (v == null || !isFinite(v)) return <span className="text-[.75rem] font-semibold text-[#666]">— <small className="font-normal">{vs}</small></span>;
  const good = invert ? v <= 0 : v >= 0;
  return (
    <span className={`text-[.75rem] font-semibold whitespace-nowrap ${good ? "text-[#006c10]" : "text-[#c62828]"}`}>
      {v >= 0 ? "▲" : "▼"} {bnNum(Math.abs(v).toFixed(1))}% <small className="font-normal text-[#666]">{vs}</small>
    </span>
  );
}

function Kpi({ icon, label, value, delta, vs, invert, spark, sub, tone = "blue" }: { icon: string; label: string; value: string; delta: number | null; vs: string; invert?: boolean; spark?: number[]; sub?: string; tone?: Tone }) {
  const [c, soft] = TONE[tone];
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[.6rem] border border-[#e5e7eb] px-4 py-[.85rem] shadow-[0_1px_2px_rgba(0,0,0,.03)] transition hover:-translate-y-px hover:shadow-md" style={{ borderLeft: `4px solid ${c}`, background: `linear-gradient(135deg, ${soft} 0%, #fff 70%)` }}>
      <div className="flex items-center gap-[.45rem] text-[.78rem] text-[#555]">
        <span className="grid h-7 w-7 flex-none place-items-center rounded-lg text-[1rem] text-white" style={{ background: c }}><Ico d={icon} /></span>
        {label}
      </div>
      <div className="mt-[.15rem] text-[1.45rem] leading-tight font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[.72rem] text-[#666]">{sub}</div>}
      <div className="mt-auto flex items-end justify-between gap-2 pt-[.35rem]">
        <Delta v={delta} vs={vs} invert={invert} />
        {spark && <Spark data={spark} color={c} />}
      </div>
    </div>
  );
}

const ST: Record<string, [string, string]> = {
  paid: ["পরিশোধিত", "bg-[#e7f6ec] text-[#0f6b25]"],
  due: ["বাকি", "bg-[#fdecec] text-[#a52121]"],
  partial: ["আংশিক", "bg-[#fff4dc] text-[#7a4e00]"],
  return: ["ফেরত", "bg-[#eceef1] text-[#4a5562]"],
};
const pill = "inline-flex items-center gap-[.3rem] rounded-2xl px-2 py-[.12rem] text-[.75rem] font-semibold whitespace-nowrap";
const th = "border-b border-[#e5e7eb] px-2 py-2 text-left text-[.72rem] font-semibold tracking-[.02em] whitespace-nowrap text-[#666] uppercase";
const td = "border-b border-[#f1f3f5] px-2 py-[.45rem] align-middle";
const numC = "text-right tabular-nums whitespace-nowrap";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string; range?: string; wh?: string }> }) {
  const user = await requireUser();
  const { t } = await getT();
  const sp = await searchParams;
  const can = (p: string) => user.perms.has(p);

  const quick = [
    { href: "/sales/new", perm: "sales.create", label: "🛒 নতুন বিক্রয়", tone: "green" as Tone },
    { href: "/purchases/new", perm: "purchases.create", label: "📦 নতুন ক্রয়", tone: "blue" as Tone },
    { href: "/inventory", perm: "inventory.view", label: "📊 স্টক", tone: "amber" as Tone },
    { href: "/receives/new", perm: "vouchers.create", label: "💰 আদায়", tone: "violet" as Tone },
    { href: "/expenses/new", perm: "vouchers.create", label: "💳 খরচ", tone: "rose" as Tone },
  ].filter((q) => can(q.perm));

  const deniedMsg = sp.denied ? <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("denied")}</p> : null;
  // সুপার-অ্যাডমিনকে মনে করানো: ১০ দিনে কোনো ব্যাকআপ (হাতে বা Drive-এ) না হলে
  const bk = user.isSuperadmin ? await backupState().catch(() => null) : null;
  const lastBk = bk && Math.max(0, ...[bk.hand, bk.drive].map((r) => (r ? Date.parse(r.at) : 0)));
  const bkDays = lastBk ? Math.floor((Date.now() - lastBk) / 86_400_000) : null;
  const denied = (
    <>
      {deniedMsg}
      {bk && (bkDays === null || bkDays >= 10) && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {bkDays === null ? "হিসাবের কোনো ব্যাকআপ এখনো নেওয়া হয়নি।" : `${bnNum(String(bkDays))} দিন হলো হিসাবের ব্যাকআপ নেওয়া হয়নি।`}{" "}
          <Link href="/config/backup" className="font-semibold underline">
            ব্যাকআপ নিন
          </Link>
        </p>
      )}
    </>
  );
  const [whs, closedWh] = can("sales.view") ? await Promise.all([allowedWarehouses(user), closedWarehouses(user)]) : [[], []];

  if (!whs.length) {
    return (
      <div>
        {denied}
        <div className="card flex flex-wrap items-center gap-3 border-t-4 border-t-brand">
          <h1 className="text-2xl font-bold">{t("welcome")}, {user.fullName}</h1>
          <div className="ml-auto flex flex-wrap gap-2">
            {quick.map((q) => <Link key={q.href} href={q.href} className="btn-outline">{q.label}</Link>)}
          </div>
        </div>
      </div>
    );
  }

  /* ── কে কী দেখবে ── */
  const owner = can("reports.view");
  const ranges: Range[] = owner ? RANGES : ["today", "7d"];
  const range: Range = ranges.includes(sp.range as Range) ? (sp.range as Range) : "today";
  const pick = whs.find((w) => String(w.id) === sp.wh);
  const wh = pick ? [pick.id] : whs.length === 1 ? [whs[0].id] : whs.map((w) => w.id);
  const branchVal = pick ? String(pick.id) : whs.length === 1 ? String(whs[0].id) : "all";
  const branchName = pick?.name ?? (closedWh.length ? "সব শাখা (বন্ধ মেলাসহ)" : whs.length === 1 ? whs[0].name : "সব শাখা");

  const D = await loadDashboard({ range, wh, closed: pick ? [] : closedWh.map((w) => w.id), allWh: whs, userId: user.id, finance: owner });
  const { P, cur, prev, mine, mineP } = D;
  const net = (k: typeof cur) => k.sales - k.returns;
  const avg = (k: typeof cur) => (k.n ? k.sales / k.n : 0);
  const gp = (k: typeof cur) => k.sales - k.cost - k.returns;
  const spark = D.curSeries.filter((v): v is number => v != null);
  const updated = bnNum(D.now.time.slice(0, 5));

  /* ── KPI সারি ── */
  const kpis = owner
    ? [
        { icon: I.cash, label: "মোট বিক্রি", value: tk(net(cur)), delta: pct(net(cur), net(prev)), spark, tone: "green" as Tone },
        { icon: I.rcpt, label: "ইনভয়েস", value: bnNum(cur.n) + "টি", delta: pct(cur.n, prev.n), tone: "blue" as Tone },
        { icon: I.avg, label: "গড় বিল", value: tk(avg(cur)), delta: pct(avg(cur), avg(prev)), tone: "indigo" as Tone },
        { tone: "violet" as Tone, icon: I.profit, label: "মোট লাভ (গ্রস)", value: tk(gp(cur)), delta: pct(gp(cur), gp(prev)), sub: net(cur) > 0 ? `মার্জিন ${bnNum(((gp(cur) / net(cur)) * 100).toFixed(1))}%` : undefined },
        { icon: I.ret, label: "ফেরত", value: tk(cur.returns), delta: pct(cur.returns, prev.returns), invert: true, tone: "amber" as Tone },
        { tone: "rose" as Tone, icon: I.credit, label: "বাকিতে বিক্রি", value: tk(cur.credit), delta: pct(cur.credit, prev.credit), invert: true },
      ]
    : [
        { icon: I.cash, label: "শাখার বিক্রি", value: tk(net(cur)), delta: pct(net(cur), net(prev)), spark, tone: "green" as Tone },
        { icon: I.rcpt, label: "ইনভয়েস", value: bnNum(cur.n) + "টি", delta: pct(cur.n, prev.n), tone: "blue" as Tone },
        { icon: I.avg, label: "গড় বিল", value: tk(avg(cur)), delta: pct(avg(cur), avg(prev)), tone: "indigo" as Tone },
        { icon: I.ret, label: "ফেরত", value: tk(cur.returns), delta: pct(cur.returns, prev.returns), invert: true, tone: "amber" as Tone },
        { icon: I.user, label: "আমার বিক্রি", value: tk(net(mine)), delta: pct(net(mine), net(mineP)), tone: "teal" as Tone },
        { icon: I.user, label: "আমার ইনভয়েস", value: bnNum(mine.n) + "টি", delta: pct(mine.n, mineP.n), tone: "sky" as Tone },
      ];

  /* ── টার্গেট ── */
  const T = D.target;
  const tPct = T.amount ? Math.min(100, (T.done / T.amount) * 100) : 0;
  const pace = (T.dayNo / T.daysIn) * 100;
  const need = T.amount ? Math.max(0, T.amount - T.done) / Math.max(1, T.daysIn - T.dayNo + (range === "today" ? 1 : 0)) : 0;
  const canTarget = owner && (T.warehouseId != null || user.isSuperadmin);

  const payTotal = D.pays.reduce((a, p) => a + p[1], 0);
  const topMax = Math.max(1, ...D.top.map((x) => x.amt));
  const F = D.fin;

  return (
    <div className="-mx-3 -my-3 text-[.92rem] md:-mx-4 md:-my-6">
      {/* হেডার */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[#e5e7eb] bg-white px-4 py-3">
        <div>
          <h1 className="m-0 text-[1.2rem] font-semibold">
            ড্যাশবোর্ড {owner && <span className="ml-1 inline-flex items-center rounded-2xl border border-[#cfd2fb] bg-[#eef0ff] px-2 py-[.08rem] align-middle text-[.7rem] font-semibold text-[#3b3ea8]">মালিকের ভিউ</span>}
          </h1>
          <div className="text-[.78rem] text-[#666]">{P.label} · {branchName}</div>
        </div>
        <div className="ml-auto">
          <DashControls range={range} ranges={ranges} branch={branchVal} branches={whs} allowAll={whs.length > 1} lockedBranch={whs.length === 1 ? whs[0].name : null} updated={updated} />
        </div>
      </div>

      <div className="space-y-3 bg-[#f3f4f6] px-3 py-3">
        {denied}
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => <Link key={q.href} href={q.href} className="btn border font-semibold shadow-sm hover:-translate-y-px hover:shadow" style={{ color: TONE[q.tone][0], background: TONE[q.tone][1], borderColor: `${TONE[q.tone][0]}55` }}>{q.label}</Link>)}
          </div>
        )}

        {/* KPI */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {kpis.map((k) => <Kpi key={k.label} {...k} vs={P.vs} />)}
        </div>

        {/* টাকার হিসাব (মালিক) */}
        {F && (
          <>
            <h3 className="m-0 pt-1 text-base font-semibold">টাকার হিসাব</h3>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Kpi tone="blue" icon={I.rcpt} label="কেনা (প্রকাশনী থেকে)" value={tk(F.purchase)} delta={pct(F.purchase, F.purchaseP)} vs={P.vs} invert />
                  <Kpi tone="rose" icon={I.cash} label="খরচ" value={tk(F.expense)} delta={pct(F.expense, F.expenseP)} vs={P.vs} invert />
                  <Kpi tone="green" icon={I.profit} label="নিট লাভ (আনুমানিক)" value={tk(gp(cur) - F.expense)} delta={pct(gp(cur) - F.expense, gp(prev) - F.expenseP)} vs={P.vs} sub="গ্রস লাভ − খরচ" />
                </div>
                <div className="mt-3 grid grid-cols-1 overflow-hidden rounded-[.6rem] border border-[#e5e7eb] bg-white md:grid-cols-2">
                  <div className="px-4 py-[.85rem]" style={{ borderTop: "3px solid #e11d48", background: "linear-gradient(180deg,#fff1f2 0,#fff 90px)" }}>
                    <div className="text-[.78rem] text-[#666]">প্রকাশনী/সাপ্লায়ারকে দিতে হবে</div>
                    <div className="text-[1.25rem] font-semibold tabular-nums">{tk(F.payTotal)}</div>
                    <div className="text-[.72rem] text-[#666]">{bnNum(F.payCount)} জনের কাছে দেনা</div>
                    <ul className="mt-2 list-none p-0 text-[.82rem]">
                      {F.payables.map((p) => (
                        <li key={p.id} className="flex justify-between gap-2 border-t border-dashed border-[#edf0f3] py-[.28rem]">
                          <span className="truncate">
                            <Link href={`/reports/ledger?type=supplier&id=${p.id}`} className="hover:underline">{p.name}</Link>
                            <span className="ml-1 text-[.75rem] text-[#666]">{p.when}</span>
                          </span>
                          <span className="tabular-nums">{tk(p.v)}</span>
                        </li>
                      ))}
                    </ul>
                    <Link href="/reports/dues?type=supplier" className="mt-1 inline-block text-[.78rem] text-[#0d6efd] hover:underline">সব দেনা →</Link>
                  </div>
                  <div className="border-[#e5e7eb] px-4 py-[.85rem] md:border-l" style={{ borderTop: "3px solid #059669", background: "linear-gradient(180deg,#ecfdf5 0,#fff 90px)" }}>
                    <div className="text-[.78rem] text-[#666]">কাস্টমারের কাছে পাওনা</div>
                    <div className="text-[1.25rem] font-semibold tabular-nums">{tk(F.recTotal)}</div>
                    <div className="text-[.72rem] text-[#c62828]">{F.recOld > 0 ? `৩০ দিনের বেশি পুরনো: ${tk(F.recOld)}` : <span className="text-[#666]">৩০ দিনের বেশি পুরনো বাকি নেই</span>}</div>
                    <ul className="mt-2 list-none p-0 text-[.82rem]">
                      {F.receivables.map((p) => (
                        <li key={p.id} className="flex justify-between gap-2 border-t border-dashed border-[#edf0f3] py-[.28rem]">
                          <span className="truncate">
                            <Link href={`/reports/ledger?type=customer&id=${p.id}`} className="hover:underline">{p.name}</Link>
                            <span className={`ml-1 text-[.75rem] ${p.late ? "text-[#c62828]" : "text-[#666]"}`}>{p.when}</span>
                          </span>
                          <span className="tabular-nums">{tk(p.v)}</span>
                        </li>
                      ))}
                    </ul>
                    <Link href="/reports/dues?type=customer" className="mt-1 inline-block text-[.78rem] text-[#0d6efd] hover:underline">সব পাওনা →</Link>
                  </div>
                </div>
              </div>
              <Panel tone="rose" title="খরচের খাত" hint={P.curLbl} className="xl:col-span-4">
                <HBars color="#e11d48" rows={F.expenses.slice(0, 7)} total={F.expense} />
                <div className="mt-auto flex justify-between border-t pt-2 text-sm">
                  <span className="text-[#666]">মোট খরচ</span>
                  <strong className="tabular-nums">{tk(F.expense)}</strong>
                </div>
              </Panel>
            </div>
          </>
        )}

        {/* বিক্রির ধারা + পেমেন্ট */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Panel
            title="বিক্রির ধারা"
            hint={range === "today" ? "ঘণ্টা অনুযায়ী" : "দিন অনুযায়ী"}
            className="xl:col-span-8"
            right={
              <div className="flex gap-4 text-[.78rem] text-[#666]">
                <span><i className="mr-1 inline-block h-[3px] w-[14px] rounded-sm bg-[#257de0] align-middle" />{P.curLbl}</span>
                <span><i className="mr-1 inline-block h-[3px] w-[14px] rounded-sm bg-[repeating-linear-gradient(90deg,#9aa3ae_0_4px,transparent_4px_7px)] align-middle" />{P.prevLbl}</span>
              </div>
            }
          >
            <TrendChart labels={D.labels} cur={D.curSeries} prev={D.prevSeries} curLbl={P.curLbl} prevLbl={P.prevLbl} />
          </Panel>
          <Panel tone="violet" title="পেমেন্ট মাধ্যম" hint="টাকার অংক" className="xl:col-span-4">
            <HBars color="#7c3aed" rows={D.pays} total={payTotal} />
            {D.cashToday != null && (
              <div className="mt-auto border-t pt-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#666]">আজ ক্যাশ ড্রয়ারে থাকার কথা</span>
                  <strong className="tabular-nums">{tk(D.cashToday)}</strong>
                </div>
                <div className="text-[.72rem] text-[#666]">নগদ বিক্রি − নগদ ফেরত (খরচ বাদ দেওয়া হয়নি)</div>
              </div>
            )}
          </Panel>
        </div>

        {/* ব্যস্ত সময় + টার্গেট + শাখা */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Panel tone="amber" title="ব্যস্ত সময়" hint="গত ৪ সপ্তাহের গড় বিক্রি" className="xl:col-span-8" right={<HeatLegend />}>
            <HeatChart heat={D.heat} hours={HOURS} />
          </Panel>
          <div className="flex flex-col gap-3 xl:col-span-4">
            <Panel tone="green" title="মাসিক টার্গেট" hint={T.monthName}>
              {T.amount ? (
                <>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[1.25rem] font-semibold tabular-nums">{tk(T.done)}</span>
                    <span className="text-[.8rem] text-[#666]">লক্ষ্য {tk(T.amount)}</span>
                  </div>
                  <div className="relative mt-2 h-3 overflow-hidden rounded-md bg-[#f1f3f5]">
                    <div className="h-full rounded-r-md" style={{ width: `${tPct}%`, background: "linear-gradient(90deg,#34d399,#059669)" }} />
                    <div className="absolute -top-[3px] -bottom-[3px] w-[2px] bg-[#191919]" style={{ left: `${pace}%` }} title="এই দিন পর্যন্ত যতটা হওয়ার কথা" />
                  </div>
                  <div className="mt-2 text-[.78rem] text-[#666]">
                    {bnNum(tPct.toFixed(0))}% হয়েছে · মাসের {bnNum(T.dayNo)}/{bnNum(T.daysIn)} দিন ({bnNum(pace.toFixed(0))}%)
                    <br />
                    {T.done >= T.amount ? (
                      <span className="font-semibold text-[#006c10]">লক্ষ্য পূরণ হয়েছে 🎉</span>
                    ) : (
                      <>বাকি দিনগুলোতে দৈনিক লাগবে <b className="text-[#191919]">{tk(need)}</b></>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-[.85rem] text-[#666]">
                  এ মাসে এখন পর্যন্ত বিক্রি <b className="text-[#191919]">{tk(T.done)}</b>। {owner ? "কোনো টার্গেট ঠিক করা নেই।" : "টার্গেট ঠিক করা হয়নি।"}
                </div>
              )}
              {canTarget && <TargetForm month={T.month} warehouseId={T.warehouseId} current={T.amount} />}
            </Panel>
            {owner && D.branches.length > 0 && (
              <Panel tone="teal" title="শাখা অনুযায়ী বিক্রি" className="flex-1">
                <HBars color="#0d9488" rows={D.branches} total={D.branches.reduce((a, b) => a + b[1], 0)} />
              </Panel>
            )}
          </div>
        </div>

        {/* সেরা বই + স্টক সতর্কতা */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Panel tone="indigo" title="সবচেয়ে বেশি বিক্রি হওয়া বই" hint={P.curLbl} className="xl:col-span-7" right={owner ? <Link href="/reports/sales" className="text-sm text-[#0d6efd]">বিক্রয় রিপোর্ট →</Link> : undefined}>
            {D.top.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[.84rem]">
                  <thead>
                    <tr><th className={th}>#</th><th className={th}>বই</th><th className={`${th} text-right`}>কপি</th><th className={`${th} text-right`}>টাকা</th><th className={th} /></tr>
                  </thead>
                  <tbody>
                    {D.top.map((b, i) => (
                      <tr key={b.id}>
                        <td className={td}><span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#eef4fd] text-[.72rem] font-semibold text-[#1757ac]">{bnNum(i + 1)}</span></td>
                        <td className={td}>
                          <Link href={`/items/${b.id}`} className="hover:underline">{b.name}</Link>
                          {b.pub && <div className="text-[.72rem] text-[#666]">{b.pub}</div>}
                        </td>
                        <td className={`${td} ${numC}`}>{bnNum(+b.q.toFixed(2))}</td>
                        <td className={`${td} ${numC}`}>{tk(b.amt)}</td>
                        <td className={`${td} w-[18%]`}>
                          <div className="h-[6px] min-w-[60px] overflow-hidden rounded-[3px] bg-[#eef2ff]"><span className="block h-full rounded-r-[3px] bg-[#4f46e5]" style={{ width: `${(b.amt / topMax) * 100}%` }} /></div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-[#666]">এই সময়ে কোনো বিক্রি নেই</p>
            )}
          </Panel>
          <Panel tone="amber" title="স্টক সতর্কতা" hint="Reorder level-এর নিচে" className="xl:col-span-5" right={can("inventory.view") ? <Link href="/inventory?low=1" className="text-sm text-[#0d6efd]">সব দেখুন →</Link> : undefined}>
            {D.low.length ? (
              <table className="w-full text-[.84rem]">
                <thead>
                  <tr><th className={th}>বই</th><th className={`${th} text-right`}>স্টক</th><th className={`${th} text-right`}>লেভেল</th><th className={th} /></tr>
                </thead>
                <tbody>
                  {D.low.map((s) => (
                    <tr key={s.id}>
                      <td className={td}>{can("items.view") ? <Link href={`/items/${s.id}`} className="hover:underline">{s.name}</Link> : s.name}</td>
                      <td className={`${td} ${numC}`}>{bnNum(+s.qty.toFixed(2))}</td>
                      <td className={`${td} ${numC} text-[#666]`}>{bnNum(+s.lvl)}</td>
                      <td className={`${td} text-right`}>
                        {s.qty <= 0 ? <span className={`${pill} bg-[#fdecec] text-[#a52121]`}>শেষ</span> : <span className={`${pill} bg-[#fff4dc] text-[#7a4e00]`}>কম</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-4 text-center text-sm text-[#006c10]">✓ সব বইয়ের স্টক ঠিক আছে</p>
            )}
          </Panel>
        </div>

        {/* সাম্প্রতিক ইনভয়েস + প্রকাশনী */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Panel tone="green" title="সাম্প্রতিক ইনভয়েস" className={owner ? "xl:col-span-8" : "xl:col-span-12"} right={<Link href="/sales" className="text-sm text-[#0d6efd]">সব বিক্রয় →</Link>}>
            <div className="overflow-x-auto">
              <table className="w-full text-[.84rem]">
                <thead>
                  <tr>
                    <th className={th}>ইনভয়েস</th><th className={th}>সময়</th><th className={th}>কাস্টমার</th>
                    {wh.length > 1 && <th className={th}>শাখা</th>}
                    <th className={`${th} text-right`}>আইটেম</th><th className={`${th} text-right`}>টাকা</th><th className={th}>মাধ্যম</th><th className={th}>অবস্থা</th>
                  </tr>
                </thead>
                <tbody>
                  {D.recent.map((r) => (
                    <tr key={r.id}>
                      <td className={td}><Link href={`/sales/${r.id}`} className="text-[#0d6efd] hover:underline">{docNo("S", r.id, r.legacy_no)}</Link></td>
                      <td className={`${td} whitespace-nowrap text-[#666]`}>{r.d === D.now.date ? bnNum(r.t) : bnNum(r.d.slice(8, 10) + "/" + r.d.slice(5, 7))}</td>
                      <td className={td}>{r.customer}</td>
                      {wh.length > 1 && <td className={td}>{r.branch}</td>}
                      <td className={`${td} ${numC}`}>{bnNum(r.items)}</td>
                      <td className={`${td} ${numC}`}>{tk(r.total)}</td>
                      <td className={td}>{r.method}</td>
                      <td className={td}><span className={`${pill} ${ST[r.status][1]}`}>{ST[r.status][0]}</span></td>
                    </tr>
                  ))}
                  {!D.recent.length && (
                    <tr><td colSpan={8} className={`${td} py-4 text-center text-[#666]`}>কোনো ইনভয়েস নেই</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
          {owner && (
            <Panel tone="sky" title="প্রকাশনী অনুযায়ী বিক্রি" hint="শীর্ষ ৬" className="xl:col-span-4">
              <HBars color="#0284c7" rows={D.pubs} total={net(cur) > 0 ? cur.sales : undefined} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
