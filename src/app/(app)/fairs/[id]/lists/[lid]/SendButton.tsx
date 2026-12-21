"use client";

import { useActionState } from "react";
import { sendFairList } from "../../../list-actions";

/** চূড়ান্ত তালিকা মেলায় পাঠানো (এখনই ট্রান্সফার) */
export function SendButton({ fairId, listId, copies }: { fairId: number; listId: number; copies: string }) {
  const [st, act, busy] = useActionState(sendFairList, null);
  return (
    <form action={act} onSubmit={(e) => !confirm(`${copies} কপি বই এখনই মেলায় পাঠাবেন? প্রধান গুদামের স্টক থেকে কমে মেলার স্টকে যোগ হবে।`) && e.preventDefault()} className="space-y-2">
      <input type="hidden" name="fairId" value={fairId} />
      <input type="hidden" name="listId" value={listId} />
      <button disabled={busy} className="btn-primary px-5">
        {busy ? "পাঠানো হচ্ছে…" : "🚚 মেলায় পাঠান"}
      </button>
      {st?.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {st.error}
        </p>
      )}
    </form>
  );
}
