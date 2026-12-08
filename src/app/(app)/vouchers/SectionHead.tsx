import Link from "next/link";
import type { Section } from "@/lib/voucher-sections";
import { tr } from "@/lib/i18n";

/** প্রতিটা অংশের শিরোনাম + দুটো ট্যাব: তালিকা | নতুন যোগ করুন */
export function SectionHead({ sec, lang, active, canCreate, right }: { sec: Section; lang: "bn" | "en"; active: "list" | "new"; canCreate: boolean; right?: React.ReactNode }) {
  const bn = lang === "bn";
  const tab = (on: boolean) =>
    `-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2 text-sm transition ${on ? "font-semibold" : "border-transparent text-gray-600 hover:text-gray-900"}`;
  return (
    <div className="no-print space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full" style={{ background: sec.color }} />
        <div>
          <h1 className="text-xl leading-tight font-bold">{tr(sec.title, lang)}</h1>
          <p className="text-xs text-gray-500">{tr(sec.sub, lang)}</p>
        </div>
        {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
      </div>
      <div className="flex items-end gap-2 border-b border-gray-200">
        <Link href={sec.path} className={tab(active === "list")} style={active === "list" ? { borderColor: sec.color, color: sec.color } : undefined}>
          ☰ {bn ? "তালিকা" : "List"}
        </Link>
        {canCreate && (
          <Link
            href={`${sec.path}/new`}
            className={`mb-1.5 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90`}
            style={{ background: sec.color, boxShadow: active === "new" ? `0 0 0 2px #fff, 0 0 0 4px ${sec.color}` : undefined }}
          >
            ＋ {tr(sec.newLabel, lang)}
          </Link>
        )}
      </div>
    </div>
  );
}
