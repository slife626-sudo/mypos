"use client";

import Link from "next/link";
import type { Flow } from "@/lib/order-flow";

const bn = (n: number) => n.toLocaleString("bn-BD");
type Step = { key: string; label: string; n: number; sub: string; href: string; color: string; tab?: string };

/** অর্ডার → বুক → পথে → পৌঁছেছে: এক নজরে, যেকোনো ধাপে এক চাপে যাওয়া যায় */
export function FlowStrip({ f, active, onTab }: { f: Flow; active: string; onTab?: (tab: string) => void }) {
  const steps: Step[] = [
    ...(f.orders !== null ? [{ key: "orders", label: "নতুন অর্ডার", n: f.orders, sub: f.ordersToday ? `আজ এসেছে ${bn(f.ordersToday)}` : "কনফার্ম বাকি", href: "/sales/drafts", color: "#d97706" }] : []),
    { key: "pending", label: "বুক বাকি", n: f.pending, sub: `বিল হয়েছে, পাঠানো হয়নি`, href: "/courier?tab=pending", color: "#ea580c", tab: "pending" },
    { key: "moving", label: "পথে আছে", n: f.moving, sub: f.bookedToday ? `আজ বুক ${bn(f.bookedToday)}` : "Steadfast-এর হাতে", href: "/courier?tab=moving", color: "#2563eb", tab: "moving" },
    ...(f.problem ? [{ key: "problem", label: "সমস্যা", n: f.problem, sub: "দেখে নিন", href: "/courier?tab=problem", color: "#dc2626", tab: "problem" }] : []),
    { key: "done", label: "পৌঁছেছে", n: f.done, sub: `এই মাসে${f.doneToday ? ` · আজ ${bn(f.doneToday)}` : ""}`, href: "/courier?tab=done", color: "#16a34a", tab: "done" },
    { key: "back", label: "বাতিল / ফেরত", n: f.back, sub: `এই মাসে${f.backToday ? ` · আজ ${bn(f.backToday)}` : ""}`, href: "/courier?tab=back", color: "#b45309", tab: "back" },
  ];
  return (
    <nav aria-label="অর্ডার থেকে ডেলিভারি" className="no-print grid grid-cols-3 gap-2 md:flex md:overflow-x-auto md:pb-1">
      {steps.map((s, i) => {
        const on = s.key === active;
        return (
          <div key={s.key} className="min-w-0 md:flex md:shrink-0 md:items-center md:gap-2">
            {i > 0 && <span aria-hidden className="hidden text-gray-300 md:inline">›</span>}
            <Link
              href={s.href}
              aria-current={on ? "page" : undefined}
              onClick={(e) => {
                if (onTab && s.tab) {
                  e.preventDefault();
                  onTab(s.tab);
                }
              }}
              className={`block h-full min-w-0 rounded-xl border px-2.5 py-2 md:min-w-32 md:px-3 ${on ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-200 bg-white hover:border-gray-400"}`}
              style={on ? undefined : { borderLeft: `4px solid ${s.color}` }}
            >
              <span className={`block text-sm ${on ? "text-white" : "text-gray-700"}`}>{s.label}</span>
              <b className="block text-2xl leading-tight tabular-nums">{bn(s.n)}</b>
              <span className={`block text-xs ${on ? "text-blue-100" : "text-gray-500"}`}>{s.sub}</span>
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
