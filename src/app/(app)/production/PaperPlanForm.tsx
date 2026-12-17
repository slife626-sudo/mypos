"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setPapers } from "./press-actions";

/** এই অর্ডারে কোন কাগজ কত রিম লাগবে */
export function PaperPlanForm({ orderId, lanes, papers, init }: { orderId: number; lanes: ("inner" | "cover")[]; papers: { id: number; name: string; sheet: string }[]; init: { lane: string; rid?: number; reams: number }[] }) {
  const router = useRouter();
  const [f, setF] = useState(lanes.map((lane) => { const x = init.find((i) => i.lane === lane); return { lane, rid: x?.rid ?? 0, reams: x ? String(Math.round(x.reams * 100) / 100) : "" }; }));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, go] = useTransition();
  const up = (i: number, p: object) => setF((l) => l.map((x, n) => (n === i ? { ...x, ...p } : x)));
  if (!papers.length) return <p className="mt-1 text-sm text-gray-600">আগে দরের তালিকায় কাগজ যোগ করুন।</p>;
  return (
    <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go(async () => { const r = await setPapers(orderId, f).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" })); setMsg(r.ok ? { ok: true, t: "সেভ হয়েছে" } : { ok: false, t: r.error }); if (r.ok) router.refresh(); }); }}>
      {f.map((x, i) => (
        <div key={x.lane} className="flex gap-2">
          <label><span className="label">{lanes.length < 2 ? "কাগজ" : x.lane === "inner" ? "ভিতরের কাগজ" : "কভারের কাগজ"}</span><select value={x.rid} onChange={(e) => up(i, { rid: Number(e.target.value) })} className="input w-48"><option value={0}>বাছুন</option>{papers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span className="label">কত রিম</span><input inputMode="decimal" value={x.reams} onChange={(e) => up(i, { reams: e.target.value })} className="input w-20" /></label>
        </div>
      ))}
      <button disabled={busy} className="btn-outline py-2">কাগজ সেভ করুন</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-800" : "text-red-700"}`}>{msg.t}</p>}
    </form>
  );
}
