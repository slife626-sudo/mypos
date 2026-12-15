"use client";

import { useState, useTransition } from "react";
import { deleteReview, replyReview, setReviewStatus } from "../review-actions";

/** এক সারির বাটন: অনুমোদন, লুকানো, উত্তর, মোছা */
export function ReviewActions({ id, status, reply, canDel = false }: { id: number; status: string; reply: string | null; canDel?: boolean }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const btn = "rounded border px-2 py-1 text-xs disabled:opacity-40";
  return (
    <div className={`space-y-1 ${pending ? "opacity-50" : ""}`}>
      <div className="flex flex-wrap justify-end gap-1">
        {status !== "approved" && (
          <button type="button" disabled={pending} onClick={() => start(() => setReviewStatus(id, "approved"))} className={`${btn} border-green-300 bg-green-50 font-semibold text-green-700`}>
            ✓ প্রকাশ করুন
          </button>
        )}
        {status === "approved" && (
          <button type="button" disabled={pending} onClick={() => start(() => setReviewStatus(id, "hidden"))} className={`${btn} border-amber-300 text-amber-800`}>
            লুকান
          </button>
        )}
        <button type="button" onClick={() => setOpen((x) => !x)} className={`${btn} border-blue-300 text-blue-700`}>
          ↩ উত্তর
        </button>
        {canDel && (
          <button
            type="button"
            disabled={pending}
            onClick={() => confirm("রিভিউটি মুছে ফেলবেন?") && start(() => deleteReview(id))}
            className={`${btn} border-red-300 text-red-600`}
          >
            🗑
          </button>
        )}
      </div>
      {open && (
        <form
          action={(fd) =>
            start(async () => {
              await replyReview(id, fd);
              setOpen(false);
            })
          }
          className="flex gap-1"
        >
          <input name="reply" defaultValue={reply ?? ""} placeholder="দোকানের পক্ষ থেকে উত্তর (খালি = উত্তর মুছবে)" className="input flex-1 text-xs" />
          <button className="btn-primary px-2 py-1 text-xs">সেভ</button>
        </form>
      )}
    </div>
  );
}
