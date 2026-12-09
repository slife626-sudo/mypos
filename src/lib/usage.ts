import { sql } from "drizzle-orm";
import { db } from "@/db";

/** একটা রেকর্ড কোথায় কোথায় ব্যবহার হচ্ছে (মোছা যাবে কি না দেখাতে) */
export async function usageOf(key: string, id: number): Promise<{ bn: string; en: string; n: number }[]> {
  try {
    return await usageInner(key, id);
  } catch (e) {
    console.error("usageOf", key, id, e);
    return [];
  }
}

async function usageInner(key: string, id: number): Promise<{ bn: string; en: string; n: number }[]> {
  const q = async (s: ReturnType<typeof sql>) => Number(((await db.execute(s)).rows[0] as { n: number }).n);
  const list: { bn: string; en: string; n: number }[] = [];
  const add = (bn: string, en: string, n: number) => n > 0 && list.push({ bn, en, n });
  if (key === "authors") {
    add("বইয়ের লেখক", "Books (author)", await q(sql`select count(*)::int n from items where author_id = ${id}`));
    add("বইয়ের অনুবাদক", "Books (translator)", await q(sql`select count(*)::int n from items where translator_id = ${id}`));
    add("বইয়ের সম্পাদক", "Books (editor)", await q(sql`select count(*)::int n from items where editor_id = ${id}`));
  } else if (key === "publications") {
    add("বই", "Books", await q(sql`select count(*)::int n from items where publication_id = ${id}`));
  } else if (key === "warehouses") {
    const r = (
      await db.execute(sql`select
        (select count(*) from sales where warehouse_id = ${id})::int as sales,
        (select count(*) from purchases where warehouse_id = ${id})::int as purchases,
        (select count(*) from transfers where from_warehouse_id = ${id} or to_warehouse_id = ${id})::int as transfers,
        (select count(*) from stock_adjustments where warehouse_id = ${id})::int as adj,
        (select count(*) from stock_movements where warehouse_id = ${id})::int as moves`)
    ).rows[0] as Record<string, number>;
    add("বিক্রয়", "Sales", Number(r.sales));
    add("ক্রয়", "Purchases", Number(r.purchases));
    add("ট্রান্সফার", "Transfers", Number(r.transfers));
    add("স্টক সমন্বয়", "Adjustments", Number(r.adj));
    add("স্টকের হিসাব (এন্ট্রি)", "Stock entries", Number(r.moves));
  } else if (key === "companies") {
    add("ওয়্যারহাউস", "Warehouses", await q(sql`select count(*)::int n from warehouses where company_id = ${id}`));
  }
  return list;
}
