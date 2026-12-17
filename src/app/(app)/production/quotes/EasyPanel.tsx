"use client";

import { useState } from "react";
import { money, num } from "@/lib/production-calc";
import { COMMON_RATES, UNIT, applyRate, choices, costAt, coverWidth, fitLines, layFor, lineCost, lineInfo, qn, rateAt, shownName, spineMm, tooBig, type QBase, type QGeo, type QLane, type QLine, type QRate, type QStep } from "@/lib/quote-calc";

const chip = (on: boolean) => `min-h-10 rounded-full border px-3.5 py-1.5 text-sm ${on ? "border-[#0b2350] bg-[#0b2350] font-medium text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`;
const same = (l: QLine, r: QRate) => (r.id > 0 && l.rid === r.id) || (!l.rid && l.name === r.name) || l.name === r.name;
const blank = (lane: QLane, step: QStep): QLine => ({ lane, step, name: "", basis: "copy", rate: "", per: "", waste: "", on: true });

/** সহজ হিসাব: কোনটা লাগবে শুধু বাছা; ফর্মা, রিম ও শিট নিজে বের হয় */
export function EasyPanel({ base, geo, rates, set, plates, canKeep, onKeep, busy, locked }: { base: QBase; geo: QGeo; rates: QRate[]; set: (f: (l: QLine[]) => QLine[]) => void; plates: string[]; canKeep: boolean; onKeep: () => void; busy: boolean; locked: boolean }) {
  const { lines, shape, pages, formaPages } = base;
  const book = shape === "book";
  const fm = pages > 0 ? Math.ceil(pages / formaPages) : 0;
  const at = (lane: QLane, step: QStep) => {
    const on = lines.findIndex((l) => l.lane === lane && l.step === step && l.on);
    return on >= 0 ? on : lines.findIndex((l) => l.lane === lane && l.step === step);
  };
  const opts = (lane: QLane, step: QStep) => choices({ lane, step }, rates, shape);

  const pick = (lane: QLane, step: QStep, label: string, none = false) => {
    const i = at(lane, step), l = lines[i], list = opts(lane, step);
    const k = l?.on && l.name ? list.findIndex((r) => same(l, r)) : -1;
    const value = !l?.on || !l.name ? "" : k >= 0 ? String(k) : "now";
    return (
      <label className="block">
        <span className="label">{label}</span>
        <select
          className="input"
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "now") return;
            set((all) => {
              if (v === "") return all.map((x) => (x.lane === lane && x.step === step ? { ...x, on: false } : x));
              const next = { ...applyRate(l ?? blank(lane, step), list[Number(v)]), on: true };
              return i < 0 ? [...all, next] : all.map((x, n) => (n === i ? next : x));
            });
          }}
        >
          {(none || value === "") && <option value="">{none ? "লাগবে না" : "বাছুন"}</option>}
          {value === "now" && <option value="now">{shownName(l.name, shape)}</option>}
          {list.map((r, n) => <option key={r.id} value={n}>{shownName(r.name, shape)}{step === "paper" ? ` (${r.sheet.replace("x", "×")})` : ""}{qn(r.rate) ? ` · ${money(qn(r.rate), Number.isInteger(qn(r.rate)) ? 0 : 2)}` : ""}</option>)}
        </select>
      </label>
    );
  };
  const chips = (lane: QLane, step: QStep, label: string) => {
    const mine = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.lane === lane && l.step === step && l.name);
    const real = rates.some((r) => r.step === step);
    const rest = (real ? opts(lane, step).filter((r) => r.id > 0) : COMMON_RATES.map((c, i) => ({ ...c, id: -i - 1 })).filter((r) => r.step === step && (lane === "final" || !book || r.place === lane))).filter((r) => !mine.some(({ l }) => same(l, r)));
    if (!mine.length && !rest.length) return null;
    return (
      <div role="group" aria-label={label}>
        <span className="label">{label}</span>
        <div className="flex flex-wrap gap-1.5">
          {mine.map(({ l, i }) => <button key={`l${i}`} type="button" aria-pressed={l.on} onClick={() => set((all) => all.map((x, n) => (n === i ? { ...x, on: !x.on } : x)))} className={chip(l.on)}>{l.on ? "✓ " : ""}{l.name}</button>)}
          {rest.map((r) => <button key={r.id} type="button" aria-pressed={false} onClick={() => set((all) => [...all, { ...applyRate(blank(lane, step), r), on: true }])} className={chip(false)}>{r.name}</button>)}
        </div>
      </div>
    );
  };

  const plateOn = lines.some((l) => l.step === "plate" && l.on), hasPlate = lines.some((l) => l.step === "plate");
  const shown = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.on && l.name && (book || l.lane !== "cover"));
  const news = shown.filter(({ l }) => qn(l.rate) > 0 && !rates.some((r) => r.step === l.step && same(l, r) && qn(r.rate) === qn(l.rate) && r.basis === l.basis)).length;

  const paper = lines.find((l) => l.lane === "inner" && l.step === "paper" && l.on);
  const lay = paper?.basis === "ream" ? layFor(paper, geo, 0) : null;
  const sp = book && pages ? spineMm(lines, pages) : 0;
  const big = tooBig(lines, geo, pages);
  // একই কাজে কম খরচের অন্য কাগজ
  const cost = costAt(base, base.qty);
  const alt = paper && lay?.up
    ? opts("inner", "paper").filter((r) => qn(r.rate) > 0 && !same(paper, r)).map((r) => {
        const ls = fitLines(lines.map((l) => (l === paper ? applyRate(l, r) : l)), geo, pages, formaPages);
        return { r, ok: !tooBig(ls, geo, pages).length, less: cost - costAt({ ...base, lines: ls }, base.qty) };
      }).filter((x) => x.ok && x.less >= 1).sort((a, b) => b.less - a.less)[0]
    : undefined;

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <h2 className="font-bold">কী কী লাগবে</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {pick("inner", "paper", book ? "ভিতরের কাগজ" : "কাগজ")}
          {pick("inner", "print", book ? "ভিতরের ছাপা" : "ছাপা")}
          {book && pick("cover", "paper", "কভারের কাগজ", true)}
          {book && pick("cover", "print", "কভার ছাপা", true)}
          {pick("final", "bind", book ? "বাঁধাই" : "শেষ কাজ", true)}
        </div>
        {chips("inner", "work", book ? "ভিতরের কাজ" : "বাড়তি কাজ")}
        {book && chips("cover", "work", "কভারের কাজ")}
        {chips("final", "other", "আর কোনো খরচ")}
        {hasPlate && (
          <label className="flex min-h-11 items-center gap-2.5">
            <input type="checkbox" checked={!plateOn} onChange={(e) => { const old = e.target.checked; set((all) => all.map((l) => (l.step === "plate" ? { ...l, on: !old } : l))); }} className="h-5 w-5" />
            <span>আগের প্লেট আছে, নতুন লাগবে না{plates.length > 0 && <span className="block text-sm text-green-800">এই বইয়ের {plates.length > 1 ? "ভিতর ও কভারের" : plates[0] === "cover" ? "কভারের" : "ভিতরের"} প্লেট আগে বানানো আছে। নষ্ট হলে টিক তুলে দিন।</span>}</span>
          </label>
        )}
      </div>

      <div className="card space-y-3">
        <div><h2 className="font-bold">খরচ কোথায় যাবে</h2><p className="text-sm text-gray-600">দর এখানে বদলালে শুধু এই হিসাবে বদলাবে।</p></div>
        <div className="divide-y divide-gray-100">
          {shown.map(({ l, i }) => (
            <div key={i} data-cost={l.name} className="grid grid-cols-[minmax(0,1fr)_88px_92px] items-center gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_110px_100px_110px]">
              <div><div className="font-medium">{shownName(l.name, shape)}</div><div className="text-sm text-gray-600 tabular-nums">{lineInfo(l, base.qty, fm)}<span className="sm:hidden"> · {UNIT[l.basis]}</span></div></div>
              <input inputMode="decimal" value={l.rate} onChange={(e) => { const rate = e.target.value; set((all) => all.map((x, n) => (n === i ? { ...x, rate } : x))); }} className={`input px-2 text-right tabular-nums ${qn(l.rate) ? "" : "border-amber-500 bg-amber-50"}`} placeholder="দর লিখুন" aria-label={`${l.name} দর`} />
              <span className="hidden text-sm text-gray-600 sm:block">{UNIT[l.basis]}</span>
              <span className="text-right font-medium whitespace-nowrap tabular-nums">{money(lineCost(l, base.qty, fm).amount)}</span>
            </div>
          ))}
        </div>
        {canKeep && !locked && news > 0 && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900"><span>{num(news)}টা দর তালিকায় নেই বা আলাদা। রেখে দিলে পরের বার নিজে আসবে।</span><button type="button" disabled={busy} onClick={onKeep} className="btn-outline bg-white">দরের তালিকায় রাখুন</button></div>}
      </div>

      <div className="card grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <h2 className="font-bold">এক শিট কাগজে যেভাবে বসবে</h2>
          {big.length > 0 && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-red-800">{big.map((l) => l.name).join(", ")}: এই শিটে এই মাপ ধরে না। অন্য কাগজ বা মাপ বাছুন।</p>}
          {lay && lay.up > 0 ? (
            <>
              <svg viewBox={`0 0 ${lay.H} ${lay.W}`} className="block w-full max-w-sm" role="img" aria-label={`এক পিঠে ${lay.up}টা বসে`}>
                <rect width={lay.H} height={lay.W} fill="#fdba8c" />
                {Array.from({ length: lay.rows }, (_, a) => Array.from({ length: lay.cols }, (_, b) => <rect key={`${a}-${b}`} x={a * lay.y + 0.15} y={b * lay.x + 0.15} width={lay.y - 0.3} height={lay.x - 0.3} rx={0.2} fill="#fff" stroke="#0b2350" strokeWidth={0.15} />))}
              </svg>
              <p className="text-sm">{lay.W} × {lay.H} ইঞ্চি শিটের এক পিঠে {num(lay.up)} {book ? "পৃষ্ঠা" : "টা"}{book && <>, মানে এক শিটে <b>{num((lay.up * 2) / formaPages)} ফর্মা</b></>}। {lay.use >= 85 ? <span className="text-green-800">কাগজের {Math.min(100, Math.round(lay.use))}% কাজে লাগছে।</span> : <span className="font-medium text-amber-800">{Math.round(100 - lay.use)}% কাটা পড়ে নষ্ট (কমলা অংশ)।</span>}</p>
            </>
          ) : !big.length && <p className="text-sm text-gray-600">{paper ? (paper.basis === "ream" ? "উপরে মাপ লিখলে এখানে দেখাবে।" : "এই কাগজের দর রিম ধরে নয়, তাই শিটের হিসাব নেই।") : "কাগজ বাছলে এখানে দেখাবে।"}</p>}
          {alt && !locked && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 p-2.5 text-sm text-blue-900"><span>{alt.r.name} নিলে খরচ {money(alt.less)} কমবে।</span><button type="button" className="btn-outline bg-white" onClick={() => set((all) => all.map((l) => (l === paper || (l.lane === "inner" && l.step === "paper" && l.on && l.name === paper!.name) ? applyRate(l, alt.r) : l)))}>বদলে দেখুন</button></div>}
        </div>
        <div className="space-y-4">
          {sp > 0 && qn(geo.w) > 0 && <div><h2 className="font-bold">ডিজাইনারকে দিন</h2><p className="text-sm">বইয়ের পুট প্রায় <b>{num(sp)} মিমি</b>, খোলা কভার চওড়া প্রায় <b>{coverWidth(geo, sp).toFixed(2)} ইঞ্চি</b>, উঁচু {geo.h} ইঞ্চি। আনুমানিক; ছাপার আগে কাগজের নমুনা মেপে নিন।</p></div>}
          <Budget base={base} />
        </div>
      </div>
    </div>
  );
}

/** "৫০ হাজার টাকা আছে": কয় কপি হবে */
function Budget({ base }: { base: QBase }) {
  const [v, setV] = useState("");
  const b = qn(v);
  let n = 0;
  if (b > 0 && costAt(base, base.qty) > 0) for (let q = 100; q <= 200_000; q += q < 2000 ? 50 : q < 20_000 ? 500 : 5000) if (rateAt(base, q) * q <= b) n = q;
  return (
    <div>
      <h2 className="font-bold">গ্রাহকের বাজেট বাঁধা?</h2>
      <label className="block"><span className="label">কত টাকা আছে</span><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="input" placeholder="যেমন 50000" /></label>
      {b > 0 && <p className="mt-1 text-sm">{n ? <>এই টাকায় <b>{num(n)} কপি</b> হবে, মোট {money(rateAt(base, n) * n)}।</> : "এই টাকায় ১০০ কপিও হবে না।"}</p>}
    </div>
  );
}
