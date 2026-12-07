"use client";

import { useState } from "react";
import { Tip, tk, useWidth } from "./useWidth";

const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
const DAYS = ["শনি", "রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র"];
const hl = (h: number) => `${h > 12 ? h - 12 : h}${h < 12 ? "am" : "pm"}`;

/** ব্যস্ত সময় — দিন × ঘণ্টা, গড় বিক্রি (এক রঙের ধাপ) */
export function HeatChart({ heat, hours }: { heat: number[][]; hours: number[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hov, setHov] = useState<[number, number] | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; html: React.ReactNode } | null>(null);

  const L = 44, T = 4, B = 22, gap = 2, cols = hours.length;
  const cw = Math.max(8, (W - L) / cols), ch = Math.max(22, Math.min(30, cw * 0.7)), H = T + ch * 7 + B;
  const flat = heat.flat();
  const mn = Math.min(...flat), mx = Math.max(...flat);
  const step = (v: number) => Math.min(RAMP.length - 1, Math.floor(((v - mn) / (mx - mn + 1e-9)) * RAMP.length));

  return (
    <div ref={ref} className="relative w-full">
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="ব্যস্ত সময়" className="block overflow-visible">
          {heat.map((row, di) => (
            <g key={di}>
              <text x={L - 8} y={T + di * ch + ch / 2 + 4} textAnchor="end" className="fill-[#666] text-[11px]">{DAYS[di]}</text>
              {row.map((v, hi) => (
                <rect
                  key={hi}
                  x={L + hi * cw + gap / 2}
                  y={T + di * ch + gap / 2}
                  width={cw - gap}
                  height={ch - gap}
                  rx={3}
                  fill={mx > 0 ? RAMP[step(v)] : "#f1f3f5"}
                  stroke={hov && hov[0] === di && hov[1] === hi ? "#191919" : undefined}
                  strokeWidth={1.5}
                  onMouseMove={(e) => {
                    setHov([di, hi]);
                    const h = hours[hi];
                    setTip({
                      x: e.clientX,
                      y: e.clientY,
                      html: (
                        <>
                          <div className="mb-[.15rem] font-semibold">
                            {DAYS[di]}বার · {hl(h)} – {hl(h + 1)}
                          </div>
                          গড় বিক্রি: <b>{tk(v)}</b>
                        </>
                      ),
                    });
                  }}
                  onMouseLeave={() => {
                    setHov(null);
                    setTip(null);
                  }}
                />
              ))}
            </g>
          ))}
          {hours.map((h, hi) =>
            hi % (cw < 40 ? 2 : 1) === 0 ? (
              <text key={h} x={L + hi * cw + cw / 2} y={H - 6} textAnchor="middle" className="fill-[#666] text-[11px]">{hl(h)}</text>
            ) : null,
          )}
        </svg>
      )}
      <Tip tip={tip} />
    </div>
  );
}

export function HeatLegend() {
  return (
    <div className="flex items-center gap-[.4rem] text-[.72rem] text-[#666]">
      কম {RAMP.map((c) => <span key={c} className="inline-block h-[10px] w-[18px] rounded-sm" style={{ background: c }} />)} বেশি
    </div>
  );
}
