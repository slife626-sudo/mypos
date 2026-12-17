"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setDue } from "../press-actions";

/** অর্ডারের পাতাতেই: কবে দিতে হবে, জরুরি কি না */
export function DueBox({ id, due, rush }: { id: number; due: string | null; rush: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const run = (p: { due?: string; rush?: boolean }) =>
    go(async () => {
      const r = await setDue(id, p).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" }));
      setErr(r.ok ? "" : r.error);
      if (r.ok) router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <label className="flex items-center gap-2 text-sm">কবে দিতে হবে <input type="date" key={due ?? "x"} disabled={busy} defaultValue={due ?? ""} onChange={(e) => { const v = e.target.value; if (v !== (due ?? "") && (!v || v > "2020")) run({ due: v }); }} className="input w-40 py-1" /></label>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={rush} onChange={(e) => run({ rush: e.target.checked })} className="h-5 w-5" /> জরুরি</label>
      {err && <span role="alert" className="text-sm text-red-700">{err}</span>}
    </div>
  );
}
