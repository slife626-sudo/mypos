"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/production-calc";
import { BASIS, type QLine, type QRate } from "@/lib/quote-calc";

/** খরচের নামের ঘর: চাপ দিলে দরের আইটেম আসে, বাছলে দরসহ বসে; নিজের মতো নামও লেখা যায় */
export function RateName({ l, list, onPick, onName, onAdd }: { l: QLine; list: QRate[]; onPick: (r: QRate) => void; onName: (s: string) => void; onAdd: (() => void) | null }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", f);
    return () => document.removeEventListener("pointerdown", f);
  }, [open]);
  const menu = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (open) menu.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const q = l.name.trim().toLowerCase();
  // ঘরে ঢুকলে পুরো তালিকা, লিখতে শুরু করলে মিলিয়ে ছোট
  const hits = typed && q ? list.filter((r) => r.name.toLowerCase().includes(q)) : list;
  const known = list.some((r) => r.name.toLowerCase() === q);
  const pick = (r: QRate) => {
    onPick(r);
    setOpen(false);
    setAt(-1);
  };
  const show = open && (hits.length > 0 || Boolean(onAdd && q && !known));
  return (
    <div ref={box} className="relative">
      <input
        value={l.name}
        maxLength={60}
        role="combobox"
        aria-expanded={show}
        aria-label="খরচের নাম"
        autoComplete="off"
        placeholder={list.length ? "নাম লিখুন বা তালিকা থেকে বাছুন" : "কীসের খরচ"}
        className={`input ${list.length ? "pr-7" : ""}`}
        onFocus={() => { setOpen(true); setTyped(false); setAt(-1); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { onName(e.target.value); setTyped(true); setOpen(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "Tab") return setOpen(false);
          if (e.key === "Enter") {
            e.preventDefault();
            if (show && hits[at]) pick(hits[at]);
            else setOpen(false);
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setAt((x) => Math.max(0, Math.min(hits.length - 1, x + (e.key === "ArrowDown" ? 1 : -1))));
          }
        }}
      />
      {list.length > 0 && <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-gray-500">▾</span>}
      {show && (
        <ul ref={menu} role="listbox" className="scroll-mb-24 absolute z-30 mt-1 max-h-72 w-max max-w-[min(420px,80vw)] min-w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {hits.map((r, i) => (
            <li key={r.id} role="option" aria-selected={l.rid === r.id}>
              <button type="button" tabIndex={-1} onClick={() => pick(r)} className={`flex w-full items-center justify-between gap-4 px-3 py-2 text-left hover:bg-brand-light ${i === at ? "bg-brand-light" : ""}`}>
                <span className={l.rid === r.id ? "font-semibold" : ""}>{r.name}<span className="block text-xs text-gray-600">{BASIS[r.basis]}</span></span>
                <span className="whitespace-nowrap tabular-nums">{r.rate ? money(Number(r.rate), Number.isInteger(Number(r.rate)) ? 0 : 2) : <span className="text-xs text-amber-800">দর নেই</span>}</span>
              </button>
            </li>
          ))}
          {onAdd && q && !known && <li className={hits.length ? "border-t border-gray-100" : ""}><button type="button" tabIndex={-1} onClick={() => { onAdd(); setOpen(false); }} className="w-full px-3 py-2 text-left text-sm font-medium text-brand hover:bg-brand-light">+ “{l.name.trim()}” এই দরসহ তালিকায় রাখুন</button></li>}
        </ul>
      )}
    </div>
  );
}
