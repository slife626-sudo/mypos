import Link from "next/link";
import { Suspense } from "react";
import { MENU } from "@/lib/permissions";
import { tr, type Lang } from "@/lib/i18n-core";
import type { CurrentUser } from "@/lib/auth";
import { logoutAction } from "@/app/actions";
import { ChatBell } from "./ChatBell";
import { LangSwitch } from "./LangSwitch";
import { MobileShell, type MobileTab } from "./MobileShell";
import { NavMenu, type NavGroup } from "./NavMenu";

export function Nav({ user, lang, logoutLabel, dashLabel }: { user: CurrentUser; lang: Lang; logoutLabel: string; dashLabel: string }) {
  // পারমিশন অনুযায়ী মেনু ফিল্টার, আর লেবেল বর্তমান ভাষায়
  const groups: NavGroup[] = MENU.map((g) => ({
    key: g.key,
    label: tr(g.label, lang),
    items: g.items.filter((i) => user.perms.has(i.perm)).map((i) => ({ href: i.href, label: tr(i.label, lang) })),
  })).filter((g) => g.items.length > 0);

  // মোবাইলের নিচের ট্যাব — পারমিশন অনুযায়ী সবচেয়ে বেশি লাগে এমন ৪টা
  const bn = lang === "bn";
  const p = user.perms;
  const cand: (MobileTab | false)[] = [
    { href: "/dashboard", label: bn ? "হোম" : "Home", icon: "home" },
    p.has("sales.create") ? { href: "/sales/new", label: bn ? "বিক্রয়" : "Sale", icon: "sale" } : p.has("sales.view") && { href: "/sales", label: bn ? "বিক্রয়" : "Sales", icon: "sale" },
    p.has("inventory.view") && { href: "/inventory", label: bn ? "স্টক" : "Stock", icon: "stock" },
    p.has("items.view") && { href: "/items", label: bn ? "আইটেম" : "Items", icon: "items" },
    p.has("reports.view") && { href: "/reports/summary", label: bn ? "রিপোর্ট" : "Reports", icon: "report" },
  ];
  const tabs = cand.filter((x): x is MobileTab => Boolean(x)).slice(0, 4);

  return (
    <>
    <MobileShell groups={groups} tabs={tabs} userName={user.fullName} lang={lang} logoutLabel={logoutLabel} shopHref="/shop" chat={p.has("chat.use")} />
    {/* বড় পর্দায় উপরে আটকে থাকে, যাতে চ্যাটের লাল সংখ্যা সব সময় দেখা যায় */}
    <nav className="z-40 hidden bg-gray-900 text-gray-100 md:block xl:sticky xl:top-0 print:static">
      <div className="flex flex-wrap items-center gap-1 px-4 py-2">
        <Link href="/dashboard" className="mr-4 font-bold text-white">
          MY ERP
        </Link>
        <Link href="/dashboard" className="rounded-md px-3 py-1.5 text-sm hover:bg-gray-700">
          {dashLabel}
        </Link>
        <NavMenu groups={groups} />
        <div className="ml-auto flex items-center gap-3 text-sm">
          {p.has("chat.use") && <ChatBell lang={lang} />}
          <span className="text-gray-300">{user.fullName}</span>
          <Suspense>
            <LangSwitch lang={lang} />
          </Suspense>
          <form action={logoutAction}>
            <button className="rounded-md px-2 py-1 text-gray-300 hover:bg-gray-700 hover:text-white">{logoutLabel}</button>
          </form>
        </div>
      </div>
    </nav>
    </>
  );
}
