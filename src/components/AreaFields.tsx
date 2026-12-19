"use client";

import { useEffect, useRef, useState } from "react";
import { DIVISIONS, divisionOf, joinAddress, splitAddress } from "@/lib/bd-area";

type Opt = { v: string; label: string; sub?: string; keys: string };
const norm = (s: string) => s.toLowerCase().replace(/['’\s]/g, "");

/** লিখে খোঁজা যায় এমন বাছাইয়ের ঘর (বাংলা বা ইংরেজি নামে) */
function Pick({ id, value, opts, onPick, placeholder, label }: { id: string; value: string; opts: Opt[]; onPick: (v: string) => void; placeholder: string; label: string }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && (setOpen(false), setText(value));
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, [value]);
  const q = norm(text);
  const list = !q || text === value ? opts : opts.filter((o) => o.keys.includes(q));
  const pick = (o: Opt | null) => {
    onPick(o ? o.v : "");
    setText(o ? o.v : "");
    setOpen(false);
  };
  return (
    <div ref={box} className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-l`}
        aria-label={label}
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onFocus={(e) => (setOpen(true), setHi(0), e.target.select())}
        onChange={(e) => (setText(e.target.value), setOpen(true), setHi(0))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setOpen(true), setHi((h) => Math.min(h + 1, list.length - 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => Math.max(h - 1, 0)));
          else if (e.key === "Enter" && open) {
            e.preventDefault();
            if (list[hi]) pick(list[hi]);
          } else if (e.key === "Escape") (setOpen(false), setText(value));
          else if (e.key === "Tab" && open && text !== value && list[hi] && q) pick(list[hi]);
        }}
        className={`w-full rounded-lg border py-2 pr-8 pl-3 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none ${value ? "border-teal-300 bg-teal-50/60" : "border-gray-300 bg-white"}`}
      />
      {value ? (
        <button type="button" onClick={() => pick(null)} className="absolute top-1/2 right-1 -translate-y-1/2 rounded px-2 py-1 text-gray-500 hover:bg-gray-100" aria-label={`${label} মুছুন`}>
          ×
        </button>
      ) : (
        <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-gray-400">▾</span>
      )}
      {open && (
        <ul id={`${id}-l`} role="listbox" className="absolute z-50 mt-1 max-h-60 w-full min-w-48 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {list.map((o, i) => (
            <li
              key={o.v}
              role="option"
              aria-selected={i === hi}
              onMouseDown={(e) => (e.preventDefault(), pick(o))}
              onMouseEnter={() => setHi(i)}
              className={`flex cursor-pointer items-baseline gap-2 px-3 py-2 text-sm ${i === hi ? "bg-blue-50" : ""} ${o.v === value ? "font-semibold" : ""}`}
            >
              {o.label}
              {o.sub && <span className="ml-auto text-xs text-gray-500">{o.sub}</span>}
            </li>
          ))}
          {!list.length && <li className="px-3 py-2 text-sm text-gray-500">মেলেনি</li>}
        </ul>
      )}
    </div>
  );
}

const DIV_OPTS: Opt[] = DIVISIONS.map((v) => ({ v: v.bn, label: v.bn, sub: v.en, keys: norm(`${v.bn} ${v.en} ${v.alt ?? ""}`) }));
const DIST_OPTS = (division: string): Opt[] =>
  DIVISIONS.filter((v) => !division || v.bn === division)
    .flatMap((v) => v.d.map(([bn, en, alt]) => ({ v: bn, label: bn, sub: division ? en : `${v.bn} বিভাগ`, keys: norm(`${bn} ${en} ${alt ?? ""}`) })))
    .sort((a, b) => a.v.localeCompare(b.v, "bn"));

/**
 * ঠিকানার ঘর + বিভাগ ও জেলা। মান একটাই লেখা ("…, X জেলা, Y বিভাগ"), তাই যেখানে ঠিকানা যায় সেখানে সব যায়।
 * বিভাগ বাছলে শুধু তার জেলা দেখায়; আগে জেলা বাছলে বিভাগ আপনা থেকে বসে।
 */
export function AreaFields({ value, onChange, bn = true, textareaClass, labelClass = "label", addressLabel, icon, idPrefix = "area" }: { value: string; onChange: (v: string) => void; bn?: boolean; textareaClass: string; labelClass?: string; addressLabel: string; icon?: React.ReactNode; idPrefix?: string }) {
  const a = splitAddress(value);
  const set = (p: Partial<typeof a>) => onChange(joinAddress({ ...a, ...p }));
  return (
    <div className="space-y-3">
      <div>
        <label className={labelClass} htmlFor={`${idPrefix}-street`}>{addressLabel}</label>
        <div className="relative">
          {icon}
          <textarea id={`${idPrefix}-street`} value={a.street} onChange={(e) => set({ street: e.target.value })} rows={2} maxLength={900} placeholder={bn ? "বাড়ি / রাস্তা / গ্রাম, থানা বা উপজেলা" : "House / road / village, thana"} className={textareaClass} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-div`}>{bn ? "বিভাগ" : "Division"}</label>
          <Pick id={`${idPrefix}-div`} label={bn ? "বিভাগ" : "Division"} value={a.division} opts={DIV_OPTS} placeholder={bn ? "বাছুন বা লিখুন" : "Pick or type"} onPick={(v) => set({ division: v, district: v && divisionOf(a.district) === v ? a.district : "" })} />
        </div>
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-dist`}>{bn ? "জেলা" : "District"}</label>
          <Pick id={`${idPrefix}-dist`} label={bn ? "জেলা" : "District"} value={a.district} opts={DIST_OPTS(a.division)} placeholder={a.division ? (bn ? "বাছুন বা লিখুন" : "Pick or type") : bn ? "সব জেলা থেকে খুঁজুন" : "Search all districts"} onPick={(v) => set({ district: v, division: v ? divisionOf(v) : a.division })} />
        </div>
      </div>
    </div>
  );
}
