"use client";

import { useEffect, useRef, useState } from "react";
import { findLandingItems, type ItemHit } from "../../landing-actions";

/** একবার আনা বইয়ের নাম-ছবি মনে রাখা — অন্য এলিমেন্টে গেলে আবার আনতে হয় না */
const seen = new Map<number, ItemHit>();

export function ItemPicker({ value, onChange, many = false }: { value: number[]; onChange: (v: number[]) => void; many?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[] | null>(null);
  const [, tick] = useState(0);
  const last = useRef("");
  const key = value.join();

  useEffect(() => {
    const miss = value.filter((x) => x > 0 && !seen.has(x));
    if (!miss.length) return;
    let on = true;
    findLandingItems("", miss).then((l) => {
      l.forEach((x) => seen.set(x.id, x));
      if (on) tick((n) => n + 1);
    });
    return () => {
      on = false;
    };
    // value-র বদলে key: একই তালিকা নতুন array হয়ে এলেও আবার আনা হয় না
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const s = q.trim();
    last.current = s;
    if (!s) return setHits(null);
    const t = setTimeout(async () => {
      const l = await findLandingItems(s);
      l.forEach((x) => seen.set(x.id, x));
      if (last.current === s) setHits(l);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (id: number) => {
    if (!many) onChange([id]);
    else if (!value.includes(id)) onChange([...value, id]);
    if (!many) setQ("");
  };
  const shift = (i: number, d: number) => {
    const l = [...value];
    if (i + d < 0 || i + d >= l.length) return;
    [l[i], l[i + d]] = [l[i + d], l[i]];
    onChange(l);
  };
  const ids = value.filter((x) => x > 0);
  return (
    <div className="space-y-1.5">
      {ids.map((id, i) => {
        const b = seen.get(id);
        return (
          <div key={id} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-1.5 text-sm">
            <Thumb b={b} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 leading-snug">{b?.name ?? `#${id}`}</span>
              {b && !b.ok && <span className="text-xs text-red-600">স্টক নেই</span>}
            </span>
            {many && ids.length > 1 && (
              <span className="flex flex-col">
                <button type="button" onClick={() => shift(i, -1)} disabled={!i} className="px-1 text-xs leading-none disabled:opacity-25" aria-label="উপরে">
                  ▲
                </button>
                <button type="button" onClick={() => shift(i, 1)} disabled={i === ids.length - 1} className="px-1 text-xs leading-none disabled:opacity-25" aria-label="নিচে">
                  ▼
                </button>
              </span>
            )}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== id))} className="px-1.5 text-gray-400 hover:text-red-600" aria-label="বাদ দিন">
              ✕
            </button>
          </div>
        );
      })}
      <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={many ? "বই যোগ করতে নাম / কোড / বারকোড…" : ids.length ? "অন্য বই খুঁজুন…" : "বইয়ের নাম / কোড / বারকোড…"} />
      {hits && (
        <div className="max-h-64 overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          {!hits.length && <p className="p-3 text-sm text-gray-500">ওয়েবসাইটে দেখায় এমন কোনো বই পাওয়া যায়নি</p>}
          {hits.map((b) => (
            <button key={b.id} type="button" onClick={() => pick(b.id)} className="flex w-full items-center gap-2 border-b border-gray-100 p-1.5 text-left text-sm last:border-0 hover:bg-brand-light">
              <Thumb b={b} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 leading-snug">{b.name}</span>
                <span className="block truncate text-xs text-gray-500">{b.who}</span>
              </span>
              <span className="text-xs whitespace-nowrap tabular-nums">{value.includes(b.id) ? "✓" : b.ok ? `৳ ${Math.round(b.price)}` : "স্টক নেই"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
function Thumb({ b }: { b?: ItemHit }) {
  return b?.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={b.image} alt="" className="h-11 w-8 flex-none rounded object-contain" />
  ) : (
    <span className="grid h-11 w-8 flex-none place-items-center rounded bg-gray-100 text-gray-400">📖</span>
  );
}
