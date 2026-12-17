"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveReprint } from "../press-actions";

export function ReprintSet({ lead, months }: { lead: number; months: number }) {
  const router = useRouter();
  const [f, setF] = useState({ lead: String(lead), months: String(months) });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, go] = useTransition();
  const dirty = f.lead !== String(lead) || f.months !== String(months);
  return (
    <form className="flex flex-wrap items-end gap-3 border-t border-gray-100 pt-3" onSubmit={(e) => { e.preventDefault(); go(async () => { const r = await saveReprint(f).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" })); setMsg(r.ok ? { ok: true, t: "সেভ হয়েছে" } : { ok: false, t: r.error }); if (r.ok) router.refresh(); }); }}>
      <label><span className="label">ছাপতে কত দিন লাগে</span><input name="lead" inputMode="numeric" value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })} className="input w-32" /></label>
      <label><span className="label">কয় মাস চলার মতো ছাপবেন</span><input name="months" inputMode="numeric" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} className="input w-32" /></label>
      {dirty && <button disabled={busy} className="btn-outline py-2">সেভ করুন</button>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`py-2 text-sm ${msg.ok ? "text-green-800" : "text-red-700"}`}>{msg.t}</p>}
    </form>
  );
}
