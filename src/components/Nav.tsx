import Link from "next/link";
import { Suspense } from "react";
import { MENU } from "@/lib/permissions";
import { tr, type Lang } from "@/lib/i18n-core";
import type { CurrentUser } from "@/lib/auth";
import { logoutAction } from "@/app/actions";
import { LangSwitch } from "./LangSwitch";
import { NavMenu, type NavGroup } from "./NavMenu";

export function Nav({ user, lang, logoutLabel, dashLabel }: { user: CurrentUser; lang: Lang; logoutLabel: string; dashLabel: string }) {
  // পারমিশন অনুযায়ী মেনু ফিল্টার, আর লেবেল বর্তমান ভাষায়
  const groups: NavGroup[] = MENU.map((g) => ({
    key: g.key,
    label: tr(g.label, lang),
    items: g.items.filter((i) => user.perms.has(i.perm)).map((i) => ({ href: i.href, label: tr(i.label, lang) })),
  })).filter((g) => g.items.length > 0);

  return (
    <nav className="bg-gray-900 text-gray-100">
      <div className="flex flex-wrap items-center gap-1 px-4 py-2">
        <Link href="/dashboard" className="mr-4 font-bold text-white">
          WIL ERP
        </Link>
        <Link href="/dashboard" className="rounded-md px-3 py-1.5 text-sm hover:bg-gray-700">
          {dashLabel}
        </Link>
        <NavMenu groups={groups} />
        <div className="ml-auto flex items-center gap-3 text-sm">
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
  );
}
