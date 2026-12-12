"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * পাতা বদলানো: « প্রথম ‹ আগের  ১ … ৪ ৫ [৬] ৭ ৮ … ৯৪  পরের › শেষ »  আর "পাতায় যান"।
 * base = বাকি ফিল্টারসহ query (page ছাড়া), path = যেমন "/items"
 */
export function Pager({ page, pages, base, path }: { page: number; pages: number; base: string; path: string }) {
  const router = useRouter();
  const [v, setV] = useState("");
  if (pages <= 1) return null;
  const href = (p: number) => {
    const u = new URLSearchParams(base);
    u.delete("page");
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return s ? `${path}?${s}` : path;
  };
  // কোন নম্বরগুলো দেখাবে: প্রথম, শেষ, আর বর্তমানের দুই পাশে ২টা করে
  const nums: (number | "…")[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 2) nums.push(p);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  const btn = "grid h-8 min-w-8 place-items-center rounded border px-2 text-sm leading-none";
  const on = "border-[#0d6efd] bg-[#0d6efd] font-semibold text-white";
  const off = "border-[#dee2e6] bg-white text-[#0d6efd] hover:bg-[#e9f2ff]";
  const dis = "pointer-events-none border-[#dee2e6] bg-white text-[#adb5bd]";
  const Nav = ({ p, label, title }: { p: number; label: string; title: string }) =>
    p < 1 || p > pages || p === page ? (
      <span className={`${btn} ${dis}`} title={title}>
        {label}
      </span>
    ) : (
      <Link href={href(p)} className={`${btn} ${off}`} title={title}>
        {label}
      </Link>
    );
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Nav p={1} label="«" title="প্রথম পাতা" />
      <Nav p={page - 1} label="‹" title="আগের পাতা" />
      {nums.map((n, i) =>
        n === "…" ? (
          <span key={`e${i}`} className="px-1 text-[#6c757d]">
            …
          </span>
        ) : (
          <Link key={n} href={href(n)} className={`${btn} ${n === page ? on : off}`} aria-current={n === page ? "page" : undefined}>
            {n}
          </Link>
        ),
      )}
      <Nav p={page + 1} label="›" title="পরের পাতা" />
      <Nav p={pages} label="»" title="শেষ পাতা" />
      <form
        className="ml-2 flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Math.min(pages, Math.max(1, Math.floor(Number(v))));
          if (n) router.push(href(n));
        }}
      >
        <input
          value={v}
          onChange={(e) => setV(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          placeholder="পাতা"
          aria-label="পাতা নম্বর"
          className="h-8 w-16 rounded border border-[#dee2e6] px-2 text-center text-sm"
        />
        <button className={`${btn} ${off}`}>যান</button>
      </form>
    </div>
  );
}
