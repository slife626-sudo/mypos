"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/components/DocEditor";

type Acct = { id: number; label: string; party: "customer" | "supplier" | null };
type Party = { id: number; name: string };
type Row = { accountId: string; partyId: string; debit: string; credit: string; note: string };

const n = (s: string) => Number(String(s).replace(/,/g, "")) || 0;
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const empty = (): Row => ({ accountId: "", partyId: "", debit: "", credit: "", note: "" });

export function JournalEditor({
  action,
  lang,
  today,
  accounts,
  customers,
  suppliers,
  initialRows,
  initialMemo,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  lang: "bn" | "en";
  today: string;
  accounts: Acct[];
  customers: Party[];
  suppliers: Party[];
  initialRows?: Row[];
  initialMemo?: string;
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [docDate, setDocDate] = useState(today);
  const [memo, setMemo] = useState(initialMemo ?? "");
  const [rows, setRows] = useState<Row[]>(initialRows ?? [empty(), empty()]);

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const dr = rows.reduce((a, r) => a + n(r.debit), 0);
  const cr = rows.reduce((a, r) => a + n(r.credit), 0);
  const diff = Math.round((dr - cr) * 100) / 100;

  /** এই লাইনে পার্থক্যটা বসিয়ে দুই দিক সমান করা */
  const balanceOn = (i: number) => {
    const r = rows[i];
    const restDr = dr - n(r.debit);
    const restCr = cr - n(r.credit);
    const d = Math.round((restDr - restCr) * 100) / 100;
    set(i, d > 0 ? { credit: String(d), debit: "" } : d < 0 ? { debit: String(-d), credit: "" } : { debit: "", credit: "" });
  };

  const payload = JSON.stringify({ docDate, memo, lines: rows });

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="payload" value={payload} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <div className="card grid grid-cols-1 gap-4 md:grid-cols-4">
        <div>
          <label className="label">{bn ? "তারিখ" : "Date"}</label>
          <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} required className="input" />
        </div>
        <div className="md:col-span-3">
          <label className="label">{bn ? "বিবরণ" : "Memo"}</label>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} className="input" />
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>{bn ? "খাত" : "Account"}</th>
              <th>{bn ? "কাস্টমার / সাপ্লায়ার" : "Party"}</th>
              <th className="w-36 text-right">{bn ? "ডেবিট" : "Debit"}</th>
              <th className="w-36 text-right">{bn ? "ক্রেডিট" : "Credit"}</th>
              <th>{bn ? "নোট" : "Note"}</th>
              <th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const a = accounts.find((x) => String(x.id) === r.accountId);
              const parties = a?.party === "customer" ? customers : a?.party === "supplier" ? suppliers : null;
              return (
                <tr key={i}>
                  <td className="text-gray-400">{i + 1}</td>
                  <td>
                    <select value={r.accountId} onChange={(e) => set(i, { accountId: e.target.value, partyId: "" })} className="input min-w-56">
                      <option value="">—</option>
                      {accounts.map((x) => (
                        <option key={x.id} value={x.id}>{x.label}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {parties ? (
                      <select value={r.partyId} onChange={(e) => set(i, { partyId: e.target.value })} className="input min-w-44">
                        <option value="">—</option>
                        {parties.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td>
                    <input value={r.debit} onChange={(e) => set(i, { debit: e.target.value, credit: e.target.value ? "" : r.credit })} inputMode="decimal" className="input text-right tabular-nums" />
                  </td>
                  <td>
                    <input value={r.credit} onChange={(e) => set(i, { credit: e.target.value, debit: e.target.value ? "" : r.debit })} inputMode="decimal" className="input text-right tabular-nums" />
                  </td>
                  <td>
                    <input value={r.note} onChange={(e) => set(i, { note: e.target.value })} maxLength={300} className="input" />
                  </td>
                  <td className="whitespace-nowrap">
                    <button type="button" onClick={() => balanceOn(i)} className="px-1 text-xs text-brand hover:underline" title={bn ? "এই লাইনে পার্থক্য বসাও" : "Put the difference here"}>
                      ⇄ {bn ? "মেলাও" : "Balance"}
                    </button>
                    <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="px-1 text-red-600" aria-label="Remove">
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={3}>
                <button type="button" onClick={() => setRows((x) => [...x, empty()])} className="btn-outline text-sm font-normal">
                  + {bn ? "লাইন" : "Line"}
                </button>
              </td>
              <td className="text-right tabular-nums">{fmt(dr)}</td>
              <td className="text-right tabular-nums">{fmt(cr)}</td>
              <td colSpan={2} className={diff === 0 ? "text-green-700" : "text-red-600"}>
                {diff === 0 ? (bn ? "✓ সমান" : "✓ Balanced") : `${bn ? "পার্থক্য" : "Difference"}: ${fmt(Math.abs(diff))}`}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex justify-end">
        <button disabled={pending || diff !== 0 || dr === 0} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
          {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "সেভ করুন" : "Save"}
        </button>
      </div>
    </form>
  );
}
