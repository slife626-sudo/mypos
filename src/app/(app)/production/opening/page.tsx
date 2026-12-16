import Link from "next/link";
import { sql } from "drizzle-orm";
import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { loadProduction, productionReady } from "@/lib/production";
import { isFixedStep } from "@/lib/production-calc";
import { NotReady } from "../NotReady";
import { OpeningForm } from "./OpeningForm";

export const metadata = { title: "আগের প্লেট ও জমা মাল" };

export default async function Opening() {
  await requirePerm("production.work");
  if (!(await productionReady())) return <NotReady />;
  const [last] = await loadProduction(sql`o.status <> 'cancelled' and o.customer_id is null`, sql`o.id desc`, 1);
  const names = (lane: string, def: string[]) => {
    const l = last?.steps.filter((s) => s.lane === lane && s.kind === "work" && !isFixedStep(s.name)).map((s) => s.name) ?? [];
    return l.length ? l : def;
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto max-w-3xl">
          <h1 className="text-xl font-bold">আগের প্লেট ও জমা মাল তোলা</h1>
          <p className="mt-1 text-sm text-gray-700">ম্যানুয়াল হিসাবের সময় থেকে যেসব বইয়ের প্লেট বানানো আছে, বা ভিতর ও কভার পড়ে আছে, একবারে এখানে তুলুন। বাঁধাই শেষ বই এখানে নয়, সেগুলো <Link href="/inventory/adjustments/new" className="text-brand underline">ওপেনিং স্টকে</Link> তুলবেন।</p>
        </div>
        <Link href="/production" className="btn-outline">সব অর্ডার</Link>
      </div>
      <OpeningForm today={todayDhaka()} inner={names("inner", ["ফর্মা ভাঁজ", "সেলাই"])} cover={names("cover", ["লেমিনেশন (ম্যাট)", "স্পট ইউভি", "ফয়েল"])} />
    </div>
  );
}
