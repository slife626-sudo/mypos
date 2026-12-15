import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { costMismatches } from "@/lib/cost-check";
import { allowedWarehouses } from "@/lib/docs";

/** ক্রয়মূল্যের গরমিল থাকলে ছোট সতর্কবার্তা — শুধু "লেনদেন — এডিট / মুছে ফেলা" অনুমতি থাকলে */
export async function CostAlert() {
  const user = await getCurrentUser();
  if (!user?.perms.has("transactions.manage")) return null;
  const rows = await costMismatches((await allowedWarehouses(user)).map((w) => w.id));
  if (!rows.length) return null;
  const bn = (n: number) => n.toLocaleString("bn-BD");
  return (
    <div className="no-print mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
      <span>
        ⚠ {bn(new Set(rows.map((r) => r.itemId)).size)}টা বইয়ের {bn(rows.reduce((a, r) => a + r.sales, 0))}টা বিক্রিতে এমন ক্রয়মূল্য আছে, যে দরে এখন কোনো ক্রয় নেই। লাভ ভুল দেখাতে পারে।
      </span>
      <Link href="/purchases/cost-check" className="font-semibold text-brand hover:underline">
        দেখে ঠিক করুন →
      </Link>
    </div>
  );
}
