"use client";

import { useState } from "react";
import { short, Tip, tk, useWidth } from "./useWidth";

const S1 = "#257de0";
const SP = "#9aa3ae";

function niceMax(v: number) {
  if (v <= 0) return 4;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  return step * 4;
}

/** বিক্রির ধারা — এই সময় (নীল) বনাম আগের সময় (ধূসর ড্যাশ) */
export function TrendChart({ labels, cur, prev, curLbl, prevLbl }: { labels: string[]; cur: (number | null)[]; prev: number[]; curLbl: string; prevLbl: string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; html: React.ReactNode } | null>(null);

  const H = 270, L = 48, R = 12, T = 10, B = 26;
  const iw = Math.max(10, W - L - R), ih = H - T - B;
  const all = [...cur.filter((v): v is number => v != null), ...prev];
  const max = niceMax(Math.max(0, ...all) * 1.05);
  const n = labels.length;
  const x = (i: number) => L + (n === 1 ? iw / 2 : (iw * i) / (n - 1));
  const y = (v: number) => T + ih - (ih * v) / max;
  const path = (arr: (number | null)[]) => {
    let p = "", on = false;
    arr.forEach((v, i) => {
      if (v == null) return void (on = false);
      p += (on ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1);
      on = true;
    });
    return p;
  };
  const lastI = cur.reduce<number>((a, v, i) => (v != null ? i : a), 0);
  const step = Math.ceil(n / Math.max(2, Math.floor(iw / 70)));

  return (
    <div ref={ref} className="relative w-full">
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="বিক্রির ধারা" className="block overflow-visible">
          {[0, 1, 2, 3, 4].map((k) => {
            const v = (max * k) / 4;
            return (
              <g key={k}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={k ? "#e7e7e7" : "#c2c2c2"} />
                <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-[#666] text-[11px] tabular-nums">{k ? short(v) : "0"}</text>
              </g>
            );
          })}
          {labels.map((lb, i) =>
            i % step === 0 || (i === n - 1 && n < 16) ? (
              <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-[#666] text-[11px]">{lb}</text>
            ) : null,
          )}
          <path d={path(cur) + `L${x(lastI)},${y(0)}L${x(0)},${y(0)}Z`} fill={S1} opacity={0.08} />
          <path d={path(prev)} fill="none" stroke={SP} strokeWidth={2} strokeDasharray="5 4" />
          <path d={path(cur)} fill="none" stroke={S1} strokeWidth={2.25} strokeLinejoin="round" />
          {cur[lastI] != null && <circle cx={x(lastI)} cy={y(cur[lastI]!)} r={4.5} fill={S1} stroke="#fff" strokeWidth={2} />}
          {hi != null && (
            <g>
              <line x1={x(hi)} x2={x(hi)} y1={T} y2={T + ih} stroke="#c2c2c2" />
              <circle cx={x(hi)} cy={y(prev[hi])} r={4.5} fill={SP} stroke="#fff" strokeWidth={2} />
              {cur[hi] != null && <circle cx={x(hi)} cy={y(cur[hi]!)} r={4.5} fill={S1} stroke="#fff" strokeWidth={2} />}
            </g>
          )}
          <rect
            x={L}
            y={T}
            width={iw}
            height={ih}
            fill="transparent"
            onMouseMove={(e) => {
              const bx = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - bx.left - L) / iw) * (n - 1))));
              setHi(i);
              const c = cur[i];
              const diff = c != null && prev[i] ? ((c - prev[i]) / prev[i]) * 100 : null;
              setTip({
                x: e.clientX,
                y: e.clientY,
                html: (
                  <>
                    <div className="mb-[.15rem] font-semibold">{labels[i]}</div>
                    <div className="flex items-center gap-[.4rem] whitespace-nowrap">
                      <i className="inline-block h-[3px] w-[10px] rounded-sm" style={{ background: S1 }} />
                      {curLbl}: <b>{c != null ? tk(c) : "—"}</b>
                    </div>
                    <div className="flex items-center gap-[.4rem] whitespace-nowrap">
                      <i className="inline-block h-[3px] w-[10px] rounded-sm" style={{ background: SP }} />
                      {prevLbl}: {tk(prev[i])}
                    </div>
                    {diff != null && (
                      <div style={{ color: diff >= 0 ? "#7ee08a" : "#ff9b9b" }}>
                        {diff >= 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(1)}%
                      </div>
                    )}
                  </>
                ),
              });
            }}
            onMouseLeave={() => {
              setHi(null);
              setTip(null);
            }}
          />
        </svg>
      )}
      <Tip tip={tip} />
    </div>
  );
}
