"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { setLangAction } from "@/app/actions";

export function LangSwitch({ lang }: { lang: "bn" | "en" }) {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const next = lang === "bn" ? "en" : "bn";
  return (
    <form action={setLangAction.bind(null, next, qs ? `${path}?${qs}` : path)}>
      <button className="rounded-md border border-gray-600 px-2 py-1 text-xs text-gray-200 hover:bg-gray-700">
        {next === "en" ? "English" : "বাংলা"}
      </button>
    </form>
  );
}
