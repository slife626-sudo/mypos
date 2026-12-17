import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { productionReady } from "@/lib/production";
import { rateItems, sheetReady } from "@/lib/rate-items";
import { NotReady } from "../NotReady";
import { ProdNav } from "../ProdNav";
import { RatesEditor } from "./RatesEditor";

export const metadata = { title: "দরের তালিকা" };

export default async function Rates() {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const [rates, sheet] = await Promise.all([rateItems(), sheetReady()]);
  if (!rates || !sheet)
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
        <h1 className="text-lg font-bold">দরের তালিকা চালু করতে একটা কাজ বাকি</h1>
        <p className="mt-1 text-sm">Neon-এর SQL Editor-এ {rates ? "production-5.sql" : "production-4.sql ও production-5.sql"} ফাইলের লেখা পেস্ট করে Run দিন। তারপর এই পাতা রিফ্রেশ করুন।</p>
      </div>
    );
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="rates" />
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-auto max-w-2xl">
          <h1 className="text-xl font-bold">দরের তালিকা</h1>
          <p className="mt-1 text-sm text-gray-700">শুধু নাম আর দর। কোনটা রিমে, কোনটা ফর্মায়, পাশে লেখাই থাকে। কাগজে শিটের মাপ বাছুন, এক শিটে কয় ফর্মা হয় সিস্টেম নিজে বের করবে। এখানে দর বদলালে পরের সব হিসাবে নতুন দর আসে, আগের সেভ করা কোটেশন বদলায় না।</p>
        </div>
        <Link href="/production/quotes" className="btn-outline">সব হিসাব</Link>
        <Link href="/production/quotes/new" className="btn-outline">+ নতুন হিসাব</Link>
      </div>
      <RatesEditor init={rates} />
    </div>
  );
}
