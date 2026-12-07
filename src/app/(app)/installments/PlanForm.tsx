"use client";

import { useActionState, useMemo, useState } from "react";
import type { ActionState } from "@/components/DocEditor";
import { scheduleDates } from "@/lib/installments-dates";

type Party = { id: number; name: string; phone: string | null; balance: number };
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PlanForm({
  action,
  lang,
  today,
  customers,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  lang: "bn" | "en";
  today: string;
  customers: Party[];
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [cid, setCid] = useState<number | "">("");
  const [filter, setFilter] = useState("");
  const [total, setTotal] = useState("");
  const [count, setCount] = useState("6");
  const [first, setFirst] = useState(today);
  const [interval, setIntv] = useState<"monthly" | "weekly">("monthly");

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? customers.filter((p) => p.name.toLowerCase().includes(f) || (p.phone ?? "").includes(f) || p.id === cid) : customers;
  }, [customers, filter, cid]);
  const cust = customers.find((c) => c.id === cid);

  // আগাম দেখার জন্য কিস্তির তালিকা (সার্ভারেও একই নিয়মে তৈরি হয়)
  const preview = useMemo(() => {
    const n = Math.floor(Number(count));
    const t = Math.round(Number(total) * 100);
    if (!(n >= 1 && n <= 120) || !(t > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return [];
    const each = Math.floor(t / n);
    const dates = scheduleDates(first, n, interval);
    return dates.map((d, i) => ({ d, amt: (i === n - 1 ? t - each * (n - 1) : each) / 100 }));
  }, [count, total, first, interval]);

  return (
    <form action={formAction} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="card space-y-4">
        {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
        <div>
          <label className="label">{bn ? "কাস্টমার" : "Customer"}</label>
          <div className="flex gap-2">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={bn ? "নাম/ফোন" : "Filter"} className="input w-36 shrink-0" />
            <select
              name="customerId"
              value={cid}
              onChange={(e) => {
                const id = Number(e.target.value) || "";
                setCid(id);
                const c = customers.find((x) => x.id === id);
                if (c && c.balance > 0 && !total) setTotal(c.balance.toFixed(2));
              }}
              required
              className="input"
            >
              <option value="">—</option>
              {shown.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` — ${p.phone}` : ""}
                  {p.balance > 0 ? ` (${bn ? "বাকি" : "due"} ৳${fmt(p.balance)})` : ""}
                </option>
              ))}
            </select>
          </div>
          {cust && cust.balance > 0 && (
            <p className="mt-1 text-sm text-red-600">
              {bn ? "বর্তমান বাকি: " : "Current due: "}৳ {fmt(cust.balance)}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">{bn ? "কিস্তিতে মোট টাকা" : "Total on installments"}</label>
            <input name="total" value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" required className="input text-right font-semibold tabular-nums" />
          </div>
          <div>
            <label className="label">{bn ? "ইনভয়েস নং (ঐচ্ছিক)" : "Invoice no (optional)"}</label>
            <input name="saleNo" placeholder="S-000123" className="input" />
          </div>
          <div>
            <label className="label">{bn ? "কিস্তির সংখ্যা" : "Number of installments"}</label>
            <input name="count" type="number" min={1} max={120} value={count} onChange={(e) => setCount(e.target.value)} required className="input" />
          </div>
          <div>
            <label className="label">{bn ? "কতদিন পরপর" : "Interval"}</label>
            <select name="interval" value={interval} onChange={(e) => setIntv(e.target.value as "monthly" | "weekly")} className="input">
              <option value="monthly">{bn ? "মাসিক" : "Monthly"}</option>
              <option value="weekly">{bn ? "সাপ্তাহিক" : "Weekly"}</option>
            </select>
          </div>
          <div>
            <label className="label">{bn ? "প্রথম কিস্তির তারিখ" : "First due date"}</label>
            <input name="firstDue" type="date" value={first} onChange={(e) => setFirst(e.target.value)} required className="input" />
          </div>
        </div>
        <div>
          <label className="label">{bn ? "নোট" : "Note"}</label>
          <textarea name="note" rows={2} className="input" />
        </div>
        <p className="text-xs text-gray-500">
          {bn
            ? "কিস্তির প্ল্যান শুধু আদায়ের সময়সূচি। বাকি টাকা আগেই কাস্টমারের হিসাবে আছে (বাকিতে বিক্রির সময়), তাই এখানে নতুন করে হিসাব লেখা হয় না।"
            : "The plan is only a collection schedule; the amount is already in the customer's balance."}
        </p>
        <div className="flex justify-end">
          <button disabled={pending} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
            {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "প্ল্যান সেভ করুন" : "Save plan"}
          </button>
        </div>
      </div>

      <div className="card p-0">
        <div className="border-b px-4 py-3 font-semibold">{bn ? "কিস্তির তালিকা (আগাম দেখা)" : "Schedule preview"}</div>
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{bn ? "তারিখ" : "Due date"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            {preview.length === 0 && (
              <tr>
                <td colSpan={3} className="py-6 text-center text-gray-500">{bn ? "টাকা ও সংখ্যা দিন" : "Enter total and count"}</td>
              </tr>
            )}
            {preview.map((p, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{p.d}</td>
                <td className="text-right tabular-nums">{fmt(p.amt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </form>
  );
}
