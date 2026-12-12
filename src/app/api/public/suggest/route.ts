import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson, publicOptions } from "@/lib/public-api";
import { webItems } from "@/lib/web-catalog";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/**
 * সার্চ বক্সের সাজেশন: GET /api/public/suggest?q=হিসনুল
 * বই (নাম, ট্যাগ, কি-ওয়ার্ড, বিষয়, লেখক, প্রকাশনী, বারকোড সব জায়গা থেকে) + মিলে যাওয়া বিষয়, লেখক ও প্রকাশনী।
 * যাদের নামের শুরুতেই মিল, তারা আগে।
 */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 2) return publicJson({ q, books: [], categories: [], authors: [], publishers: [] });
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const [b, a, p, c] = await Promise.all([
    webItems({ source: "all", q, sortBy: "bestseller", limit: 40 }),
    db.execute(sql`select a.id, coalesce(nullif(a.name_bn, ''), a.name) as name, coalesce(nullif(a.slug, ''), a.id::text) as slug, a.photo_url as image,
        (select count(*) from items i where i.active and i.is_ecommerce and (i.author_id = a.id or i.translator_id = a.id))::int as n
      from authors a where (a.name ilike ${like} or a.name_bn ilike ${like}) order by n desc limit 3`),
    db.execute(sql`select p.id, coalesce(nullif(p.name_bn, ''), p.name) as name, coalesce(nullif(p.slug, ''), p.id::text) as slug, p.logo_url as image,
        (select count(*) from items i where i.active and i.is_ecommerce and i.publication_id = p.id)::int as n
      from publications p where (p.name ilike ${like} or p.name_bn ilike ${like}) order by n desc limit 2`),
    db.execute(sql`select c.id, coalesce(nullif(c.name_bn, ''), c.name) as name, c.slug, c.image_url as image,
        (select count(*) from items i where i.active and i.is_ecommerce and (i.category_id in
          (with recursive s(id) as (select c.id union select x.id from item_categories x join s on x.parent_id = s.id) select id from s)))::int as n
      from item_categories c where c.active and c.show_on_web and coalesce(c.slug, '') <> '' and (c.name ilike ${like} or c.name_bn ilike ${like})
      order by (coalesce(nullif(c.name_bn, ''), c.name) ilike ${q.replace(/[\\%_]/g, (x) => "\\" + x) + "%"}) desc, n desc limit 3`),
  ]);
  const ql = q.toLowerCase();
  const score = (name: string) => {
    const n = name.toLowerCase();
    return n.startsWith(ql) ? 0 : n.includes(ql) ? 1 : 2; // ২ = ট্যাগ/লেখক/প্রকাশনী থেকে মিল
  };
  const books = b.items
    .map((x, i) => ({ x, s: score(x.nameBn || x.name) * 1000 + i }))
    .sort((m, n) => m.s - n.s)
    .slice(0, 10)
    .map(({ x }) => ({
      id: x.id,
      name: x.nameBn || x.name,
      author: x.author,
      publisher: x.publisher,
      image: x.image,
      price: x.price,
      mrp: x.mrp,
      discount: x.discount,
      inStock: x.inStock,
      preorder: x.preorder,
      upcoming: x.upcoming,
      variantCount: x.variantCount,
    }));
  type P = { id: number; name: string; slug: string; image: string | null; n: number };
  const ppl = (rows: unknown[]) => (rows as P[]).filter((x) => Number(x.n) > 0).map((x) => ({ name: x.name, slug: x.slug, image: x.image, count: Number(x.n) }));
  return publicJson({ q, total: b.total, books, categories: ppl(c.rows), authors: ppl(a.rows), publishers: ppl(p.rows) }, 200);
}
