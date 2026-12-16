"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { formas, num } from "@/lib/production-calc";
import { saveOrder, searchProdBooks, type BookHit, type OrderInput } from "./actions";

type Row = { key: string; id?: number; name: string };
export type FormInit = Omit<OrderInput, "inner" | "cover" | "itemId"> & { book: BookHit | null; inner: { id?: number; name: string; used?: boolean }[]; cover: { id?: number; name: string; used?: boolean }[] };

const toNum = (s: string) => Number(s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[,\s]/g, "")) || 0;
const COVER_HINTS = ["লেমিনেশন (গ্লসি)", "লেমিনেশন (ম্যাট)", "স্পট ইউভি", "ফয়েল", "এমবোস", "ডাই কাট", "বোর্ড লাগানো"];
const INNER_HINTS = ["ফর্মা ভাঁজ", "সেলাই", "গেদারিং"];

/** ধাপের তালিকা: নাম বদলানো, উপরে-নিচে, যোগ, বাদ */
function Steps({ title, fixed, rows, set, hints, locked }: { title: string; fixed: string; rows: Row[]; set: (r: Row[]) => void; hints: string[]; locked: Set<number> }) {
  const n = useRef(0);
  const add = (name: string) => set([...rows, { key: `n${n.current++}${name}`, name }]);
  const move = (i: number, d: number) => {
    const l = [...rows];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    set(l);
  };
  const sq = "grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-30";
  const free = hints.filter((h) => !rows.some((r) => r.name.trim() === h));
  return (
    <fieldset className="rounded-lg border border-gray-200 p-3">
      <legend className="px-1 font-semibold">{title}</legend>
      <p className="mb-2 text-sm text-gray-600">{fixed}, তারপর:</p>
      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.key} className="flex gap-1.5">
            <input aria-label={`${title}: ধাপ ${i + 1}`} value={r.name} maxLength={60} onChange={(e) => set(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))} className="input" />
            <button type="button" className={sq} disabled={!i} onClick={() => move(i, -1)} aria-label={`${r.name} উপরে নিন`}>↑</button>
            <button type="button" className={sq} disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`${r.name} নিচে নিন`}>↓</button>
            <button type="button" className={sq} disabled={Boolean(r.id && locked.has(r.id))} title={r.id && locked.has(r.id) ? "এই ধাপে কাজ লেখা আছে" : "বাদ দিন"} onClick={() => set(rows.filter((x) => x.key !== r.key))} aria-label={`${r.name} বাদ দিন`}>×</button>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {free.map((h) => (
          <button key={h} type="button" onClick={() => add(h)} className="rounded-full border border-dashed border-gray-400 px-3 py-1 text-sm hover:border-brand hover:text-brand">+ {h}</button>
        ))}
        <button type="button" onClick={() => add("")} className="rounded-full border border-dashed border-gray-400 px-3 py-1 text-sm hover:border-brand hover:text-brand">+ অন্য ধাপ</button>
      </div>
    </fieldset>
  );
}

export function OrderForm({ init }: { init: FormInit }) {
  const [f, setF] = useState(init);
  const [book, setBook] = useState<BookHit | null>(init.book);
  const [inner, setInner] = useState<Row[]>(init.inner.map((x, i) => ({ ...x, key: `i${i}` })));
  const [cover, setCover] = useState<Row[]>(init.cover.map((x, i) => ({ ...x, key: `c${i}` })));
  const locked = new Set([...init.inner, ...init.cover].filter((x) => x.used && x.id).map((x) => x.id!));
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<BookHit[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const up = (k: keyof FormInit) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));

  useEffect(() => {
    if (!q.trim()) return setHits(null);
    let on = true;
    const t = setTimeout(() => searchProdBooks(q).then((r) => on && setHits(r)).catch(() => on && setHits([])), 250);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [q]);

  const pick = (b: BookHit) => {
    setBook(b);
    setQ("");
    setHits(null);
    setF((o) => ({ ...o, barcode: b.variants[0]?.barcode ?? "", pages: b.pages ? String(b.pages) : o.pages }));
  };
  const fm = formas(toNum(f.pages), toNum(f.formaPages));
  const save = () => {
    setErr("");
    go(async () => {
      const r = await saveOrder({ ...f, itemId: book?.id ?? 0, inner: inner.map(({ id, name }) => ({ id, name })), cover: cover.map(({ id, name }) => ({ id, name })) });
      if (r?.error) setErr(r.error);
    });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="card space-y-4"
    >
      <div>
        <label className="label" htmlFor="bq">কোন বই</label>
        {book ? (
          <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-2.5">
            {book.image && <img src={book.image} alt="" className="h-14 w-10 rounded object-cover" />}
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{book.name}</div>
              <div className="truncate text-sm text-gray-600">{[book.sku, book.who].filter(Boolean).join(" · ")}</div>
            </div>
            <button type="button" className="btn-outline" onClick={() => setBook(null)}>বদলান</button>
          </div>
        ) : (
          <div className="relative">
            <input id="bq" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (hits?.[0]) pick(hits[0]); } }} className="input" placeholder="বইয়ের নাম, লেখক, কোড বা বারকোড লিখুন" autoComplete="off" />
            {hits && (
              <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                {hits.map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => pick(b)} className="block w-full px-3 py-2 text-left hover:bg-brand-light">
                      <span className="font-medium">{b.name}</span>
                      <span className="block text-sm text-gray-600">{[b.sku, b.who].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
                {!hits.length && (
                  <li className="px-3 py-2 text-sm text-gray-600">
                    এই নামে বই নেই। নতুন বই হলে আগে <Link href="/items/new" className="text-brand underline">আইটেমে যোগ করুন</Link>।
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>

      {book && book.variants.length > 1 && (
        <label className="block">
          <span className="label">কোন সংস্করণ / বারকোড</span>
          <select value={f.barcode} onChange={up("barcode")} className="input">
            {book.variants.map((v) => <option key={v.barcode} value={v.barcode}>{v.label}</option>)}
          </select>
        </label>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">ভিতর কত কপি ছাপবেন</span><input inputMode="numeric" value={f.innerQty} onChange={up("innerQty")} className="input" placeholder="যেমন 1000" /></label>
        <label><span className="label">কভার কত কপি ছাপবেন</span><input inputMode="numeric" value={f.coverQty} onChange={up("coverQty")} className="input" placeholder="যেমন 3000" /></label>
        <label><span className="label">মুদ্রণ</span><input value={f.edition} maxLength={60} onChange={up("edition")} className="input" placeholder="যেমন ২য় মুদ্রণ" /></label>
        <label><span className="label">মোট পৃষ্ঠা</span><input inputMode="numeric" value={f.pages} onChange={up("pages")} className="input" /></label>
        <label><span className="label">এক ফর্মায় কয় পৃষ্ঠা</span><input inputMode="numeric" value={f.formaPages} onChange={up("formaPages")} className="input" /></label>
        <label><span className="label">তারিখ</span><input type="date" required value={f.date} onChange={up("date")} className="input" /></label>
      </div>
      {fm > 0 && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
          বইটি <b>{num(fm)} ফর্মা</b>{toNum(f.innerQty) > 0 && <>, {num(toNum(f.innerQty))} কপি ভিতরে কাগজ লাগবে <b>{num(fm * toNum(f.innerQty))} শিট</b> (নষ্ট ছাড়া)</>}।
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <Steps title="ভিতরের ধাপ" fixed="প্লেট, ছাপা" rows={inner} set={setInner} hints={INNER_HINTS} locked={locked} />
        <Steps title="কভারের ধাপ" fixed="প্লেট, ছাপা" rows={cover} set={setCover} hints={COVER_HINTS} locked={locked} />
      </div>
      <label className="block"><span className="label">নোট</span><textarea rows={2} value={f.note} onChange={up("note")} className="input" /></label>

      {err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button className="btn-primary px-5 py-2" disabled={busy}>{busy ? "সেভ হচ্ছে…" : "সেভ করুন"}</button>
        <Link href={f.id ? `/production/${f.id}` : "/production"} className="btn-outline px-4 py-2">ফিরে যান</Link>
      </div>
    </form>
  );
}
