"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type PlanRow = { id: number; name: string; publisher: string | null; hist: ({ sent: number; sold: number } | null)[]; stock: number; suggest: number };
const n = (x: number) => (Math.round(x * 1000) / 1000).toLocaleString("bn-BD");

export function PlanTable({ fairId, years, rows }: { fairId: number; years: string[]; rows: PlanRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState<Record<number, string>>(Object.fromEntries(rows.map((r) => [r.id, String(r.suggest)])));
  const [f, setF] = useState("");
  const pick = rows.filter((r) => (Number(q[r.id]) || 0) > 0);
  const total = pick.reduce((s, r) => s + (Number(q[r.id]) || 0), 0);
  const go = () => {
    const plan = pick.map((r) => `${r.id}~${Math.round(Number(q[r.id]))}`).join(",");
    router.push(`/transfers/new?fair=${fairId}&plan=${encodeURIComponent(plan)}`);
  };
  const shown = rows.filter((r) => !f || `${r.name} ${r.publisher ?? ""}`.toLowerCase().includes(f.toLowerCase()));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={f} onChange={(e) => setF(e.target.value)} placeholder="বই খুঁজুন" className="input w-56" aria-label="বই খুঁজুন" />
        <button type="button" onClick={() => setQ(Object.fromEntries(rows.map((r) => [r.id, String(r.hist[0]?.sent ?? 0)])))} className="btn-outline">
          গতবারের মতোই
        </button>
        <button type="button" onClick={() => setQ(Object.fromEntries(rows.map((r) => [r.id, String(r.suggest)])))} className="btn-outline">
          প্রস্তাবিত সংখ্যা
        </button>
        <span className="ml-auto text-sm text-gray-700">
          {n(pick.length)}টা বই · মোট {n(total)} কপি
        </span>
        <button type="button" disabled={!pick.length} onClick={go} className="btn-primary">
          ট্রান্সফারে নিন →
        </button>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>বই</th>
              {years.map((y, i) => (
                <th key={i} className="text-right">
                  {y}
                  <div className="text-xs font-normal">পাঠানো → বিক্রি</div>
                </th>
              ))}
              <th className="text-right">দোকানে স্টক</th>
              <th className="text-right">এবার পাঠাবেন</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const last = r.hist[0];
              const rate = last && last.sent ? last.sold / last.sent : null;
              const want = Number(q[r.id]) || 0;
              return (
                <tr key={r.id}>
                  <td>
                    {r.name}
                    {rate !== null && rate >= 0.9 && <span title="গতবার প্রায় সব বিক্রি হয়েছিল"> 🔥</span>}
                    {last && last.sold === 0 && <span title="গতবার একটাও বিক্রি হয়নি"> ⚠</span>}
                    {r.publisher && <div className="text-xs text-gray-500">{r.publisher}</div>}
                  </td>
                  {r.hist.map((h, i) => (
                    <td key={i} className="text-right whitespace-nowrap tabular-nums">
                      {h ? (
                        <>
                          {n(h.sent)} → <b>{n(h.sold)}</b>
                          {h.sent > 0 && <span className="ml-1 text-xs text-gray-500">({n(Math.round((100 * h.sold) / h.sent))}%)</span>}
                        </>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  ))}
                  <td className={`text-right tabular-nums ${want > r.stock ? "font-semibold text-red-700" : ""}`}>{n(r.stock)}</td>
                  <td className="w-28 text-right">
                    <input
                      value={q[r.id] ?? ""}
                      onChange={(e) => setQ({ ...q, [r.id]: e.target.value.replace(/[^\d]/g, "") })}
                      inputMode="numeric"
                      aria-label={`${r.name}: এবার কত পাঠাবেন`}
                      className="input w-20 text-right tabular-nums"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
