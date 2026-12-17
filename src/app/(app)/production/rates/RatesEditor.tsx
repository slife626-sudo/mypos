"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { num } from "@/lib/production-calc";
import { BASIS, COMMON_RATES, RATE_STEPS, SHEETS, UNIT, qn, type QBasis, type QPlace, type QRate, type QStep } from "@/lib/quote-calc";
import { saveRates } from "./actions";

type Row = Omit<QRate, "id"> & { id: number | null; key: string };
const asRows = (l: QRate[]): Row[] => l.map((r) => ({ ...r, key: `r${r.id}` }));
const sig = (l: Row[]) => JSON.stringify(l.map(({ key: _k, ...r }) => r));

const ADD: Record<QStep, { t: string; place: QPlace; basis: QBasis }[]> = {
  paper: [{ t: "কাগজ", place: "any", basis: "ream" }, { t: "কভারের কাগজ", place: "cover", basis: "ream" }],
  plate: [{ t: "ভিতরের প্লেট", place: "inner", basis: "forma" }, { t: "কভার / রঙিন প্লেট", place: "cover", basis: "once" }],
  print: [{ t: "ভিতরের ছাপা", place: "inner", basis: "formak" }, { t: "কভার / রঙিন ছাপা", place: "cover", basis: "k" }],
  work: [{ t: "কভারের কাজ", place: "cover", basis: "copy" }, { t: "ভিতরের কাজ", place: "inner", basis: "copy" }, { t: "ফর্মা ধরে কাজ", place: "inner", basis: "formak" }],
  bind: [{ t: "বাঁধাই", place: "any", basis: "copy" }],
  other: [{ t: "অন্য খরচ", place: "any", basis: "once" }],
};

/** সব দর এক পাতায়: ঘরেই বদলানো, শেষে একবার সেভ */
export function RatesEditor({ init }: { init: QRate[] }) {
  const [rows, setRows] = useState<Row[]>(asRows(init));
  const [base, setBase] = useState(() => sig(asRows(init)));
  const [removed, setRemoved] = useState<number[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, go] = useTransition();
  const n = useRef(0);
  const focus = useRef("");
  const dirty = removed.length > 0 || sig(rows) !== base;

  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [dirty]);

  const up = (key: string, p: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const add = (step: QStep, place: QPlace, basis: QBasis) => {
    const key = `n${n.current++}`;
    focus.current = key;
    setMsg(null);
    setQ("");
    setRows((l) => [...l, { id: null, key, name: "", step, place, basis, rate: "", per: "", waste: "", sheet: SHEETS[0] }]);
  };
  const common = () => {
    setMsg(null);
    setRows((l) => [...l, ...COMMON_RATES.filter((c) => !l.some((r) => r.step === c.step && r.name === c.name)).map((c) => ({ ...c, id: null, key: `n${n.current++}` }))]);
  };
  const save = () => {
    setMsg(null);
    go(async () => {
      try {
        const r = await saveRates({ rows: rows.filter((x) => x.id || x.name.trim()).map(({ key: _k, ...x }) => x), removed });
        if (!r.ok) return setMsg({ ok: false, text: r.error });
        const next = asRows(r.rates);
        setRows(next);
        setBase(sig(next));
        setRemoved([]);
        setMsg({ ok: true, text: `সেভ হয়েছে। তালিকায় এখন ${num(next.length)}টা আইটেম।` });
      } catch {
        setMsg({ ok: false, text: "সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।" });
      }
    });
  };
  const blank = rows.filter((r) => r.name.trim() && !qn(r.rate)).length;
  const hit = (r: Row) => !q.trim() || !r.name || r.name.toLowerCase().includes(q.trim().toLowerCase());

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <label className="min-w-52 flex-1"><span className="label">খুঁজুন</span><input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="যেমন অফসেট, লেমিনেশন" /></label>
        <button type="button" onClick={common} className="btn-outline py-2">প্রচলিত নামগুলো বসান</button>
      </div>
      {!rows.length && <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">তালিকা এখন ফাঁকা। "প্রচলিত নামগুলো বসান" চাপলে কাগজ, লেমিনেশন, বাঁধাইয়ের সাধারণ নামগুলো আসবে। তারপর শুধু নিজের দর বসান, যেগুলো লাগে না বাদ দিন।</p>}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {RATE_STEPS.map(({ step, title }) => {
          const list = rows.filter((r) => r.step === step && hit(r));
          return (
            <section key={step} aria-label={title} className="card p-4">
              <h2 className="mb-1 font-bold">{title}</h2>
              {list.map((r) => {
                const more = open === r.key;
                return (
                  <div key={r.key} data-rate={r.name} className="border-t border-gray-100 py-2">
                    <div className={`grid items-center gap-2 ${step === "paper" ? "grid-cols-[minmax(0,1fr)_84px_36px_36px] sm:grid-cols-[minmax(0,1fr)_104px_100px_84px_36px_36px]" : "grid-cols-[minmax(0,1fr)_84px_36px_36px] sm:grid-cols-[minmax(0,1fr)_100px_92px_36px_36px]"}`}>
                      <input value={r.name} maxLength={60} autoFocus={focus.current === r.key} onChange={(e) => up(r.key, { name: e.target.value })} className={`input ${step === "paper" ? "col-span-4 sm:col-span-1" : "col-span-4 sm:col-span-1"}`} placeholder="নাম লিখুন" aria-label={`${title}: নাম`} />
                      {step === "paper" && (
                        <select value={r.sheet} onChange={(e) => up(r.key, { sheet: e.target.value })} className="input px-2" aria-label={`${r.name} শিটের মাপ`} title="কাগজের শিট, ইঞ্চিতে">
                          {[...new Set([...SHEETS, r.sheet])].map((x) => <option key={x} value={x}>{x.replace("x", " × ")}</option>)}
                        </select>
                      )}
                      {step !== "paper" && <span className="text-sm text-gray-700 sm:order-1">{UNIT[r.basis]}</span>}
                      <input inputMode="decimal" value={r.rate} onChange={(e) => up(r.key, { rate: e.target.value })} className={`input px-2 text-right tabular-nums ${r.name.trim() && !qn(r.rate) ? "border-amber-400" : ""}`} placeholder="দর" aria-label={`${r.name} দর`} />
                      {step === "paper" && <span className="hidden text-sm text-gray-700 sm:block">{UNIT[r.basis]}</span>}
                      <button type="button" aria-expanded={more} aria-label={`${r.name} আরও অপশন`} title="আরও অপশন" onClick={() => setOpen(more ? "" : r.key)} className={`grid h-9 w-9 place-items-center rounded text-xl sm:order-2 ${more ? "bg-gray-100" : "text-gray-500 hover:bg-gray-100"}`}>⋯</button>
                      <button type="button" aria-label={`${r.name} বাদ দিন`} onClick={() => { setMsg(null); if (r.id) setRemoved((x) => [...x, r.id!]); setRows((l) => l.filter((x) => x.key !== r.key)); }} className="grid h-9 w-9 place-items-center rounded text-xl text-gray-500 hover:bg-red-50 hover:text-red-700 sm:order-2">×</button>
                    </div>
                    {more && (
                      <div className="mt-2 grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 sm:grid-cols-3">
                        <label><span className="label">দর কীসে ধরা</span><select value={r.basis} onChange={(e) => up(r.key, { basis: e.target.value as QBasis })} className="input" aria-label={`${r.name} হিসাব কীভাবে`}>{(Object.keys(BASIS) as QBasis[]).map((b) => <option key={b} value={b}>{BASIS[b]}</option>)}</select></label>
                        {step !== "bind" && step !== "other" && <label><span className="label">কোথায় লাগে</span><select value={r.place} onChange={(e) => up(r.key, { place: e.target.value as QPlace })} className="input" aria-label={`${r.name} কোথায় লাগে`}><option value="any">সব জায়গায়</option><option value="inner">বইয়ের ভিতরে</option><option value="cover">কভারে</option></select></label>}
                        {r.basis === "ream" && <label><span className="label">ছাপায় নষ্ট ধরুন (%)</span><input inputMode="decimal" value={r.waste} onChange={(e) => up(r.key, { waste: e.target.value })} className="input" placeholder="0" aria-label={`${r.name} নষ্ট শতাংশ`} /></label>}
                      </div>
                    )}
                  </div>
                );
              })}
              {!list.length && q.trim() && <p className="py-1 text-sm text-gray-600">এই নামে কিছু নেই</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">{ADD[step].map((a) => <button key={a.t} type="button" onClick={() => add(step, a.place, a.basis)} className="min-h-9 rounded-full border border-dashed border-gray-400 px-3 py-1 text-sm hover:border-brand hover:text-brand">+ {a.t}</button>)}</div>
            </section>
          );
        })}
      </div>

      <div className="sticky bottom-20 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-lg md:bottom-3">
        <button type="button" disabled={busy || !dirty} onClick={save} className="btn-primary px-5 py-2.5 disabled:opacity-50">{busy ? "সেভ হচ্ছে…" : dirty ? "সব সেভ করুন" : "সেভ করা আছে"}</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm font-medium ${msg.ok ? "text-green-800" : "text-red-700"}`}>{msg.text}</p>}
        {!msg && blank > 0 && <p className="text-sm text-amber-900">{num(blank)}টার দর এখনো লেখা হয়নি</p>}
      </div>
    </div>
  );
}
