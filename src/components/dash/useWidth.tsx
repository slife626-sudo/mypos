"use client";

import { useEffect, useRef, useState } from "react";

/** কন্টেইনারের চওড়া মেপে রাখে (চার্ট আঁকার জন্য) */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const BN = "০১২৩৪৫৬৭৮৯";
const bn = (s: string) => s.replace(/\d/g, (d) => BN[Number(d)]);
export const tk = (n: number) => "৳ " + bn(Math.round(n).toLocaleString("en-IN"));
export const short = (n: number) =>
  bn(n >= 1e5 ? +(n / 1e5).toFixed(1) + "L" : n >= 1e3 ? +(n / 1e3).toFixed(n < 1e4 ? 1 : 0) + "K" : String(Math.round(n)));

/** চার্টের টুলটিপ */
export function Tip({ tip }: { tip: { x: number; y: number; html: React.ReactNode } | null }) {
  if (!tip) return null;
  return (
    <div
      className="pointer-events-none fixed z-[2000] max-w-[260px] rounded-md bg-[#1f2329] px-[.6rem] py-[.45rem] text-[.78rem] text-white shadow-[0_4px_14px_rgba(0,0,0,.2)]"
      style={{ left: Math.min(typeof window !== "undefined" ? window.innerWidth - 270 : tip.x, tip.x + 14), top: Math.max(8, tip.y - 70) }}
    >
      {tip.html}
    </div>
  );
}
