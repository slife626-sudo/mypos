"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { readWish, toast, toggleWish, type WishItem } from "./cart";

/** উইশলিস্টে আছে কিনা — অন্য ট্যাব/কার্ড থেকে বদলালেও মিলে যায় */
function useWished(id: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const up = () => setOn(readWish().some((x) => x.id === id));
    up();
    window.addEventListener("shop-wish", up);
    window.addEventListener("storage", up);
    return () => {
      window.removeEventListener("shop-wish", up);
      window.removeEventListener("storage", up);
    };
  }, [id]);
  return on;
}

/** ♡ বাটন — বইয়ের কার্ডে ছোট গোল, বইয়ের পাতায় লেখাসহ */
export function WishHeart({ item, full = false }: { item: WishItem; full?: boolean }) {
  const on = useWished(item.id);
  const click = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const added = toggleWish(item);
    toast(added ? "উইশলিস্টে যোগ হয়েছে" : "উইশলিস্ট থেকে বাদ দেওয়া হয়েছে");
  };
  const label = on ? "উইশলিস্ট থেকে বাদ দিন" : "উইশলিস্টে যোগ করুন";
  if (full)
    return (
      <button type="button" className={`h wsh ${on ? "on" : ""}`} onClick={click} aria-pressed={on} aria-label={label} title={label}>
        <i className={`bi bi-heart${on ? "-fill" : ""}`} /> <span>{on ? "উইশলিস্টে আছে" : "উইশলিস্ট"}</span>
      </button>
    );
  return (
    <button type="button" className={`wht ${on ? "on" : ""}`} onClick={click} aria-pressed={on} aria-label={label} title={label}>
      <i className={`bi bi-heart${on ? "-fill" : ""}`} />
    </button>
  );
}

/** হেডারের উইশলিস্ট বাটন */
export function WishBadge({ href }: { href: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const up = () => setN(readWish().length);
    up();
    window.addEventListener("shop-wish", up);
    window.addEventListener("storage", up);
    return () => {
      window.removeEventListener("shop-wish", up);
      window.removeEventListener("storage", up);
    };
  }, []);
  return (
    <Link className="hb" href={href} title="উইশলিস্ট">
      <i className="bi bi-heart" />
      {n > 0 && <span className="bdg2">{n}</span>}
      <small>উইশলিস্ট</small>
    </Link>
  );
}

/** পরিমাণের ঘর: − [লিখে বসানো যায়] + ; ১–৯৯; বাংলা অঙ্কও চলে */
export function QtyInput({ value, onChange, max = 99 }: { value: number; onChange: (n: number) => void; max?: number }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const put = (n: number) => onChange(Math.max(1, Math.min(max, n)));
  return (
    <div>
      <button type="button" onClick={() => put(value - 1)} aria-label="কমান" disabled={value <= 1}>
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label="পরিমাণ"
        value={txt}
        maxLength={3}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^0-9]/g, "");
          setTxt(t);
          const n = Number(t);
          if (t && n > 0) put(n);
        }}
        onBlur={() => setTxt(String(value))}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") (e.preventDefault(), put(value + 1));
          if (e.key === "ArrowDown") (e.preventDefault(), put(value - 1));
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button type="button" onClick={() => put(value + 1)} aria-label="বাড়ান" disabled={value >= max}>
        +
      </button>
    </div>
  );
}
