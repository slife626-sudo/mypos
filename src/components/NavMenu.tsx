"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export type NavGroup = { key: string; label: string; items: { href: string; label: string }[] };

/**
 * ড্রপডাউন মেনু: একসাথে একটাই খোলা থাকে, আর লিংকে ক্লিক করলে,
 * বাইরে ক্লিক করলে বা Esc চাপলে বন্ধ হয়ে যায়।
 */
export function NavMenu({ groups }: { groups: NavGroup[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // পেইজ বদলালে মেনু বন্ধ
  useEffect(() => {
    setOpen(null);
  }, [pathname]);

  // বাইরে ক্লিক বা Esc চাপলে বন্ধ
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="flex flex-wrap items-center gap-1">
      {groups.map((g) => {
        const isOpen = open === g.key;
        return (
          <div key={g.key} className="relative">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : g.key)}
              className={`rounded-md px-3 py-1.5 text-sm hover:bg-gray-700 ${isOpen ? "bg-gray-700" : ""}`}
            >
              {g.label} ▾
            </button>
            {isOpen && (
              <ul className="absolute left-0 z-50 mt-1 min-w-56 rounded-lg border border-gray-200 bg-white py-1 text-gray-800 shadow-lg">
                {g.items.map((i) => {
                  const active = pathname === i.href || pathname.startsWith(i.href + "/");
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        onClick={() => setOpen(null)}
                        className={`block px-4 py-1.5 text-sm hover:bg-brand-light hover:text-brand ${
                          active ? "font-semibold text-brand" : ""
                        }`}
                      >
                        {i.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
