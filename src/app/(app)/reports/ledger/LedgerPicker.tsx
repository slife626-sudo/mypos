"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SearchSelect } from "@/components/SearchSelect";

type Kind = "account" | "customer" | "supplier";
export type LedgerOpt = { id: number; name: string; phone?: string | null; code?: string };

const BADGE: Record<Kind, { bn: string; en: string; cls: string }> = {
  account: { bn: "খাত", en: "Account", cls: "bg-gray-100 text-gray-700" },
  customer: { bn: "কাস্টমার", en: "Customer", cls: "bg-blue-50 text-blue-700" },
  supplier: { bn: "সাপ্লায়ার", en: "Supplier", cls: "bg-violet-50 text-violet-700" },
};

/**
 * "লেজার" ঘর = সার্চ বক্স: খাত, কাস্টমার, সাপ্লায়ার — নাম, মোবাইল বা কোড দিয়ে খুঁজে বাছাই করলেই লেজার খোলে।
 * পাশের ঘরে বাছাই করা খাত/কাস্টমার/সাপ্লায়ার দেখায় (সেখান থেকেও বদলানো যায়)।
 */
export function LedgerPicker({ kind, id, lists, lang }: { kind: Kind; id: string; lists: Record<Kind, LedgerOpt[]>; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const all = useMemo(
    () => (["customer", "supplier", "account"] as Kind[]).flatMap((k) => lists[k].map((o) => ({ ...o, k, key: `${k}:${o.id}` }))),
    [lists],
  );
  const [k, setK] = useState<Kind>(kind);
  const [v, setV] = useState(id);
  const cur = all.find((o) => o.k === k && String(o.id) === v) ?? null;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const typeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const hits = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return all.slice(0, 60);
    const d = f.replace(/\D/g, "");
    return all
      .filter((o) => o.name.toLowerCase().includes(f) || (o.code ?? "").toLowerCase().startsWith(f) || (d.length >= 3 && (o.phone ?? "").replace(/\D/g, "").includes(d)))
      .slice(0, 60);
  }, [all, q]);

  const choose = (o: (typeof all)[number]) => {
    setK(o.k);
    setV(String(o.id));
    setQ("");
    setOpen(false);
    // বাছাই করলেই লেজার দেখাও
    setTimeout(() => typeRef.current?.form?.requestSubmit(), 0);
  };

  const L: Record<Kind, string> = { account: bn ? "হিসাবের খাত" : "Account", customer: bn ? "কাস্টমার" : "Customer", supplier: bn ? "সাপ্লায়ার" : "Supplier" };
  return (
    <>
    <div ref={box} className="relative w-80 max-w-full">
      <label className="label">{bn ? "লেজার" : "Ledger of"}</label>
      <input ref={typeRef} type="hidden" name="type" value={k} />
      <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 fill-none stroke-gray-400 [stroke-linecap:round] [stroke-width:2]">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setHi(0);
          }}
          onFocus={() => {
            setQ("");
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setHi((h) => Math.min(h + 1, hits.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && hits[hi]) choose(hits[hi]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={bn ? "নাম, মোবাইল বা খাতের কোড লিখুন…" : "Name, mobile or account code…"}
          className="input pl-9"
        />
      </div>
      {open && (
        <div className="absolute z-40 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
          {hits.length === 0 && <div className="px-3 py-2 text-gray-500">{bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}</div>}
          {hits.map((o, i) => (
            <button
              key={o.key}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o);
              }}
              onMouseEnter={() => setHi(i)}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left ${i === hi ? "bg-blue-50" : ""}`}
            >
              <span className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${BADGE[o.k].cls}`}>{BADGE[o.k][lang]}</span>
              <span className="truncate">{o.name}</span>
              {o.phone && <span className="ml-auto shrink-0 text-xs text-gray-500">{o.phone}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
    <div className="w-80 max-w-full">
      <label className="label">
        {L[k]}
        {cur && <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${BADGE[cur.k].cls}`}>{BADGE[cur.k][lang]}</span>}
      </label>
      <SearchSelect
        key={k}
        name="id"
        placeholder={bn ? "বাছুন…" : "Select…"}
        options={lists[k].map((o) => ({ id: o.id, name: o.name + (o.phone ? ` — ${o.phone}` : "") }))}
        value={v}
        onChange={setV}
      />
    </div>
    </>
  );
}
