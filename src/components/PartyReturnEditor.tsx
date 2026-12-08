"use client";

import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState } from "react";
import { SearchSelect } from "@/components/SearchSelect";
import type { ActionState } from "@/components/DocEditor";

export type CrLine = { lineId: number; saleId: number; no: string; date: string; itemId: number; sku: string; name: string; qty: number; returned: number; unit: number };

const n = (s: string | undefined) => {
  const v = Number(String(s ?? "").replace(/,/g, ""));
  return Number.isFinite(v) && v > 0 ? v : 0;
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const METHODS = [
  { v: "cash", bn: "নগদ", en: "Cash" },
  { v: "bkash", bn: "বিকাশ", en: "bKash" },
  { v: "nagad", bn: "নগদ (মোবাইল)", en: "Nagad" },
  { v: "bank", bn: "ব্যাংক", en: "Bank" },
  { v: "card", bn: "কার্ড", en: "Card" },
];

/**
 * কাস্টমার ধরে ফেরত: প্রতিটা বইয়ের মোট ফেরত পরিমাণ দিলে সবচেয়ে পুরনো ইনভয়েস থেকে ভাগ হয়;
 * ভাগ হাতে বদলানো যায়। ডেলিভারি/সার্ভিস চার্জ ফেরত ইনভয়েস ধরে টিক দিয়ে।
 */
export function PartyReturnEditor({
  kind = "customer",
  lang,
  customers,
  customer,
  lines,
  charges,
  today,
  action,
  stock,
}: {
  kind?: "customer" | "supplier";
  lang: "bn" | "en";
  customers: { id: number; name: string; phone: string | null }[];
  customer: { id: number; name: string; phone: string | null } | null;
  lines: CrLine[];
  charges: { saleId: number; no: string; left: number }[];
  today: string;
  action: ((prev: ActionState, fd: FormData) => Promise<ActionState>) | null;
  /** সাপ্লায়ার ফেরত: বর্তমান স্টক (আইটেম → পরিমাণ) */
  stock?: Record<number, number>;
}) {
  const bn = lang === "bn";
  const cust = kind === "customer";
  const base = cust ? "/sales/returns/customer?customer=" : "/purchases/returns/supplier?supplier=";
  const router = useRouter();
  const noop = async () => null;
  const [state, formAction, pending] = useActionState(action ?? noop, null);
  const [alloc, setAlloc] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("");
  const [docDate, setDocDate] = useState(today);
  const [method, setMethod] = useState("cash");
  const [refunded, setRefunded] = useState("0");
  const [note, setNote] = useState("");
  const [chargeOn, setChargeOn] = useState<Record<number, boolean>>({});

  // বই ধরে (লাইনগুলো পুরনো থেকে নতুন ক্রমে)
  const items = useMemo(() => {
    const m = new Map<number, { itemId: number; sku: string; name: string; lines: CrLine[] }>();
    for (const l of lines) {
      const g = m.get(l.itemId) ?? { itemId: l.itemId, sku: l.sku, name: l.name, lines: [] };
      g.lines.push(l);
      m.set(l.itemId, g);
    }
    return [...m.values()];
  }, [lines]);

  const avail = (l: CrLine) => Math.max(0, r3(l.qty - l.returned));
  const itemQty = (it: (typeof items)[number]) => r3(it.lines.reduce((a, l) => a + n(alloc[l.lineId]), 0));
  // মোট পরিমাণ → সবচেয়ে পুরনো ইনভয়েস থেকে ভাগ
  const setItemTotal = (it: (typeof items)[number], v: string) => {
    let left = n(v);
    const next = { ...alloc };
    for (const l of it.lines) {
      const take = Math.min(left, avail(l));
      next[l.lineId] = take > 0 ? String(r3(take)) : "";
      left = r3(left - take);
    }
    setAlloc(next);
  };

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? items.filter((it) => it.name.toLowerCase().includes(f) || it.sku.toLowerCase().includes(f)) : items;
  }, [items, filter]);

  const lineAmt = (l: CrLine) => n(alloc[l.lineId]) * l.unit;
  const goods = lines.reduce((a, l) => a + lineAmt(l), 0);
  const touched = new Set(lines.filter((l) => n(alloc[l.lineId]) > 0).map((l) => l.saleId));
  const chargeList = charges.filter((c) => touched.has(c.saleId));
  const chargeTotal = chargeList.reduce((a, c) => a + (chargeOn[c.saleId] ? c.left : 0), 0);
  const total = goods + chargeTotal;
  const over = lines.some((l) => n(alloc[l.lineId]) > avail(l) + 0.0005);
  const overStock = Boolean(stock) && items.some((it) => itemQty(it) > (stock?.[it.itemId] ?? 0) + 0.0005);

  const payload = JSON.stringify({
    docDate,
    note,
    method,
    refunded,
    lines: lines.filter((l) => n(alloc[l.lineId]) > 0).map((l) => ({ lineId: l.lineId, qty: alloc[l.lineId] })),
    charges: chargeList.filter((c) => chargeOn[c.saleId]).map((c) => c.saleId),
  });

  return (
    <form action={formAction} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <input type="hidden" name="payload" value={payload} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="card grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <label className="label">
            {cust ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার / প্রকাশনী" : "Supplier"} {bn ? "(নাম বা মোবাইল দিয়ে খুঁজুন)" : "(search name or mobile)"}
          </label>
          <SearchSelect
            name="_customer"
            placeholder={bn ? "বাছুন…" : "Select…"}
            options={customers.map((c) => ({ id: c.id, name: c.name + (c.phone ? ` — ${c.phone}` : "") }))}
            value={customer ? String(customer.id) : ""}
            onChange={(v) => router.push(v ? base + v : base.split("?")[0])}
            typeToSearch
          />
        </div>
        <div>
          <label className="label">{bn ? "ফেরতের তারিখ" : "Return date"}</label>
          <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="input" required />
        </div>
      </div>

      {!customer && (
        <p className="card text-sm text-gray-500">
          {cust
            ? bn
              ? "আগে কাস্টমার বাছাই করুন — তার কেনা সব বই এখানে আসবে।"
              : "Pick a customer first."
            : bn
              ? "আগে সাপ্লায়ার বাছাই করুন — তার থেকে কেনা সব বই এখানে আসবে।"
              : "Pick a supplier first."}
        </p>
      )}
      {customer && !items.length && <p className="card text-sm text-gray-500">{bn ? (cust ? "এই কাস্টমারের কোনো বিক্রয় নেই।" : "এই সাপ্লায়ার থেকে কোনো ক্রয় নেই।") : "Nothing to return."}</p>}

      {customer && items.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="card overflow-x-auto p-0">
            <div className="border-b px-4 py-3">
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={bn ? "বইয়ের নাম বা কোড/বারকোড দিয়ে খুঁজুন…" : "Filter by title or code…"} className="input" autoFocus />
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{bn ? "বই" : "Item"}</th>
                  <th className="text-right">{bn ? "মোট কেনা" : "Bought"}</th>
                  {stock && <th className="text-right">{bn ? "স্টকে আছে" : "In stock"}</th>}
                  <th className="text-right">{bn ? "আগে ফেরত" : "Returned"}</th>
                  <th className="text-right">{bn ? "ফেরতযোগ্য" : "Returnable"}</th>
                  <th className="w-36 text-right">{bn ? "এখন ফেরত" : "Return now"}</th>
                  <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((it) => {
                  const bought = r3(it.lines.reduce((a, l) => a + l.qty, 0));
                  const ret = r3(it.lines.reduce((a, l) => a + l.returned, 0));
                  const can = r3(bought - ret);
                  const q = itemQty(it);
                  const amt = it.lines.reduce((a, l) => a + lineAmt(l), 0);
                  return [
                    <tr key={it.itemId} className={can <= 0 ? "opacity-50" : q > 0 ? "bg-blue-50/40" : ""}>
                      <td>
                        <div>{it.name}</div>
                        <div className="font-mono text-xs text-gray-500">
                          {it.sku} · {it.lines.length} {bn ? "টি ইনভয়েস" : "invoices"}
                        </div>
                      </td>
                      <td className="text-right tabular-nums">{bought}</td>
                      {stock && (
                        <td className={`text-right tabular-nums ${q > (stock[it.itemId] ?? 0) + 0.0005 ? "font-semibold text-red-600" : "text-gray-600"}`}>{stock[it.itemId] ?? 0}</td>
                      )}
                      <td className="text-right text-gray-500 tabular-nums">{ret || ""}</td>
                      <td className="text-right font-semibold tabular-nums">{can}</td>
                      <td>
                        <input
                          value={q ? String(q) : ""}
                          disabled={can <= 0}
                          onChange={(e) => setItemTotal(it, e.target.value)}
                          inputMode="decimal"
                          placeholder="0"
                          className={`input text-right tabular-nums ${q > can + 0.0005 ? "border-red-500" : ""}`}
                        />
                      </td>
                      <td className="text-right tabular-nums">{amt ? fmt(amt) : ""}</td>
                    </tr>,
                    q > 0 && (
                      <tr key={it.itemId + "-d"} className="bg-gray-50/70">
                        <td colSpan={stock ? 7 : 6} className="py-1.5">
                          <div className="flex flex-wrap gap-2 pl-4 text-xs">
                            <span className="self-center text-gray-500">{bn ? "ইনভয়েস অনুযায়ী ভাগ (পুরনো আগে):" : "Split by invoice (oldest first):"}</span>
                            {it.lines
                              .filter((l) => avail(l) > 0 || n(alloc[l.lineId]) > 0)
                              .map((l) => (
                                <label key={l.lineId} className="flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1">
                                  <span className="font-semibold">{l.no}</span>
                                  <span className="text-gray-500">
                                    {l.date} · {bn ? "বাকি" : "left"} {avail(l)} · ৳{fmt(l.unit)}
                                  </span>
                                  <input
                                    value={alloc[l.lineId] ?? ""}
                                    onChange={(e) => setAlloc((a) => ({ ...a, [l.lineId]: e.target.value }))}
                                    inputMode="decimal"
                                    className={`w-14 rounded border px-1 py-0.5 text-right tabular-nums ${n(alloc[l.lineId]) > avail(l) + 0.0005 ? "border-red-500" : "border-gray-300"}`}
                                  />
                                </label>
                              ))}
                          </div>
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>

          <aside className="space-y-4 xl:sticky xl:top-4">
            {chargeList.length > 0 && (
              <div className="card space-y-2 text-sm">
                <div className="font-semibold">{bn ? "ডেলিভারি / সার্ভিস চার্জ" : "Delivery / service charge"}</div>
                <p className="text-xs text-gray-500">
                  {bn
                    ? "ডেলিভারি বুকিংয়ের আগেই বাতিল হলে টিক দিন — চার্জও ফেরত হবে। বুকিংয়ের পরে ফেরত হলে টিক দেবেন না।"
                    : "Tick only if cancelled before the delivery was booked."}
                </p>
                {chargeList.map((c) => (
                  <label key={c.saleId} className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${chargeOn[c.saleId] ? "border-amber-400 bg-amber-50" : "border-gray-200"}`}>
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={Boolean(chargeOn[c.saleId])} onChange={(e) => setChargeOn((m) => ({ ...m, [c.saleId]: e.target.checked }))} className="h-4 w-4" />
                      {c.no}
                    </span>
                    <span className="tabular-nums">৳ {fmt(c.left)}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="card space-y-2 text-sm">
              <div className="flex justify-between">
                <span>{cust ? (bn ? "বইয়ের দাম" : "Books") : bn ? "বইয়ের কেনা দাম" : "Books (cost)"}</span>
                <span className="tabular-nums">{fmt(goods)}</span>
              </div>
              {chargeTotal > 0 && (
                <div className="flex justify-between">
                  <span>{bn ? "চার্জ ফেরত" : "Charge refund"}</span>
                  <span className="tabular-nums">{fmt(chargeTotal)}</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>{bn ? "ফেরতের মোট" : "Return total"}</span>
                <span className="tabular-nums">{fmt(total)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>{cust ? (bn ? "নগদ ফেরতের মাধ্যম" : "Refund via") : bn ? "টাকা যেভাবে পেলাম" : "Received via"}</span>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="input w-36">
                  {METHODS.map((m) => (
                    <option key={m.v} value={m.v}>{m[lang]}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>{cust ? (bn ? "নগদ ফেরত" : "Cash refund") : bn ? "সাপ্লায়ার থেকে নগদ পেলাম" : "Cash received"}</span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => setRefunded(total.toFixed(2))} className="btn-outline px-2 text-xs">{bn ? "পুরোটা" : "All"}</button>
                  <input value={refunded} onChange={(e) => setRefunded(e.target.value)} inputMode="decimal" className="input w-28 text-right tabular-nums" />
                </div>
              </div>
              <div className="flex justify-between text-green-700">
                <span>{cust ? (bn ? "বাকি থেকে কাটা যাবে" : "Adjusted against due") : bn ? "দেনা থেকে কাটা যাবে" : "Adjusted against payable"}</span>
                <span className="tabular-nums">{fmt(Math.max(0, total - n(refunded)))}</span>
              </div>
              <div>
                <label className="label">{bn ? "নোট" : "Note"}</label>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input" />
              </div>
            </div>
            <button disabled={pending || total <= 0 || over || overStock || !action} className="btn-primary w-full justify-center py-2.5 text-base disabled:opacity-50">
              {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "ফেরত সেভ করুন" : "Save return"}
            </button>
            {over && <p className="text-xs text-red-600">{bn ? "লাল ঘরে ফেরতযোগ্যের চেয়ে বেশি দেওয়া হয়েছে" : "Red boxes exceed the returnable quantity"}</p>}
            {overStock && <p className="text-xs text-red-600">{bn ? "কিছু বই স্টকে যত আছে তার বেশি ফেরত দেওয়া হচ্ছে (লাল)" : "Some items exceed the stock on hand (red)"}</p>}
          </aside>
        </div>
      )}
    </form>
  );
}
