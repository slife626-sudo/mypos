"use client";

import { useState } from "react";

/** টেবিলের সারি খোঁজা (পাতা রিলোড ছাড়া) */
export function RowSearch({ tableId, label }: { tableId: string; label: string }) {
  const [q, setQ] = useState("");
  const run = (v: string) => {
    setQ(v);
    const f = v.trim().toLowerCase();
    document.querySelectorAll<HTMLTableRowElement>(`#${tableId} tbody tr[data-row]`).forEach((tr) => {
      tr.style.display = !f || (tr.textContent ?? "").toLowerCase().includes(f) ? "" : "none";
    });
  };
  return (
    <label className="no-print flex items-center gap-2 text-sm text-gray-700">
      {label}
      <input value={q} onChange={(e) => run(e.target.value)} className="w-48 rounded-md border border-gray-300 px-2 py-1 text-sm focus:border-slate-400 focus:outline-none" />
    </label>
  );
}
