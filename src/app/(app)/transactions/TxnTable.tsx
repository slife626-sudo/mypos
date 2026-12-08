"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { deleteTransaction } from "./actions";

export type TxnRow = {
  id: number;
  date: string;
  type: string;
  ref: string;
  desc: string;
  amount: number;
  href: string | null;
  editHref: string | null;
  refType: string;
  refId: number;
  canDelete: boolean;
};
type TypeMeta = Record<string, { label: string; tone: string; icon: string }>;

const BN = "০১২৩৪৫৬৭৮৯";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_BN = ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];

export function TxnTable({
  rows,
  lang,
  types,
  title,
  capped,
  back,
  manage,
}: {
  rows: TxnRow[];
  lang: "bn" | "en";
  types: TypeMeta;
  title: string;
  capped: boolean;
  back: string;
  manage: boolean;
}) {
  const bn = lang === "bn";
  const [q, setQ] = useState("");
  const dig = (s: string) => (bn ? s.replace(/\d/g, (d) => BN[Number(d)]) : s);
  const tk = (n: number) => "৳ " + dig(n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const day = (d: string) => dig(`${d.slice(8, 10)} ${(bn ? MON_BN : MON)[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`);

  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return rows;
    return rows.filter((r) =>
      [r.ref, r.desc, types[r.type]?.label ?? r.type, r.date, String(r.amount)].some((s) => s.toLowerCase().includes(f)),
    );
  }, [rows, q, types]);
  const total = shown.reduce((a, r) => a + r.amount, 0);

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Type", "Reference", "Description", "Amount"].join(","),
      ...shown.map((r) => [r.date, esc(types[r.type]?.label ?? r.type), esc(r.ref), esc(r.desc), r.amount.toFixed(2)].join(",")),
    ];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = title.replace(/[^\w-]+/g, "_") + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const btn = "rounded-md border border-[#d1d5db] bg-white px-3 py-[.3rem] text-[.8rem] font-medium text-[#374151] hover:bg-[#f3f4f6]";
  const iconBtn = "inline-flex h-8 w-9 items-center justify-center rounded-lg border";

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={exportCsv} className={btn}>Excel</button>
        <button type="button" onClick={() => window.print()} className={btn} title={bn ? "প্রিন্ট উইন্ডোতে 'Save as PDF' বাছুন" : "Choose 'Save as PDF'"}>PDF</button>
        <button type="button" onClick={() => window.print()} className={btn}>Print</button>
        <label className="ml-auto flex items-center gap-2 text-[.9rem] text-[#374151]">
          {bn ? "খুঁজুন:" : "Search:"}
          <input value={q} onChange={(e) => setQ(e.target.value)} className="w-56 rounded-md border border-[#d1d5db] px-2 py-[.35rem] text-sm focus:border-[#4f46e5] focus:outline-none" />
        </label>
      </div>
      <h2 className="hidden text-lg font-bold print:block">{title}</h2>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-[.92rem]">
          <thead>
            <tr className="border-b-2 border-[#e5e7eb] text-left text-[.74rem] font-semibold tracking-[.06em] text-[#374151] uppercase">
              <th className="px-3 py-2">{bn ? "তারিখ" : "Date"}</th>
              <th className="px-3 py-2">{bn ? "ধরন" : "Type"}</th>
              <th className="px-3 py-2">{bn ? "রেফারেন্স" : "Reference"}</th>
              <th className="px-3 py-2">{bn ? "বিবরণ" : "Description"}</th>
              <th className="px-3 py-2 text-right">{bn ? "টাকা" : "Amount"}</th>
              <th className="w-[1%] px-3 py-2 text-center whitespace-nowrap print:hidden">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const t = types[r.type];
              return (
                <tr key={r.id} className="border-b border-[#eef0f3] hover:bg-[#fafaff]">
                  <td className="px-3 py-[.65rem] whitespace-nowrap text-[#374151]">{day(r.date)}</td>
                  <td className="px-3 py-[.65rem]">
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-[.2rem] text-[.75rem] font-semibold whitespace-nowrap ${t?.tone ?? "bg-gray-100 text-gray-700"}`}>
                      {t && (
                        <svg viewBox="0 0 24 24" className="h-[1em] w-[1em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                          <path d={t.icon} />
                        </svg>
                      )}
                      {t?.label ?? r.type}
                    </span>
                  </td>
                  <td className="px-3 py-[.65rem] font-semibold whitespace-nowrap text-[#111827]">{r.ref}</td>
                  <td className="min-w-[200px] px-3 py-[.65rem] text-[#374151]">{r.desc}</td>
                  <td className="px-3 py-[.65rem] text-right font-semibold whitespace-nowrap tabular-nums">{tk(r.amount)}</td>
                  <td className="w-[1%] px-2 py-[.5rem] whitespace-nowrap print:hidden">
                    <div className="flex justify-center gap-1.5">
                      {r.href ? (
                        <Link href={r.href} title={bn ? "দেখুন" : "View"} className={`${iconBtn} border-[#4b5563] text-[#374151] hover:bg-[#4b5563] hover:text-white`}>
                          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-width:2]">
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </Link>
                      ) : (
                        <span className={`${iconBtn} border-[#e5e7eb] text-[#d1d5db]`}>—</span>
                      )}
                      {manage &&
                        (r.editHref ? (
                          <Link href={r.editHref} title={bn ? "এডিট" : "Edit"} className={`${iconBtn} border-[#0d6efd] text-[#0d6efd] hover:bg-[#0d6efd] hover:text-white`}>
                            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                              <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
                            </svg>
                          </Link>
                        ) : (
                          <span title={bn ? "এই ধরনের লেনদেন এডিট করা যায় না — মুছে নতুন করে দিন" : "Not editable — delete and re-enter"} className={`${iconBtn} cursor-not-allowed border-[#e5e7eb] text-[#d1d5db]`}>
                            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                              <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
                            </svg>
                          </span>
                        ))}
                      {manage && r.canDelete && (
                        <form
                          action={deleteTransaction}
                          onSubmit={(e) => {
                            const msg = bn
                              ? `${r.ref} মুছে ফেলবেন? হিসাব ও স্টক থেকে উঠে যাবে।`
                              : `Delete ${r.ref}? It will be removed from accounts and stock.`;
                            if (!window.confirm(msg)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="refType" value={r.refType} />
                          <input type="hidden" name="refId" value={r.refId} />
                          <input type="hidden" name="back" value={back} />
                          <button title={bn ? "মুছে ফেলুন" : "Delete"} className={`${iconBtn} border-[#dc3545] text-[#dc3545] hover:bg-[#dc3545] hover:text-white`}>
                            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                              <path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" />
                            </svg>
                          </button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#6b7280]">{bn ? "এই সময়ে কোনো লেনদেন নেই" : "No transactions in this range"}</td>
              </tr>
            )}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-[#e5e7eb]">
                <td colSpan={4} className="px-3 py-2 text-[.85rem] text-[#6b7280]">
                  {bn ? `মোট ${dig(String(shown.length))}টি এন্ট্রি` : `${shown.length} entries`}
                  {capped && (bn ? " (প্রথম ৩০০০টি দেখানো হচ্ছে — তারিখ ছোট করুন)" : " (first 3000 shown — narrow the dates)")}
                </td>
                <td className="px-3 py-2 text-right font-bold whitespace-nowrap tabular-nums">{tk(total)}</td>
                <td className="print:hidden" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
