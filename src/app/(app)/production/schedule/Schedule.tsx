"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { num } from "@/lib/production-calc";
import { fixLate, plan, type Caps, type Slot, type Task } from "@/lib/press-calc";
import { saveCaps, setDue } from "../press-actions";

const day = (d: string) => new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function Schedule({ tasks, init, today, canEdit }: { tasks: Task[]; init: Caps; today: string; canEdit: boolean }) {
  const router = useRouter();
  const [c, setC] = useState(init);
  const [saved, setSaved] = useState(JSON.stringify(init));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, go] = useTransition();
  const p = useMemo(() => plan(tasks, c, today), [tasks, c, today]);
  const late = p.slots.filter((s) => s.late > 0);
  const fix = useMemo(() => (late.length ? fixLate(tasks, c, today) : null), [late.length, tasks, c, today]);
  const run = (f: () => Promise<{ ok: boolean; error?: string }>, ok = "") =>
    go(async () => {
      try {
        const r = await f();
        setMsg(r.ok ? (ok ? { ok: true, t: ok } : null) : { ok: false, t: r.error ?? "" });
        if (r.ok) router.refresh();
      } catch {
        setMsg({ ok: false, t: "সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।" });
      }
    });
  if (!tasks.length) return <p className="card text-gray-700">এখন কোনো কাজ বাকি নেই। <Link href="/production/new" className="text-brand underline">নতুন অর্ডার</Link> দিলে এখানে আসবে।</p>;
  const n = p.days.length;
  const bar = (s: Slot, k: "press" | "bind", row: number) => {
    const r = s[k];
    if (!r) return null;
    const bad = k === "bind" && s.late > 0;
    return <Link key={`${k}${s.t.id}`} href={`/production/${s.t.id}`} title={s.t.title} style={{ left: `${(r[0] / n) * 100}%`, width: `${((r[1] - r[0]) / n) * 100}%`, top: row * 38 + 3 }} className={`absolute h-8 overflow-hidden rounded-md px-2 py-1 text-sm text-ellipsis whitespace-nowrap ${bad ? "bg-orange-500 text-gray-950" : "bg-[#0b2350] text-white"}`}>{s.t.title}</Link>;
  };
  const range = (k: "press" | "bind" | "mid", label: string, min: number, max: number, step: number) => (
    <label className="block"><span className="label">{label}</span><input type="range" name={k} min={min} max={Math.max(max, init[k])} step={step} value={c[k]} onChange={(e) => setC({ ...c, [k]: Number(e.target.value) })} className="h-9 w-full accent-orange-500" /></label>
  );
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {range("press", `প্রেসে দিনে ${num(c.press)} ফর্মা ছাপা`, 1000, 40_000, 500)}
          {range("bind", `বাঁধাই দিনে ${num(c.bind)} বই`, 100, 5000, 50)}
          {range("mid", `ভাঁজ, সেলাই, লেমিনেশনে ${num(c.mid)} দিন`, 0, 10, 1)}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={c.fri} onChange={(e) => setC({ ...c, fri: e.target.checked })} className="h-5 w-5" /> শুক্রবার কাজ বন্ধ</label>
          {canEdit && JSON.stringify(c) !== saved && <><button type="button" disabled={busy} className="btn-primary" onClick={() => run(async () => { const r = await saveCaps(c); if (r.ok) setSaved(JSON.stringify(c)); return r; }, "সেভ হয়েছে")}>এই গতি সেভ করুন</button><button type="button" className="btn-outline" onClick={() => setC(JSON.parse(saved))}>আগেরটা</button></>}
          {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm font-medium ${msg.ok ? "text-green-800" : "text-red-700"}`}>{msg.t}</p>}
        </div>
      </div>
      {late.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-orange-50 p-3 text-orange-950">
          <p>{num(late.length)}টা কাজে দেরি হবে। {fix ? `${[fix.press && `ছাপা দিনে ${num(fix.press)} ফর্মা`, fix.bind && `বাঁধাই দিনে ${num(fix.bind)} বই`].filter(Boolean).join(" আর ")} হলে সব সময়ে হবে।` : "গতি বাড়িয়েও সব সময়ে হবে না। জরুরিটা আগে আনুন, বা গ্রাহককে নতুন তারিখ দিন।"}</p>
          {fix && <button type="button" className="btn-outline bg-white" onClick={() => setC({ ...c, ...fix })}>করে দেখুন</button>}
        </div>
      ) : <p className="rounded-xl bg-green-50 p-3 text-green-900">{tasks.some((t) => t.due) ? "যেগুলোর তারিখ দেওয়া আছে, সব সময়ে শেষ হবে।" : "নিচে প্রতিটা কাজ কবে দিতে হবে লিখুন, তাহলে দেরি হবে কি না দেখাবে।"}</p>}
      <div className="card overflow-x-auto">
        <div style={{ minWidth: Math.max(640, n * 46 + 100) }}>
          <div className="grid grid-cols-[90px_1fr] pb-1"><span /><div className="flex text-xs text-gray-600">{p.days.map((d, i) => <span key={d} className="flex-1 whitespace-nowrap">{i % (n > 24 ? 4 : 2) ? "" : day(d)}</span>)}</div></div>
          {([["press", "প্রেস"], ["bind", "বাঁধাই"]] as const).map(([k, t]) => {
            const l = p.slots.filter((s) => s[k]);
            return <div key={k} className="grid grid-cols-[90px_1fr] items-center border-t border-gray-200 py-2"><b>{t}</b><div className="relative" style={{ height: Math.max(1, l.length) * 38, backgroundImage: `repeating-linear-gradient(90deg,#e5e7eb 0 1px,transparent 1px ${100 / n}%)` }}>{l.length ? l.map((s, i) => bar(s, k, i)) : <span className="text-sm text-gray-600">কিছু বাকি নেই</span>}</div></div>;
          })}
        </div>
      </div>
      <div className="card divide-y divide-gray-100 p-0">
        {p.slots.map((s) => (
          <div key={s.t.id} data-task={s.t.id} className="grid grid-cols-2 items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1.6fr)_170px_110px_130px_110px]">
            <div className="col-span-2 md:col-span-1"><Link href={`/production/${s.t.id}`} className="font-semibold hover:underline">{s.t.title}</Link><div className="text-sm text-gray-600">{[s.t.who, s.t.press > 0 ? `ছাপা বাকি ${num(Math.round(s.t.press))} ফর্মা` : "", s.t.bind > 0 ? `বাঁধাই বাকি ${num(s.t.bind)}` : s.t.ready ? `${num(s.t.ready)}টা দেওয়া বাকি` : ""].filter(Boolean).join(" · ")}</div></div>
            <label><span className="label">কবে দিতে হবে</span><input type="date" disabled={!canEdit || busy} defaultValue={s.t.due ?? ""} key={s.t.due ?? "x"} onChange={(e) => { const v = e.target.value; if (v === (s.t.due ?? "") || (v && v < "2020")) return; run(() => setDue(s.t.id, { due: v })); }} className="input" aria-label={`${s.t.title} কবে দিতে হবে`} /></label>
            <div><span className="label">শেষ হবে</span><span className="font-medium">{day(s.end)}</span></div>
            <div className={s.late ? "font-semibold text-orange-800" : s.t.due ? "font-medium text-green-800" : "text-gray-600"}>{s.late ? `${num(s.late)} দিন দেরি` : s.t.due ? "সময়ে হবে" : "তারিখ নেই"}</div>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={!canEdit || busy} checked={s.t.rush} onChange={(e) => { const v = e.target.checked; run(() => setDue(s.t.id, { rush: v })); }} className="h-5 w-5" /> জরুরি</label>
          </div>
        ))}
      </div>
    </div>
  );
}
