import { unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cleanDoc, dataNeeds, type LpData, type LpDoc, type LpItem, type LpProduct } from "./landing-shared";
import { productReviews } from "./reviews";
import { getProduct, getSite, type Product } from "./shop";
import { webItems, type WebItem } from "./web-catalog";
import { campaignBy } from "./web-home";

/** ল্যান্ডিং পেইজ — ডাটাবেস থেকে পড়া, আর ভেতরের বই/দাম/রিভিউ আনা */

export type LpRow = {
  id: number;
  title: string;
  slug: string;
  active: boolean;
  published: boolean;
  /** পাবলিশ করার পরে আবার এডিট হয়েছে */
  dirty: boolean;
  views: number;
  orders: number;
  updated: string;
  pr: string;
  ac: string;
};

/** তালিকা; টেবিল এখনো না থাকলে null */
export async function landingList(): Promise<LpRow[] | null> {
  try {
    const r = await db.execute(sql`
      select id, title, slug, active, live is not null as published, (live is not null and live <> draft) as dirty, views, orders,
             to_char(updated_at at time zone 'Asia/Dhaka', 'DD Mon YYYY, HH12:MI AM') as updated,
             draft -> 'theme' ->> 'pr' as pr, draft -> 'theme' ->> 'ac' as ac
      from web_landing_pages order by updated_at desc`);
    return (r.rows as LpRow[]).map((x) => ({ ...x, id: Number(x.id), views: Number(x.views), orders: Number(x.orders) }));
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
}
/** Postgres: undefined_table */
export const isMissingTable = (e: unknown): boolean => {
  const x = e as { code?: string; cause?: unknown } | null;
  return Boolean(x && (x.code === "42P01" || (x.cause && isMissingTable(x.cause))));
};

export async function landingById(id: number): Promise<{ id: number; title: string; slug: string; active: boolean; rev: number; published: boolean; dirty: boolean; doc: LpDoc } | null> {
  const r = await db.execute(sql`select id, title, slug, active, rev, draft, live is not null as published, (live is not null and live <> draft) as dirty from web_landing_pages where id = ${id}`);
  const x = r.rows[0] as { id: number; title: string; slug: string; active: boolean; rev: number; draft: unknown; published: boolean; dirty: boolean } | undefined;
  return x ? { id: Number(x.id), title: x.title, slug: x.slug, active: x.active, rev: Number(x.rev), published: x.published, dirty: x.dirty, doc: cleanDoc(x.draft) } : null;
}

export type SavedLayout = { id: number; name: string; kind: "section" | "page"; doc: LpDoc };
/** "আমার লেআউট" — সেকশনও এক-সেকশনের পেইজ হিসেবেই রাখা */
export async function savedLayouts(): Promise<SavedLayout[]> {
  try {
    const r = await db.execute(sql`select id, name, kind, data from web_landing_layouts order by id desc limit 200`);
    return (r.rows as { id: number; name: string; kind: string; data: unknown }[]).map((x) => ({ id: Number(x.id), name: x.name, kind: x.kind === "page" ? "page" : "section", doc: cleanDoc(x.data) }));
  } catch (e) {
    if (isMissingTable(e)) return [];
    throw e;
  }
}

// ───────────────────────── ভেতরের ডাটা ─────────────────────────
const lpItem = (b: WebItem): LpItem => ({
  id: b.id,
  name: b.nameBn || b.name,
  image: b.image,
  mrp: b.mrp,
  price: b.price,
  discount: b.discount,
  who: b.author ?? "",
  inStock: b.inStock,
  preorder: b.preorder,
  upcoming: b.upcoming,
  variantCount: b.variantCount,
});
const lpProduct = (p: Product): LpProduct => {
  // অর্ডারের নিয়ম চেকআউটের মতোই: একাধিক সংস্করণ হলে একটা বাছতে হয়
  const variants = p.variants.length > 1 ? p.variants.map((v) => ({ id: v.id, label: v.label, mrp: v.mrp, price: v.price, ok: v.inStock })) : [];
  return {
    id: p.id,
    name: p.name,
    image: p.image,
    mrp: p.mrp,
    price: p.price,
    discount: p.discount,
    who: p.people.author.map((a) => a.name).join(", "),
    by: p.publisher?.name ?? "",
    inStock: p.inStock,
    preorder: p.preorder,
    upcoming: p.upcoming,
    variantCount: p.variants.length,
    variants,
    ok: variants.length ? variants.some((v) => v.ok) : p.inStock || p.preorder,
    look: p.look,
  };
};

/** পেইজে যেসব বই, ক্যাম্পেইন, রিভিউ লাগছে সব একসাথে — দাম সবসময় এখনকার */
export async function landingData(d: LpDoc): Promise<LpData> {
  const need = dataNeeds(d);
  const [lists, products, camps, reviews, site] = await Promise.all([
    Promise.all(
      need.lists.map(async ({ id, p }) => {
        const src = String(p.src);
        if (src === "manual") {
          const ids = (p.items as number[]) ?? [];
          if (!ids.length) return [id, []] as const;
          const r = await webItems({ source: "all", onlyIds: ids, limit: 100 });
          // হাতে যে ক্রমে বাছা হয়েছে সেই ক্রমে
          return [id, ids.map((x) => r.items.find((y) => y.id === x)).filter((x): x is WebItem => Boolean(x)).map(lpItem)] as const;
        }
        if (src === "category" && !p.cat) return [id, []] as const;
        if (src === "campaign" && !p.camp) return [id, []] as const;
        const r = await webItems({
          source: src,
          categoryId: src === "category" ? Number(p.cat) : null,
          campaignId: src === "campaign" ? Number(p.camp) : null,
          sortBy: String(p.sort || "") || undefined,
          limit: Number(p.n) || 8,
          inStockOnly: Boolean(p.stock),
        });
        return [id, r.items.map(lpItem)] as const;
      }),
    ),
    Promise.all(need.products.slice(0, 60).map(getProduct)),
    Promise.all(need.camps.map(async (id) => [id, await campaignBy({ id })] as const)),
    Promise.all(need.reviews.map(async (id) => [id, (await productReviews(id)).list.slice(0, 24).map((x) => ({ name: x.name, rating: x.rating, body: x.body }))] as const)),
    getSite(),
  ]);
  return {
    lists: Object.fromEntries(lists.map(([k, v]) => [k, [...v]])),
    products: Object.fromEntries(products.filter((p): p is Product => Boolean(p)).map((p) => [p.id, lpProduct(p)])),
    camps: Object.fromEntries(camps.filter(([, c]) => c).map(([id, c]) => [id, { title: c!.title, endsAt: c!.endsAt, live: c!.live }])),
    reviews: Object.fromEntries(reviews),
    site: { name: site.name, logo: site.logoUrl, hotline: site.hotline, whatsapp: site.whatsapp, pixel: site.fbPixel },
    shop: { zones: site.shipZones, freeOver: site.freeShipOver, bkash: site.bkash, orderNote: site.orderNote },
  };
}

/** ওয়েবসাইটে দেখানোর পেইজ (পাবলিশ করা কপি) — ২ মিনিট ক্যাশ; ক্যাম্পেইন বা সাইট সেটিং বদলালে সাথে সাথে */
export const livePage = unstable_cache(
  async (slug: string): Promise<{ id: number; title: string; doc: LpDoc; data: LpData } | null> => {
    try {
      const r = await db.execute(sql`select id, title, live from web_landing_pages where slug = ${slug} and active and live is not null limit 1`);
      const x = r.rows[0] as { id: number; title: string; live: unknown } | undefined;
      if (!x) return null;
      const doc = cleanDoc(x.live);
      return { id: Number(x.id), title: x.title, doc, data: await landingData(doc) };
    } catch (e) {
      if (isMissingTable(e)) return null;
      throw e;
    }
  },
  ["shop-landing"],
  { revalidate: 120, tags: ["shop-landing", "shop-home", "shop-catalog", "shop-site"] },
);
