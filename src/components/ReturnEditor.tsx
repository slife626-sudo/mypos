"use client";

import { useActionState, useMemo, useState } from "react";
import type { ActionState } from "./DocEditor";

export type ReturnSourceLine = {
  id: number;
  sku: string;
  name: string;
  qty: number;
  returned: number;
  lineTotal: number;
};

const L = {
  bn: {
    date: "ফেরতের তারিখ", item: "আইটেম", sold: "মূল পরিমাণ", returned: "আগে ফেরত", now: "এখন ফেরত", amount: "টাকা",
    total: "ফেরতের মোট", refund: "নগদ ফেরত", refundHint: "বাকি অংশ পার্টির হিসাবে সমন্বয় হবে", note: "নোট",
    save: "ফেরত সেভ করুন", saving: "সেভ হচ্ছে…", all: "সব",
  },
  en: {
    date: "Return date", item: "Item", sold: "Original qty", returned: "Returned before", now: "Return now", amount: "Amount",
    total: "Return total", refund: "Cash refund", refundHint: "The rest is adjusted against the party's balance", note: "Note",
    save: "Save return", saving: "Saving…", all: "All",
  },
};

const n = (s: string) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ReturnEditor({
  lang,
  action,
  lines,
  subtotal,
  total,
  today,
}: {
  lang: "bn" | "en";
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  lines: ReturnSourceLine[];
  subtotal: number;
  total: number;
  today: string;
}) {
  const t = L[lang];
  const [state, formAction, pending] = useActionState(action, null);
  const [docDate, setDocDate] = useState(today);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [refunded, setRefunded] = useState("0");
  const [note, setNote] = useState("");

  const factor = subtotal > 0 ? total / subtotal : 0;
  const amountOf = (l: ReturnSourceLine) => (l.qty > 0 ? (l.lineTotal / l.qty) * n(qty[l.id] ?? "0") * factor : 0);
  const retTotal = useMemo(() => lines.reduce((s, l) => s + amountOf(l), 0), [qty]); // eslint-disable-line react-hooks/exhaustive-deps

  const payload = JSON.stringify({
    docDate,
    refunded,
    note,
    lines: Object.entries(qty).map(([lineId, q]) => ({ lineId: Number(lineId), qty: q })),
  });

  return (
    <form action={formAction} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <input type="hidden" name="payload" value={payload} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="card max-w-xs">
        <label className="label">{t.date}</label>
        <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="input" required />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.item}</th>
              <th className="text-right">{t.sold}</th>
              <th className="text-right">{t.returned}</th>
              <th className="w-40 text-right">{t.now}</th>
              <th className="text-right">{t.amount}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const remaining = l.qty - l.returned;
              return (
                <tr key={l.id} className={remaining <= 0 ? "opacity-50" : ""}>
                  <td>
                    <div>{l.name}</div>
                    <div className="font-mono text-xs text-gray-500">{l.sku}</div>
                  </td>
                  <td className="text-right tabular-nums">{l.qty}</td>
                  <td className="text-right tabular-nums">{l.returned}</td>
                  <td>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={remaining <= 0}
                        onClick={() => setQty((q) => ({ ...q, [l.id]: String(remaining) }))}
                        className="btn-outline px-2 text-xs"
                      >
                        {t.all}
                      </button>
                      <input
                        value={qty[l.id] ?? ""}
                        disabled={remaining <= 0}
                        onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                        inputMode="decimal"
                        placeholder="0"
                        className="input text-right tabular-nums"
                      />
                    </div>
                  </td>
                  <td className="text-right tabular-nums">{fmt(amountOf(l))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="card">
          <label className="label">{t.note}</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="input" />
        </div>
        <div className="card space-y-3 text-sm">
          <div className="flex justify-between text-base font-bold">
            <span>{t.total}</span>
            <span className="tabular-nums">{fmt(retTotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>{t.refund}</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => setRefunded(retTotal.toFixed(2))} className="btn-outline px-2 text-xs">
                {t.all}
              </button>
              <input value={refunded} onChange={(e) => setRefunded(e.target.value)} inputMode="decimal" className="input w-36 text-right tabular-nums" />
            </div>
          </div>
          <p className="text-xs text-gray-500">{t.refundHint}</p>
        </div>
      </div>

      <div className="flex justify-end">
        <button disabled={pending} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
          {pending ? t.saving : t.save}
        </button>
      </div>
    </form>
  );
}
