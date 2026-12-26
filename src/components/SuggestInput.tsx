"use client";

import { useEffect, useRef, useState } from "react";

type Hit = { id: number | string; label: string; sub: string | null };

/**
 * লিখতে লিখতে সাজেস্ট (বিক্রি/ক্রয়ের খোঁজার মতো)। একটা বাছলে idName ঘরে তার id যায় (হুবহু সেটাই),
 * না বাছলে লেখাটাই খোঁজা হয় (আংশিক মিল)। লেখা বদলালে বাছাই উঠে যায়।
 */
export function SuggestInput({ kind, name, idName, defaultText, defaultId, placeholder, className = "" }: { kind: "item" | "customer" | "supplier" | "pub" | "user"; name: string; idName?: string; defaultText: string; defaultId?: number | string | null; placeholder: string; className?: string }) {
  const [text, setText] = useState(defaultText);
  const [id, setId] = useState<number | string | null>(defaultId ?? null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const listId = `sg-${name}`;

  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 1 || id) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/report-suggest?kind=${kind}&q=${encodeURIComponent(q)}`, { cache: "no-store" });
        const j = (await r.json()) as { hits?: Hit[] };
        if (n === seq.current) {
          setHits(j.hits ?? []);
          setHi(0);
        }
      } catch {
        if (n === seq.current) setHits([]);
      } finally {
        if (n === seq.current) setLoading(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [text, open, kind, id]);

  useEffect(() => {
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, []);

  const pick = (h: Hit) => {
    setText(h.label);
    setId(h.id);
    setOpen(false);
  };
  const show = open && text.trim().length > 0 && !id;
  return (
    <div ref={box} className="relative">
      <input
        name={name}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setId(null);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!show || !hits.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((hi + 1) % hits.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((hi - 1 + hits.length) % hits.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(hits[hi]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        className={`input ${id ? "border-blue-300 bg-blue-50/60" : ""} ${className}`}
      />
      {idName && id && <input type="hidden" name={idName} value={id} />}
      {id && (
        <button type="button" aria-label="বাছাই তুলে দিন" title="বাছাই তুলে দিন" onClick={() => { setText(""); setId(null); }} className="absolute top-1/2 right-2 -translate-y-1/2 px-1 text-lg leading-none text-gray-500 hover:text-red-700">
          ×
        </button>
      )}
      {show && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-[min(26rem,90vw)] overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
          {loading && !hits.length && <li className="px-3 py-2 text-sm text-gray-500">খোঁজা হচ্ছে…</li>}
          {!loading && !hits.length && <li className="px-3 py-2 text-sm text-gray-500">মিলছে না। এভাবেই খুঁজলে নামের অংশ মিলিয়ে দেখাবে।</li>}
          {hits.map((h, i) => (
            <li key={h.id} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setHi(i)} className={`cursor-pointer px-3 py-1.5 ${i === hi ? "bg-blue-50" : ""}`}>
              <div className="text-sm font-medium">{h.label}</div>
              {h.sub && <div className="text-xs text-gray-500">{h.sub}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
