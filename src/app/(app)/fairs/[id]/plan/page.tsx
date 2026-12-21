import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse } from "@/lib/docs";
import { fairPrevious, fairReport, getFair } from "@/lib/fairs";
import { PlanTable, type PlanRow } from "./PlanTable";

export const metadata = { title: "মেলায় বই পাঠানোর পরিকল্পনা" };

/** নতুন বছরের মেলা: গতবার কী গিয়েছিল, কত বিক্রি হয়েছিল দেখে এবারের তালিকা */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const f = await getFair(Number((await params).id));
  if (!f || f.status !== "open" || !user.perms.has("transfers.manage") || !(await canUseWarehouse(user, f.home_warehouse_id))) notFound();
  const prev = await fairPrevious(f, 3);
  const reps = await Promise.all(prev.map((p) => fairReport(p)));
  const ids = [...new Set(reps.flat().map((r) => Number(r.item_id)))];
  const stock = new Map<number, number>();
  if (ids.length) {
    const r = await db.execute(sql`select item_id, sum(qty)::float as q from stock_movements where warehouse_id = ${f.home_warehouse_id}
      and item_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) group by 1`);
    for (const x of r.rows as { item_id: number; q: number }[]) stock.set(Number(x.item_id), x.q);
  }
  const rows: PlanRow[] = ids.map((id) => {
    const hist = reps.map((rep) => {
      const x = rep.find((r) => Number(r.item_id) === id);
      return x ? { sent: x.sent, sold: x.sold } : null;
    });
    const any = reps.flat().find((r) => Number(r.item_id) === id)!;
    const last = hist[0];
    const st = Math.max(0, Math.floor(stock.get(id) ?? 0));
    // প্রস্তাব: গতবারের বিক্রির চেয়ে ২০% বেশি (একটাও না চললে ০), দোকানের স্টকের বেশি নয়
    const want = last ? (last.sold > 0 ? Math.ceil(last.sold * 1.2) : 0) : 0;
    return { id, name: any.name, publisher: any.publisher, hist, stock: st, suggest: Math.min(st, want) };
  });
  rows.sort((a, b) => (b.hist[0]?.sold ?? 0) - (a.hist[0]?.sold ?? 0) || a.name.localeCompare(b.name, "bn"));
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/fairs/${f.id}`} className="text-sm text-brand hover:underline">
          ← {f.name}
        </Link>
        <h1 className="text-xl font-bold">📦 গতবারের তালিকা থেকে বই পাঠানোর পরিকল্পনা</h1>
        <p className="text-sm text-gray-600">
          আগের {prev.length}টা বছরের হিসাব পাশাপাশি দেওয়া আছে। "এবার পাঠাবেন" ঘরে গতবারের বিক্রির চেয়ে ২০% বেশি প্রস্তাব করা আছে (দোকানের স্টকের বেশি নয়)। ইচ্ছামতো বদলান, ০ দিলে বাদ যাবে। তারপর "খসড়া তালিকায় নিন" চাপুন। সেখানে নতুন বইও স্ক্যান করে যোগ করে খসড়া সেভ করবেন, পরে যাচাই করে চূড়ান্ত ও পাঠানো।
        </p>
      </div>
      <PlanTable fairId={f.id} years={prev.map((p) => p.name)} rows={rows} />
    </div>
  );
}
