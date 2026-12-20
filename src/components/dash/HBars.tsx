"use client";

import { useState } from "react";
import { Tip, tk } from "./useWidth";

/** আনুভূমিক বার — নাম, বার, টাকা (মোটের %) */
export function HBars({ rows, total, color = "#257de0" }: { rows: [string, number][]; total?: number; color?: string }) {
  const [tip, setTip] = useState<{ x: number; y: number; html: React.ReactNode } | null>(null);
  if (!rows.length) return <p className="py-4 text-center text-sm text-[#666]">কোনো তথ্য নেই</p>;
  const mx = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <div>
      {rows.map(([n, v]) => (
        <div
          key={n}
          className="group grid cursor-default grid-cols-[minmax(90px,38%)_1fr_auto] items-center gap-[.6rem] py-[.38rem] text-[.85rem]"
          onMouseMove={(e) =>
            setTip({
              x: e.clientX,
              y: e.clientY,
              html: (
                <>
                  <div className="mb-[.15rem] font-semibold">{n}</div>
                  {tk(v)}
                  {total ? ` · মোটের ${((v / total) * 100).toFixed(1)}%` : ""}
                </>
              ),
            })
          }
          onMouseLeave={() => setTip(null)}
        >
          <div className="truncate" title={n}>{n}</div>
          <div className="h-[10px] overflow-hidden rounded bg-[#f1f3f5]">
            <div className="h-full rounded-r group-hover:brightness-90" style={{ background: color, width: `${Math.max(0, (v / mx) * 100).toFixed(1)}%` }} />
          </div>
          <div className="text-right whitespace-nowrap tabular-nums">
            {tk(v)}
            {total ? <small className="ml-[.3rem] text-[#666]">{Math.round((v / total) * 100)}%</small> : null}
          </div>
        </div>
      ))}
      <Tip tip={tip} />
    </div>
  );
}
