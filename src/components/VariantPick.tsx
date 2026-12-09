"use client";

import type { HitVariant } from "@/lib/item-hit";

/**
 * একই বইয়ের একাধিক বারকোড (হার্ডকভার / নতুন দাম ইত্যাদি) থেকে একটা বাছাই — লাইনের নামের নিচে ছোট ড্রপডাউন।
 * প্রতিটার পাশে এই ওয়্যারহাউসের স্টক দেখায়।
 */
export function VariantPick({
  variants,
  value,
  onChange,
  lang,
}: {
  variants: HitVariant[] | null | undefined;
  value: string | null | undefined;
  onChange: (v: HitVariant) => void;
  lang: "bn" | "en";
}) {
  if (!variants || variants.length < 2) return null;
  const cur = variants.find((v) => v.barcode === value) ?? variants[0];
  return (
    <select
      value={cur.barcode}
      onChange={(e) => {
        const v = variants.find((x) => x.barcode === e.target.value);
        if (v) onChange(v);
      }}
      title={lang === "bn" ? "কোন বারকোডের কপি" : "Which barcode"}
      className="mt-0.5 block max-w-[16rem] rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-800"
    >
      {variants.map((v) => (
        <option key={v.barcode} value={v.barcode}>
          {(v.description?.trim() || (lang === "bn" ? "সাধারণ" : "Standard")) + ` · ${v.barcode}` + (v.stock === null ? "" : ` · ${lang === "bn" ? "স্টক" : "stock"} ${Number(v.stock)}`)}
        </option>
      ))}
    </select>
  );
}

/** আইটেমের বারকোড-তালিকা থেকে একটা বারকোডের স্টক */
export const variantStock = (variants: HitVariant[] | null | undefined, barcode: string | null | undefined): string | null | undefined =>
  variants && variants.length > 1 ? variants.find((v) => v.barcode === barcode)?.stock : undefined;
