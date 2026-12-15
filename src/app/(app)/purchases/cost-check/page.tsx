import Link from "next/link";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { costMismatches } from "@/lib/cost-check";
import { allowedWarehouses } from "@/lib/docs";
import { CostRow } from "./CostRow";

export const metadata = { title: "Cost check" };
export const dynamic = "force-dynamic";

/** বিক্রিতে ভুল ক্রয়মূল্য বসে থাকলে দেখা ও এক চাপে ঠিক করা */
export default async function CostCheck({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requirePerm("transactions.manage");
  const sp = await searchParams;
  const rows = await costMismatches((await allowedWarehouses(user)).map((w) => w.id));
  return (
    <div className="max-w-3xl space-y-3">
      <Link href="/purchases" className="text-sm text-brand hover:underline">
        ← ক্রয় তালিকা
      </Link>
      <div>
        <h1 className="text-xl font-bold">ক্রয়মূল্যের গরমিল</h1>
        <p className="text-sm text-gray-600">ভুল দরে ক্রয় সেভ করে বই বিক্রির পর ক্রয়টা এডিট বা বাতিল করলে, আগের বিক্রিগুলোতে ভুল দরটাই থেকে যায়। তাতে লাভ আর স্টকের মূল্য ভুল দেখায়।</p>
      </div>
      <Flash
        ok={sp.ok === "fixed" ? "ঠিক করা হয়েছে — লাভ ও স্টকের মূল্য হালনাগাদ" : undefined}
        err={sp.err === "gone" ? "এই গরমিলটা আর নেই — হয়তো আগেই ঠিক করা হয়েছে" : sp.err === "bad" ? "এই দরে ওই বইয়ের কোনো ক্রয় নেই — আবার বাছুন" : undefined}
      />
      {rows.length === 0 ? (
        <div className="card py-10 text-center">
          <p className="font-semibold text-green-700">সব ঠিক আছে</p>
          <p className="mt-1 text-sm text-gray-500">প্রতিটা বিক্রির ক্রয়মূল্য কোনো না কোনো আসল ক্রয়ের সাথে মেলে।</p>
        </div>
      ) : (
        rows.map((x) => <CostRow key={`${x.itemId}-${x.cost}`} x={x} />)
      )}
    </div>
  );
}
