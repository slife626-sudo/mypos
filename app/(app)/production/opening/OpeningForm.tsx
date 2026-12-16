"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { money, num } from "@/lib/production-calc";
import { saveOpeningRows, type BookHit, type OpenPart, type OpenRow } from "../actions";
import { BookSearch } from "../BookSearch";
import { COVER_HINTS, INNER_HINTS, Steps, toNum, type Row as StepRow } from "../OrderForm";

type Row = OpenRow & { book: BookHit };
const part = (): OpenPart => ({ qty: "", unit: "", stage: "" });

export function OpeningForm({ today, inner, cover }: { today: string; inner: string[]; cover: string[] }) {
  const [date, setDate] = useState(today);
  const [steps, setSteps] = useState<{ inner: StepRow[]; cover: StepRow[] }>({ inner: inner.map((name, i) => ({ key: `i${i}`, name })), cover: cover.map((name, i) => ({ key: `c${i}`, name })) });
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, go] = useTransition();
  const none = new Set<number>();

  const add = (b: BookHit) => {
    setMsg(null);
    if (rows.some((r) => r.itemId === b.id)) return setMsg({ ok: false, text: `"${b.name}" আগেই তালিকায় আছে` });
    setRows((l) => [...l, { book: b, itemId: b.id, name: b.name, pages: b.pages, barcode: b.variants[0]?.barcode ?? "", inner: part(), cover: part(), innerPlate: true, coverPlate: true }]);
  };
  const up = (id: number, p: Partial<Row>) => setRows((l) => l.map((r) => (r.itemId === id ? { ...r, ...p } : r)));
  const names = (l: "inner" | "cover") => steps[l].map((s) => s.name.trim()).filter(Boolean);
  const save = () => {
    setMsg(null);
    go(async () => {
      try {
        const r = await saveOpeningRows({ date, steps: { inner: names("inner"), cover: names("cover") }, rows: rows.map(({ book: _b, ...r }) => r) });
        if (r.error) return setMsg({ ok: false, text: r.error });
        setRows([]);
        setMsg({ ok: true, text: `${num(r.saved ?? 0)}টা বই তোলা হয়েছে। আরও বই থাকলে আবার যোগ করুন।` });
      } catch {
        setMsg({ ok: false, text: "সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।" });
      }
    });
  };
  const total = rows.reduce((a, r) => a + toNum(r.inner.qty) * toNum(r.inner.unit) + toNum(r.cover.qty) * toNum(r.cover.unit), 0);
  const noCost = rows.filter((r) => (["inner", "cover"] as const).some((k) => toNum(r[k].qty) > 0 && !toNum(r[k].unit)));

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div>
          <label className="label" htmlFor="obq">বই যোগ করুন</label>
          <BookSearch id="obq" autoFocus onPick={add} />
        </div>
        <details className="rounded-lg border border-gray-200 px-3 py-2">
          <summary className="cursor-pointer font-medium">ধাপের নাম ও তারিখ বদলান</summary>
          <div className="mt-3 space-y-3">
            <label className="block max-w-52"><span className="label">কোন তারিখের মজুদ</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" /></label>
            <div className="grid gap-3 lg:grid-cols-2">
              <Steps title="ভিতরের ধাপ" rows={steps.inner} set={(l) => setSteps((s) => ({ ...s, inner: l }))} hints={INNER_HINTS} locked={none} />
              <Steps title="কভারের ধাপ" rows={steps.cover} set={(l) => setSteps((s) => ({ ...s, cover: l }))} hints={COVER_HINTS} locked={none} />
            </div>
          </div>
        </details>
      </div>

      {rows.map((r) => (
        <section key={r.itemId} aria-label={r.name} className="card space-y-3 p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1"><h2 className="font-bold">{r.name}</h2><p className="text-sm text-gray-600">{[r.book.sku, r.book.who].filter(Boolean).join(" · ")}</p></div>
            {r.book.variants.length > 1 && <select aria-label="সংস্করণ" value={r.barcode} onChange={(e) => up(r.itemId, { barcode: e.target.value })} className="input max-w-56">{r.book.variants.map((v) => <option key={v.barcode} value={v.barcode}>{v.label}</option>)}</select>}
            <button type="button" onClick={() => setRows((l) => l.filter((x) => x.itemId !== r.itemId))} className="rounded px-2 py-1 text-sm text-red-700 hover:bg-red-50">বাদ দিন</button>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {(["inner", "cover"] as const).map((k) => {
              const t = k === "inner" ? "ভিতর" : "কভার", pk = k === "inner" ? "innerPlate" : "coverPlate";
              const set = (p: Partial<OpenPart>) => up(r.itemId, { [k]: { ...r[k], ...p } });
              return (
                <fieldset key={k} className="rounded-lg border border-gray-200 p-3">
                  <legend className="px-1 font-semibold">{t}</legend>
                  <label className="mb-2 flex min-h-11 items-center gap-2.5"><input type="checkbox" checked={r[pk]} onChange={(e) => up(r.itemId, { [pk]: e.target.checked })} className="h-5 w-5" /> {t}ের প্লেট বানানো আছে</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1.4fr]">
                    <label><span className="label">কয়টা জমা</span><input inputMode="numeric" value={r[k].qty} onChange={(e) => set({ qty: e.target.value })} className="input" placeholder="0" /></label>
                    <label><span className="label">প্রতিটার খরচ</span><input inputMode="decimal" value={r[k].unit} onChange={(e) => set({ unit: e.target.value })} className="input" placeholder="টাকা" /></label>
                    <label className="col-span-2 sm:col-span-1"><span className="label">কোন অবস্থায়</span>
                      <select value={r[k].stage} onChange={(e) => set({ stage: e.target.value })} className="input">
                        <option value="">পুরো তৈরি</option>
                        {["ছাপা", ...names(k).slice(0, -1)].map((n) => <option key={n} value={n}>{n} শেষ</option>)}
                      </select>
                    </label>
                  </div>
                </fieldset>
              );
            })}
          </div>
        </section>
      ))}

      {noCost.length > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">খরচ লেখা হয়নি: {noCost.map((r) => r.name).join(", ")}। ফাঁকা রাখলে বইয়ের ক্রয়মূল্য কম আসবে, আর বিক্রিতে লাভ বেশি দেখাবে। আন্দাজ হলেও লিখুন।</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg border p-3 text-sm ${msg.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-700"}`}>{msg.text} {msg.ok && <Link href="/production/stock" className="font-semibold underline">মধ্যবর্তী স্টক দেখুন</Link>}</p>}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={busy} className="btn-primary px-5 py-2.5">{busy ? "সেভ হচ্ছে…" : `${num(rows.length)}টা বই সেভ করুন`}</button>
          <span className="text-sm text-gray-700">মোট মূল্য {money(total)}</span>
        </div>
      )}
    </div>
  );
}
