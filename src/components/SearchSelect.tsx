"use client";

import { scrollHi } from "@/lib/ui-keys";
import { useEffect, useMemo, useRef, useState } from "react";

export type SelOpt = { id: number | string; name: string };

/** Tom Select-এর মতো খোঁজা যায় এমন ড্রপডাউন (ক্লিয়ার বাটনসহ) */
export function SearchSelect({
  name,
  placeholder,
  options,
  value,
  onChange,
  typeToSearch = false,
}: {
  name: string;
  placeholder: string;
  options: SelOpt[];
  value: string;
  onChange: (v: string) => void;
  /** true হলে ক্লিকে পুরো তালিকা নয় — টাইপ করলে তবেই মিলে যাওয়াগুলো (কাস্টমার/সাপ্লায়ার) */
  typeToSearch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => String(o.id) === value);
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return typeToSearch ? [] : options.slice(0, 1000);
    const d = f.replace(/\D/g, "");
    return options
      .filter((o) => o.name.toLowerCase().includes(f) || (d.length >= 3 && o.name.replace(/\D/g, "").includes(d)))
      .slice(0, typeToSearch ? 50 : 1000);
  }, [options, q, typeToSearch]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    input.current?.focus();
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={box} className="relative">
      <input type="hidden" name={name} value={value} />
      <div
        role="combobox"
        aria-expanded={open}
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "ArrowDown" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`flex min-h-[38px] cursor-pointer items-center rounded-[.375rem] border bg-white py-1.5 pr-8 pl-3 text-[.95rem] ${
          open ? "border-[#86b7fe] shadow-[0_0_0_.25rem_rgba(13,110,253,.25)]" : "border-[#dee2e6]"
        }`}
      >
        <span className={`truncate ${selected ? "text-[#212529]" : "text-[#6c757d]"}`}>{selected ? selected.name : placeholder}</span>
        {selected ? (
          <button
            type="button"
            aria-label="Clear"
            onClick={(e) => {
              e.stopPropagation();
              pick("");
            }}
            className="absolute top-1/2 right-2 -translate-y-1/2 px-1 text-lg leading-none text-[#6c757d] hover:text-[#212529]"
          >
            ×
          </button>
        ) : (
          <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[.6rem] text-[#6c757d]">▼</span>
        )}
      </div>
      {open && (
        <div className="absolute z-50 mt-0.5 w-full min-w-[14rem] rounded-[.375rem] border border-[#dee2e6] bg-white shadow-lg">
          <div className="p-2">
            <input
              ref={input}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setHi(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, list.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (list[hi]) pick(String(list[hi].id));
                } else if (e.key === "Escape") setOpen(false);
              }}
              className="block w-full rounded-[.25rem] border border-[#dee2e6] px-2 py-1 text-sm outline-none focus:border-[#86b7fe]"
            />
          </div>
          <ul className="max-h-64 overflow-auto py-1 text-[.9rem]">
            {list.length === 0 && (
              <li className="px-3 py-1.5 text-[#6c757d]">{typeToSearch && !q.trim() ? "নাম বা মোবাইল নম্বর লিখুন…" : "কিছু পাওয়া যায়নি"}</li>
            )}
            {list.map((o, i) => (
              <li
                key={o.id}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(String(o.id));
                }}
                ref={i === hi ? scrollHi : undefined}
                  className={`cursor-pointer px-3 py-1.5 ${i === hi ? "bg-[#e9f2ff] text-[#0a58ca]" : ""} ${String(o.id) === value ? "font-semibold" : ""}`}
              >
                {o.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
