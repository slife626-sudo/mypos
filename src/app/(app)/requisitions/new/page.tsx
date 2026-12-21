import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { warehouses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createRequisition } from "../actions";
import { RequisitionEditor, type ReqLine } from "./RequisitionEditor";

export const metadata = { title: "New requisition" };

/** নতুন রিকুইজিশন · ?low=1&wh=&sup= → ওই শাখার লো-স্টক বইগুলো দিয়ে শুরু */
export default async function NewRequisition({ searchParams }: { searchParams: Promise<{ low?: string; wh?: string; sup?: string }> }) {
  const user = await requireUser();
  if (!user.perms.has("requisitions.create")) redirect("/requisitions");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const mine = await allowedWarehouses(user, { noFair: true });
  if (!mine.length) return <NoWarehouse lang={lang} />;
  const all = await db.select({ id: warehouses.id, name: warehouses.name }).from(warehouses).where(eq(warehouses.active, true)).orderBy(asc(warehouses.name));
  if (all.length < 2)
    return <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{bn ? "রিকুইজিশনের জন্য অন্তত দুটো ওয়্যারহাউস লাগবে।" : "At least two warehouses are needed."}</p>;

  const reqWh = mine.some((w) => w.id === Number(sp.wh)) ? Number(sp.wh) : mine[0].id;
  const supWh = all.some((w) => w.id === Number(sp.sup) && w.id !== reqWh) ? Number(sp.sup) : undefined;
  let lines: ReqLine[] = [];
  let lowInfo = "";
  if (sp.low === "1") {
    // রিঅর্ডার লেভেলের সমান বা নিচে → লেভেলের দ্বিগুণ পর্যন্ত পূরণের প্রস্তাব
    const res = await db.execute(sql`
      with st as (
        select i.id, i.sku, i.name, i.unit,
               concat_ws(' · ', i.sku, (select coalesce(name_bn, name) from publications where id = i.publication_id),
                         (select coalesce(name_bn, name) from authors where id = i.author_id)) as meta,
               coalesce((select level from item_reorder_levels r where r.item_id = i.id and r.warehouse_id = ${reqWh}), i.reorder_level) as lvl,
               coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${reqWh}), 0)::float as mine,
               ${supWh ? sql`coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${supWh}), 0)::float` : sql`null::float`} as sup
        from items i
        where i.active and not i.is_package and i.item_type = 'product'
      )
      select * from st where lvl > 0 and mine <= lvl order by name limit 300`);
    const rows = res.rows as { id: number; sku: string; name: string; unit: string; meta: string; lvl: number; mine: number; sup: number | null }[];
    lines = rows.map((r) => ({
      itemId: Number(r.id),
      sku: r.sku,
      name: r.name,
      meta: r.meta,
      unit: r.unit,
      qty: String(Math.max(1, Math.ceil(Number(r.lvl) * 2 - Math.max(0, Number(r.mine))))),
      note: "",
      myStock: Number(r.mine),
      supStock: r.sup === null ? undefined : Number(r.sup),
    }));
    lowInfo = rows.length
      ? bn
        ? `⚡ লো-স্টকের ${rows.length}টি বই যোগ হয়েছে — পরিমাণ = রিঅর্ডার লেভেলের দ্বিগুণ থেকে বর্তমান স্টক বাদ। দরকার মতো বদলান বা মুছুন।`
        : `⚡ ${rows.length} low-stock items added (qty = 2 × reorder level − stock).`
      : bn
        ? "এই শাখায় রিঅর্ডার লেভেলের নিচে কোনো বই নেই (অথবা রিঅর্ডার লেভেল দেওয়া নেই — স্টক পেইজে দিন)।"
        : "No items at or below reorder level in this branch.";
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold">{bn ? "নতুন রিকুইজিশন (চাহিদাপত্র)" : "New requisition"}</h1>
          <p className="text-sm text-gray-500">{bn ? "অন্য শাখার কাছে বই চান — তারা \"আগত চাহিদা\"-তে দেখে পাঠাবে" : "Ask another branch for books — they'll see it under Incoming"}</p>
        </div>
        <Link href="/requisitions" className="ml-auto text-sm text-brand hover:underline">
          ← {bn ? "তালিকা" : "List"}
        </Link>
      </div>
      {lowInfo && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{lowInfo}</p>}
      <RequisitionEditor
        key={`${sp.low ?? ""}-${reqWh}-${supWh ?? ""}`}
        lang={lang}
        myWhs={mine.map((w) => ({ id: w.id, name: w.name }))}
        allWhs={all}
        today={todayDhaka()}
        action={createRequisition}
        initial={{ reqWh, supWh, lines }}
      />
    </div>
  );
}
