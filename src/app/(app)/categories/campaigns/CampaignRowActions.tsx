"use client";

import { useTransition } from "react";
import { moveCampaign, toggleCampaign } from "../campaign-actions";

/** ক্যাম্পেইন সারির ছোট বাটন: উপরে/নিচে ("আজকের অফার" পাতার ক্রম), চালু/বন্ধ */
export function CampaignRowActions({ id, active, first, last }: { id: number; active: boolean; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  return (
    <span className={`inline-flex items-center gap-1 ${pending ? "opacity-50" : ""}`}>
      <button type="button" disabled={first || pending} onClick={() => start(() => moveCampaign(id, "up"))} className="h-7 w-7 rounded border text-xs disabled:opacity-30" title="উপরে">
        ↑
      </button>
      <button type="button" disabled={last || pending} onClick={() => start(() => moveCampaign(id, "down"))} className="h-7 w-7 rounded border text-xs disabled:opacity-30" title="নিচে">
        ↓
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => toggleCampaign(id, !active))}
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}
      >
        {active ? "চালু" : "বন্ধ"}
      </button>
    </span>
  );
}
