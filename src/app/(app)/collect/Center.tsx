"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { PrintButton } from "@/components/PrintButton";
import { SearchSelect } from "@/components/SearchSelect";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import type { Adv, Center as Data, LoanRow, Pay } from "@/lib/collect";
import { AGE_BN, LOAN_TYPES, areas, brokenCount, lastPromise, pickToday, reminder, stateOf, type Ages, type LoanType, type Party, type Pick } from "@/lib/collect-calc";
import { addFollow, addLoanPerson, dropFollow, setLoanType } from "./actions";

type Can = { write: boolean; money: boolean; account: boolean; edit: boolean };
const tk = (n: number) => `৳ ${n.toLocaleString("en-IN", { maximumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2 })}`;
const num = (n: number) => n.toLocaleString("en-IN");
const day = (d: string | null) => (d ? new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)) : "");
const sum = <T,>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);
const TABS = [["today", "আজ কাকে ফোন করবেন"], ["due", "বাকি পাব"], ["pay", "বাকি দিতে হবে"], ["adv", "অগ্রিম"], ["loan", "ঋণ ও জামানত"]] as const;
type Tab = (typeof TABS)[number][0];
const AGE_BG = ["bg-[#9fb0cf]", "bg-[#f2b880]", "bg-orange-500", "bg-red-700"];

const AgeBar = ({ a }: { a: Ages }) => {
  const t = sum(a, (x) => x);
  if (t <= 0) return null;
  return <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-gray-100" role="img" aria-label={a.map((x, i) => (x > 0 ? `${AGE_BN[i]}: ${tk(x)}` : "")).filter(Boolean).join(", ")}>{a.map((x, i) => x > 0 && <i key={i} title={`${AGE_BN[i]}: ${tk(x)}`} className={AGE_BG[i]} style={{ width: `${(x / t) * 100}%` }} />)}</div>;
};

export function Center({ data, company, ready, tab: t0, can }: { data: Data; company: string; ready: boolean; tab: string; can: Can }) {
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t[0] === t0) ? (t0 as Tab) : "today");
  const [talk, setTalk] = useState<Party | null>(null);
  const given = data.loans.filter((l) => l.given && l.type !== "none" && (l.general || l.type)), taken = data.loans.filter((l) => !l.given && l.type !== "none");
  // ধরন ঠিক করা হয়নি এমন নিজের খাত: ঋণ না আসবাব বোঝা যায় না, তাই মোটে ধরা হয় না
  const unsure = data.loans.filter((l) => !l.general && !l.type && l.given);
  const go = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", `/collect?tab=${t}`);
  };
  const picks = useMemo(() => pickToday([...data.due, ...data.loanParties], data.today, day), [data]);
  const inDue = sum(data.due, (x) => x.balance), inLoan = sum(given, (x) => x.balance), outDue = sum(data.pay, (x) => x.balance), outLoan = sum(taken, (x) => x.balance);
  const advIn = sum(data.advIn, (x) => x.amount), advOut = sum(data.advOut, (x) => x.amount);
  const count: Record<Tab, number> = { today: picks.length, due: data.due.length, pay: data.pay.length, adv: data.advIn.length + data.advOut.length, loan: data.loans.filter((l) => l.type !== "none" && Math.abs(l.balance) > 0.004).length };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">দেনা-পাওনা ও আদায়<span className="hidden print:inline">: {TABS.find((t) => t[0] === tab)![1]}, {day(data.today)}</span></h1>
        {can.money && <Link href="/receives/new" className="btn-primary no-print">+ টাকা আদায়</Link>}
      </div>
      <div className="no-print grid gap-3 lg:grid-cols-3">
        <section className="rounded-xl border border-green-300 bg-green-50 p-4"><p className="text-sm text-green-900">মোট টাকা পাবেন</p><p id="in" className="text-3xl font-bold tabular-nums text-green-900">{tk(inDue + inLoan)}</p><p className="text-sm text-green-900">বাকি {tk(inDue)}, ধার ও জামানত {tk(inLoan)}</p></section>
        <section className="rounded-xl border border-red-200 bg-red-50 p-4"><p className="text-sm text-red-900">মোট টাকা দিতে হবে</p><p id="out" className="text-3xl font-bold tabular-nums text-red-900">{tk(outDue + outLoan)}</p><p className="text-sm text-red-900">সাপ্লায়ার {tk(outDue)}, ধার শোধ {tk(outLoan)}</p></section>
        <section className="rounded-xl border border-gray-200 bg-white p-4"><p className="text-sm text-gray-700">অগ্রিম (টাকায় নয়, মাল বা কাজে শোধ হবে)</p><p className="mt-1 text-sm">কাস্টমারের টাকা আপনার কাছে <b className="float-right tabular-nums">{tk(advIn)}</b></p><p className="mt-1 text-sm">আপনার টাকা সাপ্লায়ারের কাছে <b className="float-right tabular-nums">{tk(advOut)}</b></p></section>
      </div>
      {!ready && <p className="no-print rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">কথা দেওয়ার তারিখ লিখতে ও মানুষের নামে ঋণ রাখতে একটা কাজ বাকি: Neon-এর SQL Editor-এ collect.sql চালান। বাকি সব এখনই দেখা যাবে।</p>}
      <div role="tablist" className="no-print flex gap-1 overflow-x-auto pb-1">
        {TABS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)} className={`min-h-11 shrink-0 rounded-lg px-4 py-2 font-medium ${tab === k ? "bg-[#0b2350] text-white" : "border border-gray-300 bg-white hover:bg-gray-50"}`}>{n} <span className={`ml-1 rounded-full px-2 text-sm ${tab === k ? "bg-orange-500 text-gray-950" : "bg-gray-100"}`}>{num(count[k])}</span></button>)}
      </div>
      {tab === "today" && <Today picks={picks} data={data} company={company} can={can} talk={setTalk} />}
      {tab === "due" && <Due data={data} company={company} can={can} talk={setTalk} />}
      {tab === "pay" && <Payable list={data.pay} taken={taken.filter((l) => l.balance > 0.004)} can={can} />}
      {tab === "adv" && <Advance data={data} />}
      {tab === "loan" && <Loans given={given} taken={taken} unsure={unsure} data={data} can={can} talk={setTalk} />}
      {talk && <Talk p={talk} today={data.today} close={() => setTalk(null)} />}
    </div>
  );
}

const recv = (p: Party) => (p.kind === "loan" ? `/loans/new?kind=loan_collect&ctr=${p.id}` : `/receives/new?party=${p.id}`);
const ledger = (p: Party) => (p.kind === "loan" ? `/reports/ledger?account=${p.id}&from=2000-01-01` : `/reports/ledger?type=customer&id=${p.id}&from=2000-01-01`);
const Ledger = ({ href, name }: { href: string; name: string }) => (
  <Link href={href} title="লেজার" aria-label={`${name}: লেজার`} className="no-print inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#0d6efd] align-middle text-[#0d6efd] hover:bg-[#0d6efd] hover:text-white">
    <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]"><path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2zM9 8h6M9 12h6M9 16h4" /></svg>
  </Link>
);
const Both = ({ p }: { p: Party }) => (p.owe > 0.004 || p.loan > 0.004 ? <span className="no-print text-sm text-blue-900">{[p.owe > 0.004 && `তাকে আপনারও দিতে হবে ${tk(p.owe)}`, p.loan > 0.004 && `আলাদা ধার আছে ${tk(p.loan)}`].filter(Boolean).join("। ")}</span> : null);
const Wa = ({ p, data, company }: { p: Party; data: Data; company: string }) => {
  const f = lastPromise(p), s = f ? stateOf(f, data.today) : "none";
  return <WhatsAppButton text={reminder(p, company, s, f, day)} phones={p.phone ? [{ label: p.name, phone: p.phone }] : []} lang="bn" title="মনে করিয়ে দিন" buttonLabel="WhatsApp" />;
};

function Today({ picks, data, company, can, talk }: { picks: Pick[]; data: Data; company: string; can: Can; talk: (p: Party) => void }) {
  const [n, setN] = useState(10);
  const all = [...data.due, ...data.loanParties];
  const wait = all.map((p) => ({ p, f: lastPromise(p) })).filter((x) => x.f && stateOf(x.f, data.today) === "wait").sort((a, b) => a.f!.promise!.localeCompare(b.f!.promise!));
  const todayAmt = sum(picks.filter((x) => x.state === "today"), (x) => x.promise!.amount ? Math.min(x.promise!.amount, x.p.balance) : x.p.balance);
  const shown = picks.slice(0, n);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="space-y-3">
        <p className="text-gray-800">{picks.length ? <>এই {num(shown.length)} জনের কাছে মোট <b>{tk(sum(shown, (x) => x.p.balance))}</b> বাকি।{todayAmt > 0 && <> আজ আসার কথা <b>{tk(todayAmt)}</b>।</>} যেটা আগে দরকার সেটা উপরে।</> : "আজ কাউকে ফোন করার দরকার নেই।"}</p>
        {shown.map(({ p, why, state }) => (
          <article key={`${p.kind}${p.id}`} data-pick={p.id} className={`card space-y-2 ${state === "today" ? "ring-2 ring-green-600" : state === "broken" ? "ring-2 ring-orange-500" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 className="text-lg font-bold"><Link href={ledger(p)} className="hover:underline">{p.name}</Link>{p.kind === "loan" && <span className="ml-2 text-sm font-normal text-gray-600">(ধার)</span>}</h2><b className="text-xl tabular-nums">{tk(p.balance)}</b></div>
            <p className={`font-medium ${state === "today" ? "text-green-800" : "text-orange-800"}`}>{why}</p>
            <p className="text-sm text-gray-600">{[p.address, p.lastPay ? `শেষ টাকা দিয়েছেন ${day(p.lastPay)}` : "", p.follows[0]?.note ? `"${p.follows[0].note}"` : ""].filter(Boolean).join(" · ")}</p>
            <Both p={p} />
            <AgeBar a={p.ages} />
            <div className="no-print flex flex-wrap items-center gap-2 pt-1">
              <Ledger href={ledger(p)} name={p.name} />
              {p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="btn-outline">ফোন {p.phone}</a>}
              <Wa p={p} data={data} company={company} />
              {can.write && <button type="button" onClick={() => talk(p)} className="btn-outline">📞 কথা লিখুন</button>}
              {can.money && <Link href={recv(p)} className="btn-primary">টাকা নিন</Link>}
            </div>
          </article>
        ))}
        {picks.length > n && <button type="button" onClick={() => setN(n + 15)} className="btn-outline w-full py-2.5">আরও {num(picks.length - n)} জন দেখুন</button>}
      </section>
      <aside className="space-y-4">
        <section className="card"><h2 className="font-bold">সামনে যারা দেবেন বলেছেন</h2>{!wait.length && <p className="mt-1 text-sm text-gray-600">{can.write ? 'এখনো কারও কথা দেওয়া লেখা নেই। কথা হলে "📞 কথা লিখুন" চাপুন, ওই দিন নাম নিজে উঠে আসবে।' : "এখনো কারও কথা দেওয়া লেখা নেই।"}</p>}<ul className="mt-1 divide-y divide-gray-100">{wait.slice(0, 15).map(({ p, f }) => <li key={`${p.kind}${p.id}`} className="flex justify-between gap-3 py-2 text-sm"><span><b className="font-medium">{p.name}</b><span className="block text-gray-600">{day(f!.promise)}</span></span><span className="font-medium whitespace-nowrap tabular-nums">{tk(f!.amount ? Math.min(f!.amount, p.balance) : p.balance)}</span></li>)}</ul></section>
        <AgeSum list={data.due} />
      </aside>
    </div>
  );
}

function AgeSum({ list }: { list: { ages: Ages }[] }) {
  const t = [0, 1, 2, 3].map((i) => sum(list, (x) => x.ages[i])) as Ages, all = sum(t, (x) => x) || 1;
  return (
    <section className="card"><h2 className="font-bold">বাকি কত পুরোনো</h2>
      <div className="mt-2 space-y-2">{t.map((v, i) => <div key={i} className="text-sm"><div className="flex justify-between"><span>{AGE_BN[i]}</span><b className="tabular-nums">{tk(v)}</b></div><div className="h-2.5 rounded-full bg-gray-100"><i className={`block h-full rounded-full ${AGE_BG[i]}`} style={{ width: `${(v / all) * 100}%` }} /></div></div>)}</div>
    </section>
  );
}

function Filters({ q, setQ, list, children }: { q: string; setQ: (s: string) => void; list: { address: string | null }[]; children?: ReactNode }) {
  const ar = useMemo(() => areas(list), [list]);
  return (
    <div className="no-print card space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-3"><input value={q} onChange={(e) => setQ(e.target.value)} className="input w-full sm:w-72" placeholder="নাম, মোবাইল বা এলাকা লিখুন" aria-label="খুঁজুন" />{children}<PrintButton label="প্রিন্ট" /></div>
      {ar.length > 0 && <div className="flex flex-wrap gap-1.5" role="group" aria-label="এলাকা">{ar.map((a) => <button key={a.name} type="button" aria-pressed={q === a.name} onClick={() => setQ(q === a.name ? "" : a.name)} className={`min-h-9 rounded-full border px-3 py-1 text-sm ${q === a.name ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}>{a.name} ({num(a.n)})</button>)}</div>}
    </div>
  );
}
const match = (x: { name: string; phone: string | null; address: string | null }, q: string) => {
  const s = q.trim().toLowerCase(), d = s.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 2534)).replace(/\D/g, "");
  return !s || x.name.toLowerCase().includes(s) || (x.address ?? "").toLowerCase().includes(s) || (d.length >= 4 && (x.phone ?? "").replace(/\D/g, "").includes(d));
};

function Due({ data, company, can, talk }: { data: Data; company: string; can: Can; talk: (p: Party) => void }) {
  const [q, setQ] = useState(""), [age, setAge] = useState(0);
  const list = data.due.filter((p) => match(p, q) && p.oldest >= age);
  const note = (p: Party) => {
    const f = lastPromise(p);
    // কথা না হলে সেটাই লেখা থাকে, যাতে পাশের বোতামকে "কথা হয়ে গেছে" মনে না হয়
    if (!f) return p.follows.length ? <span className="text-gray-600">{day(p.follows[0].date)} কথা হয়েছে</span> : <span className="text-gray-400">এখনো কথা হয়নি</span>;
    const s = stateOf(f, data.today), n = brokenCount(p, data.today);
    return s === "wait" ? <span className="text-green-800">{day(f.promise)} দেবেন বলেছেন</span> : s === "today" ? <b className="text-green-800">আজ দেওয়ার কথা</b> : s === "broken" ? <span className="text-orange-800">{day(f.promise)} দেওয়ার কথা ছিল{n > 1 && ` (${num(n)} বার)`}</span> : null;
  };
  return (
    <div className="space-y-3">
      <Filters q={q} setQ={setQ} list={data.due}><select value={age} onChange={(e) => setAge(Number(e.target.value))} className="input w-auto" aria-label="বয়স"><option value={0}>সব বাকি</option><option value={31}>৩০ দিনের বেশি পুরোনো</option><option value={61}>৬০ দিনের বেশি পুরোনো</option><option value={91}>৯০ দিনের বেশি পুরোনো</option></select></Filters>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead><tr><th>নাম</th><th className="hidden sm:table-cell print:table-cell">ঠিকানা</th><th className="text-right">বাকি</th><th className="min-w-32 print:min-w-0">কত পুরোনো</th><th>শেষ টাকা</th><th className="no-print">কথা</th><th className="no-print" /><th className="hidden min-w-28 print:table-cell">আদায় হলো</th></tr></thead>
          <tbody>
            {!list.length && <tr><td colSpan={8} className="py-8 text-center text-gray-600">{data.due.length ? "এই খোঁজে কেউ নেই" : "কারও কাছে বাকি নেই"}</td></tr>}
            {list.map((p) => (
              <tr key={p.id} data-due={p.id}>
                <td className="min-w-36"><Link href={ledger(p)} className="font-medium text-brand hover:underline">{p.name}</Link><div className="text-sm text-gray-600">{p.phone}</div><div className="text-sm text-gray-600 sm:hidden print:hidden">{p.address}</div><Both p={p} /></td>
                <td className="hidden max-w-56 min-w-36 text-sm text-gray-700 sm:table-cell print:table-cell">{p.address}</td>
                <td className="text-right font-semibold whitespace-nowrap tabular-nums">{tk(p.balance)}</td>
                <td><div className="no-print"><AgeBar a={p.ages} /></div><span className="text-sm text-gray-600">{num(p.oldest)} দিন</span></td>
                <td className="text-sm whitespace-nowrap">{p.lastPay ? day(p.lastPay) : "কখনো না"}</td>
                <td className="no-print min-w-28 text-sm">{note(p)}</td>
                <td className="no-print"><div className="flex items-center justify-end gap-1.5"><Ledger href={ledger(p)} name={p.name} />{can.write && <button type="button" onClick={() => talk(p)} className="btn-outline whitespace-nowrap" title="ফোনে বা সামনে কথা হলে লিখে রাখুন: কবে কত দেবেন">📞 কথা লিখুন</button>}<WaIcon p={p} data={data} company={company} />{can.money && <Link href={recv(p)} className="btn-outline whitespace-nowrap">টাকা নিন</Link>}</div></td>
                <td className="hidden print:table-cell" />
              </tr>
            ))}
          </tbody>
          {list.length > 0 && <tfoot><tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2"><td>মোট ({num(list.length)} জন)</td><td className="hidden sm:table-cell print:table-cell" /><td className="text-right whitespace-nowrap tabular-nums">{tk(sum(list, (x) => x.balance))}</td><td colSpan={5} /></tr></tfoot>}
        </table>
      </div>
      <p className="no-print text-xs text-gray-600">টাকা এলে আগের বাকিটা আগে শোধ ধরা হয়। পুরোনো সফটওয়্যার বা খাতা থেকে তোলা প্রারম্ভিক বাকির বয়স, সেটা যে তারিখে তোলা হয়েছে সেদিন থেকে গোনা।</p>
    </div>
  );
}
const WaIcon = ({ p, data, company }: { p: Party; data: Data; company: string }) => {
  const f = lastPromise(p), s = f ? stateOf(f, data.today) : "none";
  return p.phone ? <WhatsAppButton variant="icon" text={reminder(p, company, s, f, day)} phones={[{ label: p.name, phone: p.phone }]} lang="bn" title="মনে করিয়ে দিন" /> : null;
};

function Payable({ list, taken, can }: { list: Pay[]; taken: LoanRow[]; can: Can }) {
  const [q, setQ] = useState("");
  const l = list.filter((p) => match(p, q)).sort((a, b) => b.oldest - a.oldest || b.balance - a.balance);
  return (
    <div className="space-y-3">
      <Filters q={q} setQ={setQ} list={list} />
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead><tr><th>সাপ্লায়ার</th><th className="hidden sm:table-cell print:table-cell">ঠিকানা</th><th className="text-right">দিতে হবে</th><th className="min-w-32">কত পুরোনো</th><th>শেষ পরিশোধ</th><th className="no-print" /></tr></thead>
          <tbody>
            {!l.length && <tr><td colSpan={6} className="py-8 text-center text-gray-600">{list.length ? "এই খোঁজে কেউ নেই" : "কোনো সাপ্লায়ারকে দেনা নেই"}</td></tr>}
            {l.map((p) => (
              <tr key={p.id}>
                <td className="min-w-36"><Link href={`/reports/ledger?type=supplier&id=${p.id}&from=2000-01-01`} className="font-medium text-brand hover:underline">{p.name}</Link><div className="text-sm text-gray-600">{p.phone}</div><div className="text-sm text-gray-600 sm:hidden print:hidden">{p.address}</div>{p.due > 0.004 && <span className="no-print text-sm text-blue-900">তার কাছে আপনিও পাবেন {tk(p.due)}</span>}</td>
                <td className="hidden max-w-56 min-w-36 text-sm text-gray-700 sm:table-cell print:table-cell">{p.address}</td>
                <td className="text-right font-semibold whitespace-nowrap tabular-nums">{tk(p.balance)}</td>
                <td><div className="no-print"><AgeBar a={p.ages} /></div><span className="text-sm text-gray-600">{num(p.oldest)} দিন</span></td>
                <td className="text-sm whitespace-nowrap">{p.lastPay ? day(p.lastPay) : "কখনো না"}</td>
                <td className="no-print"><div className="flex items-center justify-end gap-1.5"><Ledger href={`/reports/ledger?type=supplier&id=${p.id}&from=2000-01-01`} name={p.name} />{can.money && <Link href={`/payments/new?party=${p.id}`} className="btn-outline whitespace-nowrap">পরিশোধ করুন</Link>}</div></td>
              </tr>
            ))}
          </tbody>
          {l.length > 0 && <tfoot><tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2"><td>মোট</td><td className="hidden sm:table-cell print:table-cell" /><td className="text-right whitespace-nowrap tabular-nums">{tk(sum(l, (x) => x.balance))}</td><td colSpan={3} /></tr></tfoot>}
        </table>
      </div>
      {taken.length > 0 && <p className="text-sm text-gray-700">এর বাইরে ধার শোধ করা বাকি {tk(sum(taken, (x) => x.balance))}, সেটা "ঋণ ও জামানত" ট্যাবে।</p>}
    </div>
  );
}

function Advance({ data }: { data: Data }) {
  const box = (t: string, sub: string, l: Adv[], kind: "customer" | "supplier", btn: string) => (
    <section className="card overflow-x-auto p-0">
      <div className="px-4 pt-4 pb-2"><h2 className="font-bold">{t}</h2><p className="text-sm text-gray-600">{sub}</p></div>
      <table className="data-table"><tbody>
        {!l.length && <tr><td className="py-6 text-center text-gray-600">কেউ নেই</td></tr>}
        {l.map((x) => {
          const d = Math.round((Date.parse(data.today) - Date.parse(x.last)) / 86_400_000);
          return <tr key={x.id}><td><Link href={`/reports/ledger?type=${kind}&id=${x.id}&from=2000-01-01`} className="font-medium text-brand hover:underline">{x.name}</Link><div className="text-sm text-gray-600">{x.phone}</div>{d >= 45 && <span className="text-sm text-orange-800">{num(d)} দিন কোনো লেনদেন নেই, {kind === "customer" ? "মাল বা কাজ দেওয়া বাকি কি না দেখুন" : "মাল বা কাজ পেয়েছেন কি না দেখুন"}</span>}</td><td className="text-right font-semibold whitespace-nowrap tabular-nums">{tk(x.amount)}</td><td className="no-print"><div className="flex items-center justify-end gap-1.5"><Ledger href={`/reports/ledger?type=${kind}&id=${x.id}&from=2000-01-01`} name={x.name} /><Link href={kind === "customer" ? "/sales/new" : "/purchases/new"} className="btn-outline whitespace-nowrap">{btn}</Link></div></td></tr>;
        })}
      </tbody>{l.length > 0 && <tfoot><tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2"><td>মোট</td><td className="text-right whitespace-nowrap tabular-nums">{tk(sum(l, (x) => x.amount))}</td><td className="no-print" /></tr></tfoot>}</table>
    </section>
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-700">আগে দেওয়া-নেওয়া টাকা। পরের বিল করলেই এখান থেকে নিজে কাটা যাবে, তাই কারও বাকি আর অগ্রিম একসাথে থাকে না। কর্মচারীর অগ্রিম "ঋণ ও জামানত" ট্যাবে।</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {box("যাদের টাকা আপনার কাছে জমা", "কাস্টমার আগে টাকা দিয়েছেন। মাল বা কাজ দেওয়া বাকি।", data.advIn, "customer", "বিক্রি লিখুন")}
        {box("যাদের কাছে আপনার টাকা জমা", "সাপ্লায়ার, প্রেস বা বাঁধাইখানাকে আগে দিয়েছেন। মাল বা কাজ পাওয়া বাকি।", data.advOut, "supplier", "ক্রয় লিখুন")}
      </div>
    </div>
  );
}

function Loans({ given, taken, unsure, data, can, talk }: { given: LoanRow[]; taken: LoanRow[]; unsure: LoanRow[]; data: Data; can: Can; talk: (p: Party) => void }) {
  const router = useRouter();
  const [add, setAdd] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const mark = (id: number, t: string) => t && start(async () => { const r = await setLoanType(id, t).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" })); setErr(r.ok ? "" : r.error); if (r.ok) router.refresh(); });
  const row = (l: LoanRow) => {
    const p = data.loanParties.find((x) => x.id === l.id), f = p && lastPromise(p), s = f ? stateOf(f, data.today) : "none";
    return (
      <div key={l.id} data-loan={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-100 py-2.5">
        <div className="min-w-40 flex-1"><Link href={`/reports/ledger?account=${l.id}&from=2000-01-01`} className="font-medium text-brand hover:underline">{l.name}</Link><div className="text-sm text-gray-600">{[l.phone, l.customer && `কাস্টমার: ${l.customer}`, l.last && `শেষ লেনদেন ${day(l.last)}`].filter(Boolean).join(" · ")}</div>{l.general && Math.abs(l.balance) > 0.004 && <span className="text-sm text-orange-800">কার টাকা, নাম নেই। লেজার খুলে লেনদেন দেখুন।</span>}{f && s !== "kept" && s !== "none" && <span className={`text-sm ${s === "broken" ? "text-orange-800" : "text-green-800"}`}>{day(f.promise)} দেওয়ার কথা{s === "broken" && " ছিল"}</span>}{l.balance < -0.004 && <span className="text-sm text-red-700">{l.given ? "যত দিয়েছেন তার বেশি ফেরত লেখা" : "যত নিয়েছেন তার বেশি শোধ লেখা"}</span>}</div>
        <b className="whitespace-nowrap tabular-nums">{l.balance < 0 ? `(${tk(-l.balance)})` : tk(l.balance)}</b>
        <Ledger href={`/reports/ledger?account=${l.id}&from=2000-01-01`} name={l.name} />
        {can.money && <div className="no-print flex gap-1.5">{p && can.write && <button type="button" className="btn-outline" onClick={() => talk(p)}>📞 কথা লিখুন</button>}<Link href={`/loans/new?kind=${l.given ? "loan_give" : "loan_take"}&ctr=${l.id}`} className="btn-outline">{l.given ? "আরও দিন" : "আরও নিন"}</Link>{l.balance > 0.004 && <Link href={`/loans/new?kind=${l.given ? "loan_collect" : "loan_repay"}&ctr=${l.id}`} className="btn-primary">{l.given ? "ফেরত নিন" : "শোধ করুন"}</Link>}</div>}
      </div>
    );
  };
  const group = (t: string, sub: string, l: LoanRow[]) => l.length > 0 && <section key={t} className="card"><div className="flex items-baseline justify-between gap-3 pb-2"><div><h2 className="font-bold">{t}</h2><p className="text-sm text-gray-600">{sub}</p></div><b className="whitespace-nowrap tabular-nums">{tk(sum(l, (x) => x.balance))}</b></div>{l.map(row)}</section>;
  const by = (t: LoanType) => given.filter((l) => !l.general && l.type === t);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3"><p className="mr-auto text-sm text-gray-700">টাকার বদলে টাকা ফেরত হয় এমন সব এখানে। বইয়ের বিলের সাথে এগুলো কাটা যায় না।</p>{can.account && <button type="button" className="btn-primary no-print" onClick={() => setAdd(!add)}>+ নতুন নামে ঋণ বা অগ্রিম</button>}</div>
      {add && <AddPerson data={data} done={() => setAdd(false)} />}
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      {unsure.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h2 className="font-bold text-amber-950">এগুলো কি ঋণ, নাকি অন্য সম্পদ?</h2><p className="text-sm text-amber-950">হিসাবের খাত থেকে খোলা, তাই সিস্টেম জানে না। একবার বলে দিন। না বলা পর্যন্ত উপরের মোটে ধরা হয়নি।</p>
          {unsure.map((l) => <div key={l.id} data-unsure={l.id} className="mt-2 flex flex-wrap items-center gap-3 border-t border-amber-200 pt-2"><span className="min-w-40 flex-1 font-medium">{l.name}</span><b className="tabular-nums">{tk(l.balance)}</b>{can.edit && <select disabled={busy} defaultValue="" onChange={(e) => mark(l.id, e.target.value)} className="input w-auto bg-white" aria-label={`${l.name} কোন ধরনের`}><option value="">বাছুন</option>{Object.entries(LOAN_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</div>)}
        </section>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">{group("ধার দিয়েছেন", "টাকায় ফেরত পাবেন", by("loan"))}{group("কর্মচারীর অগ্রিম", "বেতন থেকে কাটা যাবে", by("staff"))}{group("জামানত", "চুক্তি শেষে ফেরত পাবেন", by("deposit"))}{group("নাম ছাড়া দেওয়া", "সাধারণ খাতে লেখা", given.filter((l) => l.general && Math.abs(l.balance) > 0.004))}{!given.some((l) => !l.general || Math.abs(l.balance) > 0.004) && <p className="card text-gray-700">কাউকে ধার বা অগ্রিম দেওয়া নেই।</p>}</div>
        <div className="space-y-4">{group("ধার নিয়েছেন", "আপনাকে শোধ করতে হবে", taken.filter((l) => !l.general || Math.abs(l.balance) > 0.004))}{!taken.some((l) => !l.general || Math.abs(l.balance) > 0.004) && <p className="card text-gray-700">কারও কাছ থেকে ধার নেওয়া নেই।</p>}</div>
      </div>
    </div>
  );
}

function AddPerson({ data, done }: { data: Data; done: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ given: true, type: "loan", name: "", phone: "", customerId: "" });
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const people = useMemo(() => [...data.due, ...data.advIn].map((x) => ({ id: x.id, name: x.phone ? `${x.name} (${x.phone})` : x.name })), [data]);
  return (
    <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); go(async () => { const r = await addLoanPerson(f).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" })); if (!r.ok) return setErr(r.error); done(); router.push(`/loans/new?kind=${f.given ? "loan_give" : "loan_take"}&ctr=${r.id}`); }); }}>
      <div className="flex flex-wrap gap-2">{([[true, "loan", "ধার দিচ্ছি"], [true, "staff", "কর্মচারীকে অগ্রিম"], [true, "deposit", "জামানত দিচ্ছি"], [false, "loan", "ধার নিচ্ছি"]] as const).map(([g, t, n]) => <button key={n} type="button" aria-pressed={f.given === g && f.type === t} onClick={() => setF({ ...f, given: g, type: t })} className={`min-h-11 rounded-lg border px-4 py-2 font-medium ${f.given === g && f.type === t ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300 bg-white"}`}>{n}</button>)}</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">নাম</span><input autoFocus name="lname" value={f.name} maxLength={140} onChange={(e) => setF({ ...f, name: e.target.value })} className="input" /></label>
        <label><span className="label">মোবাইল</span><input name="lphone" inputMode="tel" value={f.phone} maxLength={50} onChange={(e) => setF({ ...f, phone: e.target.value })} className="input" /></label>
        {f.given && f.type === "loan" && <div><span className="label">তিনি কি কাস্টমারও? (থাকলে)</span><SearchSelect name="lcust" placeholder="নাম বাছুন" options={people} value={f.customerId} onChange={(v) => setF({ ...f, customerId: v })} typeToSearch /></div>}
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2"><button disabled={busy} className="btn-primary px-5 py-2">{busy ? "হচ্ছে…" : "পরের ধাপ: কত টাকা"}</button><button type="button" className="btn-outline" onClick={done}>বাতিল</button></div>
    </form>
  );
}

/** কথা হলো: কবে কত দেবেন */
function Talk({ p, today, close }: { p: Party; today: string; close: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState({ date: "", amount: "", note: "" });
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, end = true) => go(async () => { const r = await fn().catch(() => ({ ok: false, error: "সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।" })); if (!r.ok) return setErr(r.error ?? ""); if (end) close(); router.refresh(); });
  return (
    <dialog ref={ref} onClose={close} aria-label={`${p.name}: কথা হয়েছে`} className="m-auto max-h-[94dvh] w-[min(480px,calc(100vw-20px))] overflow-y-auto rounded-xl bg-white p-5 text-gray-900 shadow-2xl backdrop:bg-gray-900/60">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => addFollow({ kind: p.kind, id: p.id, ...f })); }}>
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{p.name}</h2><p className="text-sm text-gray-600">বাকি {tk(p.balance)}</p></div><button type="button" aria-label="বন্ধ করুন" onClick={close} className="grid h-10 w-10 place-items-center rounded-lg text-2xl leading-none text-gray-600 hover:bg-gray-100">×</button></div>
        <div><span className="label">কবে দেবেন বলেছেন</span><div className="mb-2 flex flex-wrap gap-1.5">{([[1, "কাল"], [3, "৩ দিন পরে"], [7, "৭ দিন পরে"], [15, "১৫ দিন পরে"], [30, "১ মাস পরে"]] as const).map(([n, t]) => <button key={n} type="button" aria-pressed={f.date === plus(n)} onClick={() => setF({ ...f, date: plus(n) })} className={`min-h-9 rounded-full border px-3 py-1 text-sm ${f.date === plus(n) ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300"}`}>{t}</button>)}</div><input type="date" name="pdate" min={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="input" aria-label="কবে দেবেন" /></div>
        {f.date && <label className="block"><span className="label">কত দেবেন (ফাঁকা রাখলে যেকোনো অঙ্ক)</span><input name="pamt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="input" /></label>}
        <label className="block"><span className="label">কী কথা হলো</span><input name="pnote" value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} className="input" placeholder="যেমন: ঈদের পরে দেবেন" /></label>
        {!f.date && <p className="text-sm text-gray-600">তারিখ না দিলে শুধু "কথা হয়েছে" লেখা থাকবে, ৭ দিন পরে আবার মনে করাবে।</p>}
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        <button disabled={busy} className="btn-primary w-full justify-center py-2.5 text-center">{busy ? "সেভ হচ্ছে…" : "সেভ করুন"}</button>
      </form>
      {p.follows.length > 0 && <div className="mt-4 border-t border-gray-200 pt-3"><h3 className="text-sm font-bold">আগের কথা</h3><ul className="divide-y divide-gray-100">{p.follows.slice(0, 8).map((x) => { const s = stateOf(x, today); return <li key={x.id} className="flex items-start justify-between gap-3 py-2 text-sm"><span><span className="text-gray-600">{day(x.date)}{x.by && `, ${x.by}`}</span><span className="block">{x.promise ? `${day(x.promise)} ${x.amount ? `${tk(x.amount)} ` : ""}দেবেন বলেছেন` : "কথা হয়েছে"}{x.note && `। ${x.note}`}</span>{s === "kept" && <span className="text-green-800">টাকা এসেছে</span>}{s === "broken" && <span className="text-orange-800">{x.paid > 0 ? `এসেছে ${tk(x.paid)}` : "আসেনি"}</span>}</span><button type="button" disabled={busy} onClick={() => run(() => dropFollow(x.id))} className="text-red-700 hover:underline">মুছুন</button></li>; })}</ul></div>}
    </dialog>
  );
}
