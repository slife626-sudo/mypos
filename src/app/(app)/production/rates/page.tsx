import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { productionReady } from "@/lib/production";
import { rateItems } from "@/lib/rate-items";
import { NotReady } from "../NotReady";
import { RatesEditor } from "./RatesEditor";

export const metadata = { title: "দরের আইটেম" };

export default async function Rates() {
  await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const rates = await rateItems();
  if (!rates)
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
        <h1 className="text-lg font-bold">দরের আইটেম চালু করতে একটা কাজ বাকি</h1>
        <p className="mt-1 text-sm">Neon-এর SQL Editor-এ production-4.sql ফাইলের লেখা পেস্ট করে Run দিন। তারপর এই পাতা রিফ্রেশ করুন।</p>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-auto max-w-2xl">
          <h1 className="text-xl font-bold">দরের আইটেম</h1>
          <p className="mt-1 text-sm text-gray-700">কাগজ, ছাপা, লেমিনেশন, বাঁধাই: কোনটার এখন কত দর, একবার লিখে রাখুন। খরচের হিসাবে নাম বাছলেই দর বসে যাবে। এখানে দর বদলালে পরের সব হিসাবে নতুন দর আসবে, আগের সেভ করা কোটেশন বদলাবে না।</p>
        </div>
        <Link href="/production/quotes" className="btn-outline">সব হিসাব</Link>
        <Link href="/production/quotes/new" className="btn-outline">+ নতুন হিসাব</Link>
      </div>
      <RatesEditor init={rates} />
    </div>
  );
}
