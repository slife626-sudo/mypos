import Link from "next/link";
import { Suspense } from "react";
import { MENU } from "@/lib/permissions";
import { tr, type Lang } from "@/lib/i18n-core";
import type { CurrentUser } from "@/lib/auth";
import { logoutAction } from "@/app/actions";
import { LangSwitch } from "./LangSwitch";

export function Nav({ user, lang, logoutLabel, dashLabel }: { user: CurrentUser; lang: Lang; logoutLabel: string; dashLabel: string }) {
  const groups = MENU.map((g) => ({ ...g, items: g.items.filter((i) => user.perms.has(i.perm)) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <nav className="bg-gray-900 text-gray-100">
      <div className="flex flex-wrap items-center gap-1 px-4 py-2">
        <Link href="/dashboard" className="mr-4 font-bold text-white">
          WIL ERP
        </Link>
        <Link href="/dashboard" className="rounded-md px-3 py-1.5 text-sm hover:bg-gray-700">
          {dashLabel}
        </Link>
        {groups.map((g) => (
          <details key={g.key} className="group relative">
            <summary className="cursor-pointer list-none rounded-md px-3 py-1.5 text-sm hover:bg-gray-700">
              {tr(g.label, lang)} ▾
            </summary>
            <ul className="absolute left-0 z-50 mt-1 min-w-56 rounded-lg border border-gray-200 bg-white py-1 text-gray-800 shadow-lg">
              {g.items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} className="block px-4 py-1.5 text-sm hover:bg-brand-light hover:text-brand">
                    {tr(i.label, lang)}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ))}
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
