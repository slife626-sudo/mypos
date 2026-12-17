"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type Row = { id: number; name: string; phone: string | null; address: string | null; prev: number; added: number; paid: number; balance: number; lastDate: string; old: boolean };
type SortKey = "name" | "address" | "prev" | "added" | "paid" | "balance";

const BN = "০১২৩৪৫৬৭৮৯";

/** বাংলাদেশি মোবাইল নম্বর → আন্তর্জাতিক (8801XXXXXXXXX) */
function intl(phone: string): string | null {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("01")) d = "88" + d;
  else if (d.length === 10 && d.startsWith("1")) d = "880" + d;
  return d.length >= 11 ? d : null;
}

function Contact({ phone, name, balance, cust, bn }: { phone: string | null; name: string; balance: number; cust: boolean; bn: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const num = phone ? intl(phone) : null;
  if (!phone || !num) return <span className="inline-flex h-8 w-8 items-center justify-center text-gray-300" title={bn ? "ফোন নম্বর নেই" : "No phone"}>—</span>;
  const amt = Math.abs(balance).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const msg =
    cust && balance > 0
      ? bn
        ? `আসসালামু আলাইকুম ${name}, আপনার হিসাবে বর্তমানে ৳${amt} বাকি আছে। অনুগ্রহ করে পরিশোধ করবেন। ধন্যবাদ।`
        : `Dear ${name}, your current due is ৳${amt}. Kindly arrange payment. Thank you.`
      : bn
        ? `আসসালামু আলাইকুম ${name},`
        : `Hello ${name},`;
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} title={bn ? "যোগাযোগ" : "Contact"} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-green-600 text-green-700 hover:bg-green-600 hover:text-white">
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
          <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-lg border border-gray-200 bg-white text-left text-sm shadow-lg">
          <div className="border-b px-3 py-2 text-xs text-gray-500">{phone}</div>
          <a href={`tel:+${num}`} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50">📞 {bn ? "কল করুন" : "Call"}</a>
          <a href={`https://wa.me/${num}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50">
            <span className="text-green-600">●</span> WhatsApp {cust && balance > 0 ? (bn ? "(বাকির মেসেজসহ)" : "(due reminder)") : ""}
          </a>
          <a href={`sms:+${num}?body=${encodeURIComponent(msg)}`} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50">✉️ SMS</a>
        </div>
      )}
    </div>
  );
}

export function DuesTable({ rows, kind, lang, from, to, canCollect }: { rows: Row[]; kind: "customer" | "supplier"; lang: "bn" | "en"; from: string; to: string; canCollect: boolean }) {
  const bn = lang === "bn";
  const cust = kind === "customer";
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: "balance", desc: true });
  const dig = (s: string) => (bn ? s.replace(/\d/g, (d) => BN[Number(d)]) : s);
  const f = (v: number) => dig(Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const signed = (v: number) => (Math.round(v * 100) === 0 ? dig("0.00") : v < 0 ? `(${f(v)})` : f(v));

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? rows.filter((r) => r.name.toLowerCase().includes(s) || (r.address ?? "").toLowerCase().includes(s) || (r.phone ?? "").replace(/\D/g, "").includes(s.replace(/\D/g, "") || "\u0000")) : rows;
    const m = sort.desc ? -1 : 1;
    return [...list].sort((a, b) => (sort.k === "name" ? a.name.localeCompare(b.name) * m
        // ঠিকানা না থাকলে সবসময় শেষে
        : sort.k === "address" ? (a.address && b.address ? a.address.localeCompare(b.address) * m : Number(!a.address) - Number(!b.address))
        : (a[sort.k] - b[sort.k]) * m));
  }, [rows, q, sort]);
  const sum = (k: "prev" | "added" | "paid" | "balance") => shown.reduce((a, r) => a + r[k], 0);

  const H = ({ k, children, right }: { k: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={right ? "text-right" : ""}>
      <button type="button" onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "name" && k !== "address" }))} className="inline-flex items-center gap-1 font-semibold hover:text-brand">
        {children}
        <span className="text-[10px] text-gray-400">{sort.k === k ? (sort.desc ? "▼" : "▲") : "↕"}</span>
      </button>
    </th>
  );
  const iconBtn = "inline-flex h-8 w-8 items-center justify-center rounded-lg border";

  return (
    <div className="card overflow-visible p-0">
      <div className="no-print flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <div className="relative w-full max-w-sm">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 fill-none stroke-gray-400 [stroke-linecap:round] [stroke-width:2]">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bn ? "নাম, মোবাইল বা ঠিকানা দিয়ে খুঁজুন" : "Search by name, mobile or address"} className="input pl-9" />
        </div>
        <span className="text-sm text-gray-500">
          {dig(String(shown.length))} {bn ? "জন" : "parties"}
        </span>
      </div>
      <div className="overflow-x-auto md:overflow-visible">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-12">{bn ? "ক্রমিক" : "#"}</th>
              <H k="name">{bn ? "নাম" : "Name"}</H>
              <th>{bn ? "মোবাইল নম্বর" : "Mobile"}</th>
              <H k="address">{bn ? "ঠিকানা" : "Address"}</H>
              <H k="prev" right>{bn ? "পূর্বের জের" : "Previous"}</H>
              <H k="added" right>{cust ? (bn ? "নতুন বাকি" : "New due") : bn ? "নতুন দেনা" : "New payable"}</H>
              <H k="paid" right>{cust ? (bn ? "জমা" : "Received") : bn ? "পরিশোধ" : "Paid"}</H>
              <H k="balance" right>{bn ? "ব্যালান্স" : "Balance"}</H>
              <th className="no-print text-center">{bn ? "লেজার" : "Ledger"}</th>
              <th className="no-print text-center">{bn ? "যোগাযোগ" : "Contact"}</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={10} className="py-8 text-center text-gray-500">{q ? (bn ? "এই খোঁজে কেউ নেই" : "No match") : bn ? "কোনো বাকি নেই" : "Nothing outstanding"}</td>
              </tr>
            )}
            {shown.map((r, i) => (
              <tr key={r.id}>
                <td className="text-gray-400">{dig(String(i + 1))}</td>
                <td>
                  <Link href={`/reports/ledger?type=${kind}&id=${r.id}&from=${from}&to=${to}`} className="text-brand hover:underline">{r.name}</Link>
                  {r.old && <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">{bn ? "পুরনো" : "Old"}</span>}
                </td>
                <td className="whitespace-nowrap text-gray-600">{r.phone}</td>
                <td className="min-w-40 max-w-64 text-sm break-words text-gray-600">{r.address}</td>
                <td className="text-right tabular-nums">{signed(r.prev)}</td>
                <td className="text-right tabular-nums">{r.added ? f(r.added) : ""}</td>
                <td className="text-right text-green-700 tabular-nums">{r.paid ? f(r.paid) : ""}</td>
                <td className={`text-right font-semibold tabular-nums ${r.balance > 0.004 ? "text-red-600" : r.balance < -0.004 ? "text-green-700" : "text-gray-400"}`}>{signed(r.balance)}</td>
                <td className="no-print text-center">
                  <div className="inline-flex gap-1">
                    <Link href={`/reports/ledger?type=${kind}&id=${r.id}`} title={bn ? "পূর্ণ লেজার" : "Full ledger"} className={`${iconBtn} border-[#0d6efd] text-[#0d6efd] hover:bg-[#0d6efd] hover:text-white`}>
                      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                        <path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2zM9 8h6M9 12h6M9 16h4" />
                      </svg>
                    </Link>
                    {canCollect && r.balance > 0.004 && (
                      <Link href={`/vouchers/new?kind=${cust ? "receive" : "payment"}&party=${r.id}`} title={cust ? (bn ? "আদায় নিন" : "Receive") : bn ? "পরিশোধ করুন" : "Pay"} className={`${iconBtn} border-gray-400 text-gray-600 hover:bg-gray-600 hover:text-white`}>
                        ৳
                      </Link>
                    )}
                  </div>
                </td>
                <td className="no-print text-center">
                  <Contact phone={r.phone} name={r.name} balance={r.balance} cust={cust} bn={bn} />
                </td>
              </tr>
            ))}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
                <td colSpan={4}>{bn ? "মোট" : "Total"}</td>
                <td className="text-right tabular-nums">{signed(sum("prev"))}</td>
                <td className="text-right tabular-nums">{f(sum("added"))}</td>
                <td className="text-right text-green-700 tabular-nums">{f(sum("paid"))}</td>
                <td className="text-right text-red-600 tabular-nums">{signed(sum("balance"))}</td>
                <td className="no-print" colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
