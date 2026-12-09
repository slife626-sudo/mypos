"use client";

import { scrollHi } from "@/lib/ui-keys";
import { useEffect, useMemo, useRef, useState } from "react";

export type AcctOpt = { id: number; name: string; sysKey: string | null };
export type UserOpt = { k: "customer" | "supplier"; id: number; name: string; phone: string | null; address: string | null };

const meta = (u: UserOpt) => [u.address, u.phone].filter((v) => v && String(v).trim()).join(" · ");

/**
 * লেজারের ফিল্টার: খাত (Account) + ইউজার (কাস্টমার/সাপ্লায়ার — নাম, ফোন বা ঠিকানা দিয়ে খোঁজা)।
 * ইউজার খালি = সবাই। পাওনা খাতে সাপ্লায়ার বা দেনা খাতে কাস্টমার বাছলে খাত নিজে মিলিয়ে নেয়।
 */
export function LedgerPicker({
  accounts,
  users,
  accountId,
  user,
  lang,
}: {
  accounts: AcctOpt[];
  users: UserOpt[];
  accountId: number;
  user: { k: "customer" | "supplier"; id: number } | null;
  lang: "bn" | "en";
}) {
  const bn = lang === "bn";
  const [acc, setAcc] = useState(accountId);
  const [sel, setSel] = useState<UserOpt | null>(() => (user ? (users.find((u) => u.k === user.k && u.id === user.id) ?? null) : null));
  const [q, setQ] = useState(sel?.name ?? "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false);
        setQ(sel?.name ?? "");
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, sel]);

  const hits = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f || (sel && f === sel.name.toLowerCase())) return [];
    const d = f.replace(/\D/g, "");
    return users
      .filter((u) => u.name.toLowerCase().includes(f) || (u.address ?? "").toLowerCase().includes(f) || (d.length >= 3 && (u.phone ?? "").replace(/\D/g, "").includes(d)))
      .slice(0, 50);
  }, [users, q, sel]);

  const arId = accounts.find((a) => a.sysKey === "ar")?.id;
  const apId = accounts.find((a) => a.sysKey === "ap")?.id;
  const choose = (u: UserOpt | null) => {
    setSel(u);
    setQ(u?.name ?? "");
    setOpen(false);
    if (u && u.k === "customer" && acc === apId && arId) setAcc(arId);
    if (u && u.k === "supplier" && acc === arId && apId) setAcc(apId);
    setTimeout(() => hidden.current?.form?.requestSubmit(), 0);
  };

  const fld = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[.95rem] focus:border-slate-400 focus:ring-[3px] focus:ring-slate-400/20 focus:outline-none";
  const lbl = "mb-1 block text-[.72rem] tracking-[.02em] text-gray-500";

  return (
    <>
      <div className="min-w-[150px] flex-[1_1_150px]">
        <label className={lbl}>{bn ? "খাত (Account)" : "Account"}</label>
        <select name="account" value={acc} onChange={(e) => setAcc(Number(e.target.value))} className={fld}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </div>
      <div ref={box} className="relative min-w-[280px] flex-[2_1_280px]">
        <label className={lbl}>{bn ? "ইউজার (কাস্টমার / সাপ্লায়ার)" : "User"}</label>
        <input ref={hidden} type="hidden" name="type" value={sel?.k ?? ""} />
        <input type="hidden" name="id" value={sel?.id ?? ""} />
        <div className="relative">
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(e.target.value.trim() !== "");
              setHi(0);
              if (!e.target.value.trim()) setSel(null);
            }}
            onFocus={(e) => e.target.select()}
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
                else hidden.current?.form?.requestSubmit();
              } else if (e.key === "Escape") setOpen(false);
            }}
            placeholder={bn ? "সবাই — নাম, ফোন বা ঠিকানা লিখুন" : "All users — type a name, phone or address"}
            autoComplete="off"
            className={fld + " pr-8"}
          />
          {sel && (
            <button type="button" onClick={() => choose(null)} aria-label="clear" className="absolute top-1/2 right-2 -translate-y-1/2 px-1 text-gray-400 hover:text-gray-700">
              ×
            </button>
          )}
        </div>
        {sel && meta(sel) && <div className="mt-1 text-[.74rem] leading-tight text-gray-500">{meta(sel)}</div>}
        {open && (
          <div className="absolute z-40 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-gray-200 bg-white text-[.9rem] shadow-[0_8px_24px_rgba(0,0,0,.08)]">
            {hits.length === 0 && <div className="px-3 py-2 text-gray-500">{bn ? "কাউকে পাওয়া যায়নি" : "No match"}</div>}
            {hits.map((u, i) => (
              <button
                key={u.k + u.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(u);
                }}
                onMouseEnter={() => setHi(i)}
                ref={i === hi ? scrollHi : undefined}
                  className={`block w-full px-3 py-1.5 text-left ${i === hi ? "bg-blue-50" : ""}`}
              >
                <span className="flex items-center gap-2 font-semibold">
                  {u.name}
                  <span className={`rounded px-1.5 text-[10px] font-semibold ${u.k === "customer" ? "bg-blue-50 text-blue-700" : "bg-violet-50 text-violet-700"}`}>
                    {u.k === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}
                  </span>
                </span>
                {meta(u) && <span className="block truncate text-[.76rem] text-gray-500">{meta(u)}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
