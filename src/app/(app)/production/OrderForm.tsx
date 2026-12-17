"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { formas, isFixedStep, num } from "@/lib/production-calc";
import { saveOrder, type BookHit, type OrderInput } from "./actions";
import { BookSearch } from "./BookSearch";

export type Row = { key: string; id?: number; name: string };
export type FormInit = Omit<OrderInput, "inner" | "cover" | "itemId"> & { book: BookHit | null; client?: { title: string; customer: string; flat: boolean; lastStep: string } | null; inner: { id?: number; name: string; used?: boolean }[]; cover: { id?: number; name: string; used?: boolean }[] };

export const toNum = (s: string) => Number(s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[,\s]/g, "")) || 0;
export const COVER_HINTS = ["লেমিনেশন (গ্লসি)", "লেমিনেশন (ম্যাট)", "স্পট ইউভি", "ফয়েল", "এমবোস", "ডাই কাট", "বোর্ড লাগানো"];
export const INNER_HINTS = ["ফর্মা ভাঁজ", "সেলাই", "গেদারিং"];

/** ধাপের তালিকা: নাম বদলানো, উপরে-নিচে, যোগ, বাদ */
export function Steps({ title, rows, set, hints, locked }: { title: string; rows: Row[]; set: (r: Row[]) => void; hints: string[]; locked: Set<number> }) {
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
      <p className="mb-2 text-sm text-gray-600">প্লেট ও ছাপা সব বইয়ে নিজে থেকেই থাকে। এর পরের কাজগুলো এখানে সাজান।</p>
      <ol className="space-y-2">
        {["প্লেট (CTP)", "ছাপা"].map((n) => <li key={n} className="rounded-lg bg-gray-100 px-3 py-2 text-gray-600">{n}</li>)}
        {rows.map((r, i) => (
          <li key={r.key} className="flex flex-wrap gap-1.5">
            <input aria-label={`${title}: ধাপ ${i + 1}`} value={r.name} maxLength={60} onChange={(e) => set(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))} className={`input min-w-0 flex-1 ${isFixedStep(r.name) ? "border-red-400" : ""}`} />
            <button type="button" className={sq} disabled={!i} onClick={() => move(i, -1)} aria-label={`${r.name} উপরে নিন`}>↑</button>
            <button type="button" className={sq} disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`${r.name} নিচে নিন`}>↓</button>
            <button type="button" className={sq} disabled={Boolean(r.id && locked.has(r.id))} title={r.id && locked.has(r.id) ? "এই ধাপে কাজ লেখা আছে" : "বাদ দিন"} onClick={() => set(rows.filter((x) => x.key !== r.key))} aria-label={`${r.name} বাদ দিন`}>×</button>
            {isFixedStep(r.name) && <span className="w-full text-sm text-red-700">এই ধাপ উপরে আগে থেকেই আছে। × চেপে বাদ দিন।</span>}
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
  const [cl, setCl] = useState(init.client ?? null);
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const up = (k: keyof FormInit) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));

  const pick = (b: BookHit) => {
    setBook(b);
    setF((o) => ({ ...o, barcode: b.variants[0]?.barcode ?? "", pages: b.pages ? String(b.pages) : o.pages }));
  };
  const fm = formas(toNum(f.pages), toNum(f.formaPages));
  const save = () => {
    setErr("");
    go(async () => {
      const r = await saveOrder({ ...f, title: cl?.title, lastStep: cl?.lastStep, itemId: book?.id ?? 0, inner: inner.map(({ id, name }) => ({ id, name })), cover: cover.map(({ id, name }) => ({ id, name })) });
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
      {cl && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">কাজের নাম</span><input value={cl.title} maxLength={200} onChange={(e) => setCl({ ...cl, title: e.target.value })} className="input" /></label>
          <div><span className="label">ক্লায়েন্ট</span><p className="rounded-lg bg-gray-100 px-3 py-2">{cl.customer}</p></div>
        </div>
      )}
      {!cl && <div>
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
          <BookSearch id="bq" autoFocus onPick={pick} />
        )}
      </div>}

      {!cl && book && book.variants.length > 1 && (
        <label className="block">
          <span className="label">কোন সংস্করণ / বারকোড</span>
          <select value={f.barcode} onChange={up("barcode")} className="input">
            {book.variants.map((v) => <option key={v.barcode} value={v.barcode}>{v.label}</option>)}
          </select>
        </label>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">{cl?.flat ? "কত কপি ছাপবেন" : "ভিতর কত কপি ছাপবেন"}</span><input inputMode="numeric" value={f.innerQty} onChange={up("innerQty")} className="input" placeholder="যেমন 1000" /></label>
        {!cl?.flat && <label><span className="label">কভার কত কপি ছাপবেন</span><input inputMode="numeric" value={f.coverQty} onChange={up("coverQty")} className="input" placeholder="যেমন 3000" /></label>}
        <label><span className="label">মুদ্রণ</span><input value={f.edition} maxLength={60} onChange={up("edition")} className="input" placeholder="যেমন ২য় মুদ্রণ" /></label>
        <label><span className="label">মোট পৃষ্ঠা</span><input inputMode="numeric" value={f.pages} onChange={up("pages")} className="input" /></label>
        <label><span className="label">এক ফর্মায় কয় পৃষ্ঠা</span><input inputMode="numeric" value={f.formaPages} onChange={up("formaPages")} className="input" /></label>
        <label><span className="label">তারিখ</span><input type="date" required value={f.date} onChange={up("date")} className="input" /></label>
        <label><span className="label">কবে দিতে হবে</span><input type="date" name="due" value={f.due ?? ""} onChange={up("due")} className="input" /></label>
      </div>
      {fm > 0 && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
          বইটি <b>{num(fm)} ফর্মা</b>।
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <Steps title={cl?.flat ? "কাজের ধাপ" : "ভিতরের ধাপ"} rows={inner} set={setInner} hints={INNER_HINTS} locked={locked} />
        {!cl?.flat && <Steps title="কভারের ধাপ" rows={cover} set={setCover} hints={COVER_HINTS} locked={locked} />}
        {cl?.flat && <label className="block"><span className="label">শেষ ধাপের নাম</span><input value={cl.lastStep} maxLength={60} onChange={(e) => setCl({ ...cl, lastStep: e.target.value })} className="input" /></label>}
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
