import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson, publicOptions } from "@/lib/public-api";
import { sectionData, type SectionRow } from "@/lib/web-home";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/**
 * ওয়েবসাইটের সেকশন + প্রতিটার বই: GET /api/public/sections?placement=home
 * ?category=islamic-books → ওই ক্যাটাগরি পাতার সেকশনগুলো; ?slug=new-arrivals → একটা সেকশন (page দিয়ে আরও)
 * প্রতিটা সেকশনের type: books (items[]) · hero (banners[]) · trust (trust[]) · category-grid (categories[]) · authors / publishers (people[])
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
  type S = SectionRow & {
    title_bn: string;
    title_en: string | null;
    slug: string;
    placement: string;
    category_slug: string | null;
    category_name: string | null;
    layout: string;
    banner_url: string | null;
    link_url: string | null;
  };
  const secs = res.rows as S[];
  const MORE: Record<string, string> = { authors: "/authors", publishers: "/publishers", new: "/search?sort=newest", bestseller: "/search?sort=popularity" };
  const out = await Promise.all(
    secs.map(async (s) => {
      const lim = Number(s.item_limit) || 12;
      const d = await sectionData(s, slug ? (page - 1) * lim : 0);
      return {
        id: s.id,
        title: s.title_bn,
        titleEn: s.title_en,
        slug: s.slug,
        placement: s.placement,
        /** items | banners | trust | categories | people — ওয়েবসাইট এটা দেখে কোন ডিজাইন বসাবে ঠিক করবে */
        type: s.source === "hero" ? "hero" : s.source === "trust" ? "trust" : s.source === "catgrid" ? "category-grid" : s.source === "authors" || s.source === "publishers" ? s.source : "books",
        layout: s.layout,
        banner: s.banner_url,
        // "সব দেখুন" লিংক: নিজের লিংক, না হলে ক্যাটাগরি পাতা
        moreUrl: s.link_url || (s.category_slug && s.source === "category" ? `/category/${s.category_slug}` : MORE[s.source] ?? `/section/${s.slug}`),
        category: s.category_slug ? { slug: s.category_slug, name: s.category_name } : null,
        ...d,
      };
    }),
  );
  if (slug) return out[0] ? publicJson(out[0]) : publicJson({ error: "not found" }, 404);
  return publicJson({ sections: out });
}
