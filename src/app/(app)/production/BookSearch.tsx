"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { searchProdBooks, type BookHit } from "./actions";

/** বই খোঁজার ঘর: নাম, লেখক, কোড বা বারকোড; স্ক্যান করে Enter দিলেও হয় */
export function BookSearch({ id, onPick, autoFocus, placeholder = "বইয়ের নাম, লেখক, কোড বা বারকোড লিখুন" }: { id: string; onPick: (b: BookHit) => void; autoFocus?: boolean; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<BookHit[] | null>(null);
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
    setQ("");
    setHits(null);
    onPick(b);
  };
  return (
    <div className="relative">
      <input
        id={id}
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setHits(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (hits?.[0]) pick(hits[0]);
          else if (q.trim()) searchProdBooks(q).then((r) => (r[0] ? pick(r[0]) : setHits([])));
        }}
        className="input"
        placeholder={placeholder}
        autoComplete="off"
      />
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
  );
}
