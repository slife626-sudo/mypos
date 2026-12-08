"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import type { ActionState } from "@/components/DocEditor";

export type RecvLine = { id: number; name: string; meta: string; unit: string; sent: number; condition: string; price: number };

const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ReceiveForm({
  id,
  lang,
  lines,
  today,
  minDate,
  action,
}: {
  id: number;
  lang: "bn" | "en";
  lines: RecvLine[];
  today: string;
  minDate: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [date, setDate] = useState(today < minDate ? minDate : today);
  const [note, setNote] = useState("");
  const [rec, setRec] = useState<Record<number, string>>(() => Object.fromEntries(lines.map((l) => [l.id, String(l.sent)])));
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  const num = (s: string | undefined) => {
    const x = Number(s);
    return Number.isFinite(x) ? x : NaN;
  };
  const stats = useMemo(() => {
    let sent = 0, got = 0, shortLines = 0, bad = false;
    for (const l of lines) {
      const r = num(rec[l.id]);
      if (!(r >= 0) || r > l.sent + 1e-9) bad = true;
      sent += l.sent;
      got += Number.isFinite(r) ? r : 0;
      if (r < l.sent - 1e-9) shortLines++;
    }
    return { sent, got, short: sent - got, shortLines, bad };
  }, [lines, rec]);

  const allFull = () => setRec(Object.fromEntries(lines.map((l) => [l.id, String(l.sent)])));
  const payload = JSON.stringify({ id, date, note, lines: lines.map((l) => ({ lineId: l.id, qty: rec[l.id] })) });
  const doneCount = Object.values(checked).filter(Boolean).length;

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const msg =
          stats.short > 0
            ? bn
              ? `${fq(stats.short)} কপি ঘাটতি — এগুলো প্রেরকের স্টকে ফেরত যাবে। গ্রহণ নিশ্চিত করবেন?`
              : `${fq(stats.short)} short — these go back to the sender's stock. Confirm receive?`
            : bn
              ? "সব মাল বুঝে পেয়েছেন — গ্রহণ নিশ্চিত করবেন?"
              : "All goods received — confirm?";
        if (!confirm(msg)) e.preventDefault();
      }}
      className="space-y-3"
    >
      <input type="hidden" name="payload" value={payload} />

      <div className="card grid gap-3 p-3 sm:grid-cols-[180px_1fr_auto]">
        <div>
          <label className="label">{bn ? "গ্রহণের তারিখ" : "Receive date"}</label>
          <input type="date" className="input" value={date} min={minDate} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="label">{bn ? "গ্রহণের নোট (ঐচ্ছিক)" : "Receive note (optional)"}</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={bn ? "যেমন: ২টি বই ভেজা অবস্থায় পাওয়া গেছে" : "e.g. 2 books arrived wet"} />
        </div>
        <div className="flex items-end">
          <button type="button" onClick={allFull} className="btn-outline whitespace-nowrap">
            ✓ {bn ? "সব পুরো পেয়েছি" : "All received in full"}
          </button>
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr className="[&_th]:px-3 [&_th]:py-2.5">
              <th className="w-10 text-center" title={bn ? "মিলিয়ে দেখার টিক" : "Tick while checking"}>✔</th>
              <th className="w-8 text-center">#</th>
              <th className="text-left">{bn ? "বই / আইটেম" : "Book / item"}</th>
              <th className="text-center">{bn ? "অবস্থা" : "Condition"}</th>
              <th className="text-right">{bn ? "পাঠানো" : "Sent"}</th>
              <th className="w-32 text-center">{bn ? "পাওয়া গেছে" : "Received"}</th>
              <th className="text-right">{bn ? "ঘাটতি" : "Short"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {lines.map((l, i) => {
              const r = num(rec[l.id]);
              const bad = !(r >= 0) || r > l.sent + 1e-9;
              const sh = Number.isFinite(r) ? l.sent - r : 0;
              return (
                <tr key={l.id} className={bad ? "bg-red-50" : sh > 1e-9 ? "bg-amber-50/70" : checked[l.id] ? "bg-emerald-50/50" : ""}>
                  <td className="text-center">
                    <input type="checkbox" className="h-4 w-4" checked={!!checked[l.id]} onChange={(e) => setChecked((c) => ({ ...c, [l.id]: e.target.checked }))} />
                  </td>
                  <td className="text-center text-gray-500">{i + 1}</td>
                  <td>
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-gray-500">{l.meta}</div>
                  </td>
                  <td className="text-center">
                    {l.condition === "damaged" ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{bn ? "ক্ষতিগ্রস্ত" : "Damaged"}</span>
                    ) : (
                      <span className="text-xs text-gray-500">{bn ? "ভালো" : "Good"}</span>
                    )}
                  </td>
                  <td className="text-right font-semibold tabular-nums">
                    {fq(l.sent)} <span className="text-xs font-normal text-gray-500">{l.unit}</span>
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max={l.sent}
                      step="any"
                      className={`input text-center tabular-nums ${bad ? "border-red-400 ring-1 ring-red-300" : ""}`}
                      value={rec[l.id] ?? ""}
                      onChange={(e) => setRec((m) => ({ ...m, [l.id]: e.target.value }))}
                    />
                  </td>
                  <td className={`text-right tabular-nums ${sh > 1e-9 ? "font-semibold text-amber-700" : "text-gray-300"}`}>{sh > 1e-9 ? fq(sh) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-semibold">
            <tr className="[&_td]:px-3 [&_td]:py-2.5">
              <td colSpan={4} className="text-right">
                {bn ? "মোট" : "Total"}
                <span className="ml-2 text-xs font-normal text-gray-500">
                  ({bn ? "মিলানো হয়েছে" : "checked"} {doneCount}/{lines.length})
                </span>
              </td>
              <td className="text-right tabular-nums">{fq(stats.sent)}</td>
              <td className="text-center tabular-nums">{fq(stats.got)}</td>
              <td className={`text-right tabular-nums ${stats.short > 1e-9 ? "text-amber-700" : "text-gray-400"}`}>{stats.short > 1e-9 ? fq(stats.short) : "—"}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {stats.short > 1e-9 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {bn
            ? `${stats.shortLines}টি লাইনে মোট ${fq(stats.short)} কপি কম এসেছে। গ্রহণ করলে ঘাটতির কপিগুলো প্রেরক ওয়্যারহাউসের স্টকে ফেরত যাবে। হারিয়ে গিয়ে থাকলে পরে প্রেরক ওয়্যারহাউসে স্টক সমন্বয় করে নিন।`
            : `${fq(stats.short)} short on ${stats.shortLines} line(s). Short quantities go back to the sender's stock. If lost, adjust stock at the sender later.`}
        </p>
      )}
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary" disabled={pending || stats.bad}>
          {pending ? (bn ? "গ্রহণ হচ্ছে…" : "Receiving…") : bn ? "✓ গ্রহণ নিশ্চিত করুন" : "✓ Confirm receive"}
        </button>
        <Link href={`/transfers/${id}`} className="btn-outline">
          {bn ? "বাতিল" : "Cancel"}
        </Link>
        <span className="ml-auto text-xs text-gray-500">
          {bn ? "মুদ্রিত মূল্যে পাওয়া মাল:" : "Received value at MRP:"} ৳ {fmt(lines.reduce((a, l) => a + (Number(rec[l.id]) || 0) * l.price, 0))}
        </span>
      </div>
    </form>
  );
}
