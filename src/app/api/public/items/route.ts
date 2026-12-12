import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson, publicOptions } from "@/lib/public-api";
import { webItems } from "@/lib/web-catalog";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/**
 * ক্যাটাগরি পাতা / খোঁজ: GET /api/public/items?category=islamic-books&sort=newest&page=1&limit=24
 * ফিল্টার: &f.size=XL&f.color=লাল (ক্যাটাগরির "ওয়েবে ফিল্টার" টিক দেওয়া ঘর) · খোঁজ: &q=নামাজ · &instock=1
 * নির্দিষ্ট বই (উইশলিস্ট): &ids=12,45,78 (সর্বোচ্চ ১০০)
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const catSlug = u.searchParams.get("category")?.toLowerCase() || null;
  let categoryId: number | null = null;
  if (catSlug) {
    const r = await db.execute(sql`select id from item_categories where lower(slug) = ${catSlug} and active and show_on_web limit 1`);
    if (!r.rows.length) return publicJson({ error: "category not found" }, 404);
    categoryId = Number((r.rows[0] as { id: number }).id);
  }
  const idsQ = u.searchParams.get("ids");
  const onlyIds = idsQ == null ? undefined : idsQ.split(",").map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 100);
  const limit = Math.max(1, Math.min(onlyIds ? 100 : 60, Number(u.searchParams.get("limit")) || (onlyIds ? 100 : 24)));
  const page = Math.max(1, Number(u.searchParams.get("page")) || 1);
  const attrs: Record<string, string> = {};
  for (const [k, v] of u.searchParams) if (k.startsWith("f.") && v) attrs[k.slice(2)] = v.slice(0, 100);
  const r = await webItems({
    source: categoryId ? "category" : "all",
    categoryId,
    sortBy: u.searchParams.get("sort") || "newest",
    limit,
    offset: (page - 1) * limit,
    inStockOnly: u.searchParams.get("instock") === "1",
    attrs,
    q: u.searchParams.get("q")?.slice(0, 100) ?? undefined,
    onlyIds,
  });
  return publicJson({ page, limit, total: r.total, pages: Math.ceil(r.total / limit), items: r.items });
}
