import { sql } from "drizzle-orm";
import { db } from "@/db";
import { loadCategoryTree } from "@/lib/categories";

/** ক্যাম্পেইন ফর্মের ড্রপডাউন: ক্যাটাগরি, প্রকাশনী, লেখক */
export async function campaignFormOptions() {
  const [tree, p, a] = await Promise.all([
    loadCategoryTree(),
    db.execute(sql`select id, coalesce(nullif(name_bn, ''), name) as name from publications order by 2`),
    db.execute(sql`select id, coalesce(nullif(name_bn, ''), name) as name from authors order by 2`),
  ]);
  type O = { id: number; name: string };
  return {
    cats: tree.list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path })),
    pubs: (p.rows as O[]).map((x) => ({ id: Number(x.id), name: x.name })),
    authors: (a.rows as O[]).map((x) => ({ id: Number(x.id), name: x.name })),
  };
}
