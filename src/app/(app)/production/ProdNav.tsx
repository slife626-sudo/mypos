import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";

const TABS = [
  ["today", "আজ", "production.view"], ["", "অর্ডার", "production.view"], ["schedule", "সময়সূচি", "production.view"], ["paper", "কাগজ", "production.view"], ["stock", "মধ্যবর্তী স্টক", "production.view"],
  ["reprint", "পুনর্মুদ্রণ", "production.quote"], ["profit", "আসল লাভ", "production.quote"], ["quotes", "হিসাব ও কোটেশন", "production.quote"], ["rates", "দরের তালিকা", "production.quote"],
] as const;

/** প্রোডাকশনের সব পাতার উপরের ট্যাব */
export function ProdNav({ user, at }: { user: CurrentUser; at: (typeof TABS)[number][0] }) {
  return (
    <nav aria-label="প্রোডাকশন" className="no-print -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {TABS.filter((t) => user.perms.has(t[2])).map(([k, n]) => (
        <Link key={k} href={k ? `/production/${k}` : "/production"} aria-current={k === at ? "page" : undefined} className={`min-h-10 shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${k === at ? "bg-[#0b2350] text-white" : "border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}>{n}</Link>
      ))}
    </nav>
  );
}
export function NeedSql6() {
  return (
    <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
      <h1 className="text-lg font-bold">এই পাতা চালু করতে একটা কাজ বাকি</h1>
      <p className="mt-1 text-sm">Neon-এর SQL Editor-এ production-6.sql ফাইলের লেখা পেস্ট করে Run দিন। তারপর এই পাতা রিফ্রেশ করুন।</p>
    </div>
  );
}
