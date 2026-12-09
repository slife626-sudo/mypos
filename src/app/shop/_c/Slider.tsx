"use client";

import { Children, useRef, type ReactNode } from "react";

/** পাশাপাশি সরে এমন সারি (বই, ক্যাটাগরি, লেখক) — তীর দিয়ে বা আঙুলে টেনে */
export function Slider({ children, cls = "" }: { children: ReactNode; cls?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (d: number) => {
    const sl = ref.current;
    if (!sl) return;
    const it = sl.querySelector<HTMLElement>(".it");
    sl.scrollBy({ left: d * (it ? it.offsetWidth + 12 : sl.clientWidth), behavior: "smooth" });
  };
  return (
    <div className="slw">
      <button className="arw l" onClick={() => go(-1)} aria-label="আগে">
        <i className="bi bi-chevron-left" />
      </button>
      <div className={`sl ${cls}`} ref={ref}>
        {Children.map(children, (c) => (
          <div className="it">{c}</div>
        ))}
      </div>
      <button className="arw r" onClick={() => go(1)} aria-label="পরে">
        <i className="bi bi-chevron-right" />
      </button>
    </div>
  );
}
