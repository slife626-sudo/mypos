"use client";

import { MODS } from "@/lib/modules";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { logoutAction } from "@/app/actions";
import { ChatBell } from "./ChatBell";
import { LangSwitch } from "./LangSwitch";
import type { NavGroup } from "./NavMenu";

/*
 * মোবাইলে ERP — অ্যাপের মতো: উপরে ছোট বার, নিচে ট্যাব, "মেনু"তে পুরো পর্দার তালিকা।
 * সব কিছু md:hidden — কম্পিউটারে (৭৬৮px+) একটুও দেখায় না, সেখানে আগের নেভবারই চলে।
 */

const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  sale: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0",
  stock: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  items: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5",
  report: "M3 3v18h18M7 15l4-4 3 3 5-6",
  menu: "M4 6h16M4 12h16M4 18h16",
  x: "M18 6 6 18M6 6l12 12",
  chev: "m9 6 6 6-6 6",
  out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  web: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
};
const Ico = ({ n, s = 22 }: { n: string; s?: number }) => (
  <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={P[n]} />
  </svg>
);

export type MobileTab = { href: string; label: string; icon: string };

export function MobileShell({
  groups,
  tabs,
  userName,
  lang,
  logoutLabel,
  shopHref,
  chat,
}: {
  groups: NavGroup[];
  tabs: MobileTab[];
  userName: string;
  lang: "bn" | "en";
  logoutLabel: string;
  shopHref: string;
  chat: boolean;
}) {
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const bn = lang === "bn";
  // বর্তমান পাতা যে গ্রুপে, মেনু খুললে সেটা খোলা থাকে
  const cur = groups.find((g) => g.items.some((i) => path === i.href.split("?")[0] || path.startsWith(i.href.split("?")[0] + "/")))?.key ?? null;
  const [exp, setExp] = useState<string | null>(cur);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    setExp(cur);
    document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", k);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", k);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const isOn = (href: string) => {
    const h = href.split("?")[0];
    return h === "/dashboard" ? path === h : path === h || path.startsWith(h + "/");
  };
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <>
      {/* উপরের বার */}
      <header className="sticky top-0 z-40 flex items-center gap-1 bg-gray-900 px-4 py-2.5 text-white shadow md:hidden print:hidden">
        <Link href="/dashboard" className="text-[17px] font-bold tracking-wide">
          MY ERP
        </Link>
        <span className="ml-auto">{chat && <ChatBell lang={lang} />}</span>
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full py-0.5 pl-3 pr-0.5 text-sm text-gray-300 active:bg-gray-800">
          <span className="max-w-[40vw] truncate">{userName}</span>
          <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">{initials || "U"}</span>
        </button>
      </header>

      {/* নিচের ট্যাব */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-gray-200 bg-white shadow-[0_-4px_16px_rgba(0,0,0,.06)] md:hidden print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {tabs.map((t) => {
          const on = isOn(t.href);
          return (
            <Link key={t.href} href={t.href} className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11.5px] ${on ? "font-bold text-blue-700" : "text-gray-500"}`}>
              {on && <span className="absolute inset-x-[30%] top-0 h-[3px] rounded-b bg-blue-600" />}
              <Ico n={t.icon} />
              {t.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11.5px] ${open ? "font-bold text-blue-700" : "text-gray-500"}`}>
          <Ico n="menu" />
          {bn ? "মেনু" : "Menu"}
        </button>
      </nav>

      {/* পুরো পর্দার মেনু */}
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-gray-50 md:hidden print:hidden" role="dialog" aria-modal="true" aria-label={bn ? "মেনু" : "Menu"}>
          <div className="flex items-center gap-3 bg-gray-900 px-4 py-3 text-white">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-blue-600 text-sm font-bold">{initials || "U"}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{userName}</div>
              <div className="text-xs text-gray-400">MY ERP</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={bn ? "বন্ধ" : "Close"} className="rounded-full p-2 active:bg-gray-800">
              <Ico n="x" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 pb-8">
            <div className="overflow-hidden rounded-xl bg-white shadow-sm">
              <Link href="/dashboard" className={`flex items-center gap-3 px-4 py-3 ${isOn("/dashboard") ? "font-semibold text-blue-700" : "text-gray-800"}`}>
                <Ico n="home" s={20} /> {bn ? "ড্যাশবোর্ড" : "Dashboard"}
              </Link>
            </div>
            <div className="overflow-hidden rounded-xl bg-white shadow-sm">
              {groups.map((g, gi) => {
                const ex = exp === g.key;
                const m = MODS[g.key] ?? MODS.home;
                return (
                  <div key={g.key} className={gi ? "border-t border-gray-100" : ""}>
                    <button type="button" onClick={() => setExp(ex ? null : g.key)} aria-expanded={ex} className="flex w-full items-center px-4 py-3 text-left font-semibold text-gray-800 active:bg-gray-50">
                      <span aria-hidden className="mr-3 h-6 w-1.5 rounded-full" style={{ background: m.c }} />
                      <span className="flex-1">{g.label}</span>
                      <span className="mr-2 rounded-full bg-gray-100 px-2 text-xs font-normal text-gray-500">{g.items.length}</span>
                      <span className={`text-gray-400 transition-transform ${ex ? "rotate-90" : ""}`}>
                        <Ico n="chev" s={18} />
                      </span>
                    </button>
                    {ex && (
                      <ul className="pb-2" style={{ ["--g" as string]: m.c, ["--gs" as string]: m.soft }}>
                        {g.items.map((i) => (
                          <li key={i.href}>
                            <Link
                              href={i.href}
                              className={`mx-2 block rounded-lg px-4 py-2.5 text-[15px] active:bg-[var(--gs)] ${isOn(i.href) ? "bg-[var(--gs)] font-semibold text-[var(--g)]" : "text-gray-700"}`}
                            >
                              {i.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="overflow-hidden rounded-xl bg-white shadow-sm">
              <a href={shopHref} className="flex items-center gap-3 px-4 py-3 text-gray-800">
                <Ico n="web" s={20} /> {bn ? "ওয়েবসাইট দেখুন" : "View website"}
              </a>
              <div className="flex items-center gap-3 border-t border-gray-100 px-4 py-2.5 text-gray-800 [&_button]:border-gray-300 [&_button]:text-gray-700">
                <span className="flex-1">{bn ? "ভাষা" : "Language"}</span>
                <Suspense>
                  <LangSwitch lang={lang} />
                </Suspense>
              </div>
              <form action={logoutAction} className="border-t border-gray-100">
                <button className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-red-600">
                  <Ico n="out" s={20} /> {logoutLabel}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
