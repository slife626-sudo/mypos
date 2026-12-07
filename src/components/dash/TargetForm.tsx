"use client";

import { useActionState, useEffect, useState } from "react";
import { setTarget } from "@/app/(app)/dashboard/actions";

export function TargetForm({ month, warehouseId, current }: { month: string; warehouseId: number | null; current: number | null }) {
  const [open, setOpen] = useState(false);
  const [st, act, pending] = useActionState(setTarget, {});
  useEffect(() => {
    if (st.ok) setOpen(false);
  }, [st]);

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[.78rem] text-[#0d6efd] hover:underline">
        {current ? "টার্গেট বদলান" : "টার্গেট ঠিক করুন"}
      </button>
    );
  return (
    <form action={act} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="warehouse_id" value={warehouseId ?? ""} />
      <input
        name="amount"
        type="number"
        min={0}
        step="1"
        defaultValue={current ?? ""}
        placeholder="টাকা"
        autoFocus
        className="w-36 rounded-[.25rem] border border-[#dee2e6] px-2 py-1 text-sm"
      />
      <button disabled={pending} className="rounded-[.25rem] bg-[#0d6efd] px-3 py-1 text-sm text-white disabled:opacity-60">
        {pending ? "..." : "সংরক্ষণ"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-[#666]">বাতিল</button>
      {st.err && <span className="w-full text-[.75rem] text-[#c62828]">{st.err}</span>}
      <span className="w-full text-[.7rem] text-[#666]">০ দিলে টার্গেট মুছে যাবে</span>
    </form>
  );
}
