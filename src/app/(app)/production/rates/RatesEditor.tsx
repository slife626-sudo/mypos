"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { num } from "@/lib/production-calc";
import { BASIS, COMMON_RATES, RATE_STEPS, qn, type QBasis, type QPlace, type QRate, type QStep } from "@/lib/quote-calc";
import { saveRates } from "./actions";

type Row = Omit<QRate, "id"> & { id: number | null; key: string };
const asRows = (l: QRate[]): Row[] => l.map((r) => ({ ...r, key: `r${r.id}` }));
const sig = (l: Row[]) => JSON.stringify(l.map(({ key: _k, ...r }) => r));

/** সব দর এক পাতায়: ঘরেই বদলানো, শেষে একবার সেভ */
export function RatesEditor({ init }: { init: QRate[] }) {
  const [rows, setRows] = useState<Row[]>(asRows(init));
  const [base, setBase] = useState(() => sig(asRows(init)));
  const [removed, setRemoved] = useState<number[]>([]);
  const [q, setQ] = useState("");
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
  const add = (step: QStep) => {
    const key = `n${n.current++}`;
    focus.current = key;
    setMsg(null);
    setQ("");
    setRows((l) => [...l, { id: null, key, name: "", step, place: "any", basis: RATE_STEPS.find((s) => s.step === step)!.basis, rate: "", per: "", waste: "" }]);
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

      {RATE_STEPS.map(({ step, title, places }) => {
        const list = rows.filter((r) => r.step === step && hit(r));
        return (
          <section key={step} aria-label={title} className="card p-4">
            <h2 className="mb-1 font-bold">{title}</h2>
            {list.length > 0 && (
              <div className={`hidden gap-2 pb-1 text-sm text-gray-600 lg:grid ${places ? "lg:grid-cols-[minmax(0,1.6fr)_150px_minmax(0,1.1fr)_120px_230px_36px]" : "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_120px_230px_36px]"}`}>
                <span>নাম</span>{places && <span>কোথায় লাগে</span>}<span>হিসাব কীভাবে</span><span className="text-right">দর (টাকা)</span><span /><span />
              </div>
            )}
            {list.map((r) => (
              <div key={r.key} data-rate={r.name} className={`grid grid-cols-2 items-center gap-2 border-t border-gray-100 py-2.5 ${places ? "lg:grid-cols-[minmax(0,1.6fr)_150px_minmax(0,1.1fr)_120px_230px_36px]" : "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_120px_230px_36px]"}`}>
                <input value={r.name} maxLength={60} autoFocus={focus.current === r.key} onChange={(e) => up(r.key, { name: e.target.value })} className="input col-span-2 lg:col-span-1" placeholder="নাম লিখুন" aria-label={`${title}: নাম`} />
                {places && (
                  <select value={r.place} onChange={(e) => up(r.key, { place: e.target.value as QPlace })} className="input" aria-label={`${r.name} কোথায় লাগে`}>
                    <option value="any">দুটোতেই</option><option value="inner">শুধু ভিতরে</option><option value="cover">শুধু কভারে</option>
                  </select>
                )}
                <select value={r.basis} onChange={(e) => up(r.key, { basis: e.target.value as QBasis })} className={`input ${places ? "" : "col-span-2 lg:col-span-1"}`} aria-label={`${r.name} হিসাব কীভাবে`}>
                  {(Object.keys(BASIS) as QBasis[]).map((b) => <option key={b} value={b}>{BASIS[b]}</option>)}
                </select>
                <input inputMode="decimal" value={r.rate} onChange={(e) => up(r.key, { rate: e.target.value })} className={`input text-right tabular-nums ${r.name.trim() && !qn(r.rate) ? "border-amber-400" : ""}`} placeholder={r.basis === "ream" ? "রিমের দাম" : "দর"} aria-label={`${r.name} দর`} />
                {r.basis === "ream" ? (
                  <span className="col-span-2 flex items-center gap-1.5 text-sm whitespace-nowrap text-gray-700 lg:col-span-1">
                    <input inputMode="decimal" value={r.per} onChange={(e) => up(r.key, { per: e.target.value })} className="input w-14 px-1 text-center" placeholder="—" title="এক শিটে কয়টা। বইয়ের ভিতরের কাগজে ফাঁকা রাখুন" aria-label={`${r.name} এক শিটে কয়টা`} />টা/শিট
                    <input inputMode="decimal" value={r.waste} onChange={(e) => up(r.key, { waste: e.target.value })} className="input w-12 px-1 text-center" placeholder="0" title="নষ্ট ধরুন %" aria-label={`${r.name} নষ্ট শতাংশ`} />% নষ্ট
                  </span>
                ) : <span className="hidden lg:block" />}
                <button type="button" aria-label={`${r.name} বাদ দিন`} onClick={() => { setMsg(null); if (r.id) setRemoved((x) => [...x, r.id!]); setRows((l) => l.filter((x) => x.key !== r.key)); }} className={`${r.basis === "ream" ? "col-start-2 row-start-3" : "col-start-2"} grid h-9 w-9 place-items-center justify-self-end rounded text-xl text-gray-500 hover:bg-red-50 hover:text-red-700 lg:col-start-auto lg:row-start-auto`}>×</button>
              </div>
            ))}
            {!list.length && q.trim() && <p className="py-1 text-sm text-gray-600">এই নামে কিছু নেই</p>}
            <button type="button" onClick={() => add(step)} className="mt-2 rounded-full border border-dashed border-gray-400 px-3 py-1 text-sm hover:border-brand hover:text-brand">+ {title} যোগ করুন</button>
          </section>
        );
      })}

      <div className="sticky bottom-20 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-lg md:bottom-3">
        <button type="button" disabled={busy || !dirty} onClick={save} className="btn-primary px-5 py-2.5 disabled:opacity-50">{busy ? "সেভ হচ্ছে…" : dirty ? "সব সেভ করুন" : "সেভ করা আছে"}</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm font-medium ${msg.ok ? "text-green-800" : "text-red-700"}`}>{msg.text}</p>}
        {!msg && blank > 0 && <p className="text-sm text-amber-900">{num(blank)}টার দর এখনো লেখা হয়নি</p>}
      </div>
    </div>
  );
}
