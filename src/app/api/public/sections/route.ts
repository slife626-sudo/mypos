import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson, publicOptions } from "@/lib/public-api";
import { webItems } from "@/lib/web-catalog";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/**
 * ওয়েবসাইটের সেকশন + প্রতিটার বই: GET /api/public/sections?placement=home
 * ?category=islamic-books → ওই ক্যাটাগরি পাতার সেকশনগুলো; ?slug=new-arrivals → একটা সেকশন (page দিয়ে আরও)
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const placement = u.searchParams.get("placement") || null;
  const catSlug = u.searchParams.get("category")?.toLowerCase() || null;
  const slug = u.searchParams.get("slug") || null;
  const page = Math.max(1, Number(u.searchParams.get("page")) || 1);
  const res = await db.execute(sql`
    select s.*, c.slug as category_slug, coalesce(c.name_bn, c.name) as category_name
    from web_sections s left join item_categories c on c.id = s.category_id
    where s.active
      and (s.starts_on is null or s.starts_on <= (now() at time zone 'Asia/Dhaka')::date)
      and (s.ends_on is null or s.ends_on >= (now() at time zone 'Asia/Dhaka')::date)
      ${placement ? sql`and s.placement = ${placement}` : sql``}
      ${slug ? sql`and s.slug = ${slug}` : sql``}
      ${catSlug ? sql`and lower(c.slug) = ${catSlug}` : sql``}
    order by s.sort_order, s.id`);
  type S = {
    id: number;
    title_bn: string;
    title_en: string | null;
    slug: string;
    placement: string;
    source: string;
    category_id: number | null;
    category_slug: string | null;
    category_name: string | null;
    include_sub: boolean;
    sort_by: string;
    item_limit: number;
    layout: string;
    in_stock_only: boolean;
    banner_url: string | null;
    link_url: string | null;
  };
  const secs = res.rows as S[];
  const out = await Promise.all(
    secs.map(async (s) => {
      const lim = Number(s.item_limit) || 12;
      const r = await webItems({
        source: s.source,
        categoryId: s.category_id,
        includeSub: s.include_sub,
        sortBy: s.sort_by,
        limit: lim,
        offset: slug ? (page - 1) * lim : 0,
        inStockOnly: s.in_stock_only,
        sectionId: s.id,
      });
      return {
        id: s.id,
        title: s.title_bn,
        titleEn: s.title_en,
        slug: s.slug,
        placement: s.placement,
        layout: s.layout,
        banner: s.banner_url,
        // "সব দেখুন" লিংক: নিজের লিংক, না হলে ক্যাটাগরি পাতা
        moreUrl: s.link_url || (s.category_slug ? `/category/${s.category_slug}` : `/section/${s.slug}`),
        category: s.category_slug ? { slug: s.category_slug, name: s.category_name } : null,
        total: r.total,
        items: r.items,
      };
    }),
  );
  if (slug) return out[0] ? publicJson(out[0]) : publicJson({ error: "not found" }, 404);
  return publicJson({ sections: out });
}
