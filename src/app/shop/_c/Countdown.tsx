"use client";

import { useEffect, useState } from "react";

const p2 = (n: number) => String(n).padStart(2, "0");

/** অফার শেষ হতে বাকি — "2 দিন 05:12:09"; শেষ হলে "অফার শেষ" */
export function Countdown({ endsAt, prefix = "", boxes = false }: { endsAt: string; prefix?: string; boxes?: boolean }) {
  const end = new Date(endsAt).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className="cdn">{prefix}…</span>;
  const left = Math.max(0, Math.floor((end - now) / 1000));
  if (!left) return <span className="cdn">অফার শেষ</span>;
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  if (boxes)
    return (
      <span className="cdb" aria-label="অফার শেষ হতে বাকি">
        {prefix && <em>{prefix}</em>}
        {d > 0 && (
          <span>
            <b>{d}</b>দিন
          </span>
        )}
        <span>
          <b>{p2(h)}</b>ঘণ্টা
        </span>
        <span>
          <b>{p2(m)}</b>মিনিট
        </span>
        <span>
          <b>{p2(s)}</b>সেকেন্ড
        </span>
      </span>
    );
  return (
    <span className="cdn">
      {prefix}
      {d > 0 && `${d} দিন `}
      {p2(h)}:{p2(m)}:{p2(s)}
    </span>
  );
}
