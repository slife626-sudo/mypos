"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

const R_LBL: Record<string, string> = { today: "আজ", "7d": "৭ দিন", "30d": "৩০ দিন", month: "এই মাস" };

/** সময় (আজ/৭ দিন/৩০ দিন/এই মাস), শাখা আর রিফ্রেশ */
export function DashControls({
  range,
  ranges,
  branch,
  branches,
  lockedBranch,
  updated,
}: {
  range: string;
  ranges: string[];
  branch: string;
  branches: { id: number; name: string }[];
  allowAll: boolean;
  lockedBranch: string | null;
  updated: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (r: string, b: string) => start(() => router.push(`/dashboard?range=${r}${b && b !== "all" ? `&wh=${b}` : ""}`));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex" role="group">
        {ranges.map((r, i) => (
          <button
            key={r}
            type="button"
            onClick={() => go(r, branch)}
            className={`border px-[.7rem] py-[.3rem] text-[.8rem] ${i === 0 ? "rounded-l-[.375rem]" : "-ml-px"} ${i === ranges.length - 1 ? "rounded-r-[.375rem]" : ""} ${
              r === range ? "z-10 border-[#0d6efd] bg-[#0d6efd] text-white" : "border-[#6c757d] bg-white text-[#6c757d] hover:bg-[#6c757d] hover:text-white"
            }`}
          >
            {R_LBL[r]}
          </button>
        ))}
      </div>
      {lockedBranch ? (
        <span className="inline-flex items-center gap-1 text-[.75rem] text-[#666]">
          <svg viewBox="0 0 24 24" className="h-[1em] w-[1em] fill-none stroke-current [stroke-width:2]">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          {lockedBranch}
        </span>
      ) : (
        <select
          value={branch}
          onChange={(e) => go(range, e.target.value)}
          className="w-auto rounded-[.25rem] border border-[#dee2e6] bg-white py-1 pr-7 pl-2 text-sm"
        >
          {branches.length > 1 && <option value="all">সব শাখা</option>}
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={() => start(() => router.refresh())}
        title="রিফ্রেশ"
        className={`rounded-[.25rem] border border-[#dee2e6] bg-[#f8f9fa] px-2 py-1 ${pending ? "animate-spin" : ""}`}
      >
        <svg viewBox="0 0 24 24" className="h-[1em] w-[1em] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
          <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5" />
        </svg>
      </button>
      <span className="text-[.78rem] text-[#666]">আপডেট: {updated}</span>
    </div>
  );
}
