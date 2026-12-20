"use client";

import { usePathname } from "next/navigation";
import { modOf, modVars } from "@/lib/modules";

/** পাতার ভাগ অনুযায়ী রং (CSS ভ্যারিয়েবল) আর উপরের রঙিন দাগ */
export function ModMain({ groups, children }: { groups: { key: string; hrefs: string[] }[]; children: React.ReactNode }) {
  const k = modOf(usePathname(), groups);
  return (
    <div data-mod={k} style={modVars(k)} className="mod">
      <div aria-hidden className="no-print h-1 bg-[var(--mod)]" />
      <main className="w-full px-3 pb-24 pt-3 md:px-4 md:py-6">{children}</main>
    </div>
  );
}
