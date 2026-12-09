import { sql } from "drizzle-orm";
import { db } from "@/db";
import { webItems, type WebItem } from "./web-catalog";
import { DEFAULT_TRUST, isItemSource, type TrustItem } from "./web-sections-shared";

/** ওয়েবসাইটের হোমপেইজের অংশগুলো: ব্যানার, ক্যাটাগরি গ্রিড, জনপ্রিয় লেখক/প্রকাশনী, সেকশনের ডাটা */

const TODAY = sql`(now() at time zone 'Asia/Dhaka')::date`;
const LIVE = sql`i.active and i.is_ecommerce`;

export type WebBanner = {
  id: number;
  title: string;
  subtitle: string | null;
  tag: string | null;
  image: string | null;
  mobileImage: string | null;
  link: string | null;
  buttonText: string | null;
  bgColor: string | null;
};

/** চালু ব্যানার (তারিখের মধ্যে) — হোমপেইজ বা একটা ক্যাটাগরি পাতার */
export async function webBanners(placement: string, categoryId: number | null = null, limit = 10): Promise<WebBanner[]> {
  const r = await db.execute(sql`
    select id, title_bn, subtitle, tag, image_url, mobile_image_url, link_url, button_text, bg_color
    from web_banners
    where active and placement = ${placement}
      and (starts_on is null or starts_on <= ${TODAY}) and (ends_on is null or ends_on >= ${TODAY})
      ${placement === "category" ? sql`and category_id = ${categoryId ?? 0}` : sql``}
    order by sort_order, id
    limit ${Math.max(1, Math.min(30, limit))}`);
  type R = { id: number; title_bn: string; subtitle: string | null; tag: string | null; image_url: string | null; mobile_image_url: string | null; link_url: string | null; button_text: string | null; bg_color: string | null };
  return (r.rows as R[]).map((b) => ({
    id: Number(b.id),
    title: b.title_bn,
    subtitle: b.subtitle,
    tag: b.tag,
    image: b.image_url,
    mobileImage: b.mobile_image_url,
    link: b.link_url,
    buttonText: b.button_text,
    bgColor: b.bg_color,
  }));
}

export type GridCat = { id: number; name: string; slug: string | null; image: string | null; children: { id: number; name: string; slug: string | null; image: string | null }[] };

/**
 * ক্যাটাগরি গ্রিড: প্রতিটা বক্সে একটা ক্যাটাগরি আর তার কয়েকটা সাব-ক্যাটাগরি (ছবিসহ)।
 * rootId না দিলে "ফিচার্ড" টিক দেওয়া ক্যাটাগরিগুলো; দিলে ওই ক্যাটাগরির সাবগুলো।
 */
export async function catGrid(rootId: number | null, limit: number, childN: number): Promise<GridCat[]> {
  const pr = await db.execute(sql`
    select id, coalesce(name_bn, name) as name, slug, image_url from item_categories
    where active and show_on_web and ${rootId ? sql`parent_id = ${rootId}` : sql`is_featured`}
    order by sort_order, coalesce(name_bn, name)
    limit ${Math.max(1, Math.min(30, limit))}`);
  type C = { id: number; name: string; slug: string | null; image_url: string | null; parent_id?: number };
  const parents = pr.rows as C[];
  if (!parents.length) return [];
  const cr = await db.execute(sql`
    select id, parent_id, coalesce(name_bn, name) as name, slug, image_url from item_categories
    where active and show_on_web and parent_id in (${sql.join(parents.map((p) => sql`${Number(p.id)}`), sql`, `)})
    order by sort_order, coalesce(name_bn, name)`);
  const kids = cr.rows as C[];
  const n = Math.max(0, Math.min(12, childN));
  return parents.map((p) => ({
    id: Number(p.id),
    name: p.name,
    slug: p.slug,
    image: p.image_url,
    children: kids
      .filter((k) => Number(k.parent_id) === Number(p.id))
      .slice(0, n)
      .map((k) => ({ id: Number(k.id), name: k.name, slug: k.slug, image: k.image_url })),
  }));
}

export type PersonKind = "authors" | "publishers";
const PK = {
  authors: { table: sql.raw("authors"), img: sql.raw("photo_url"), fk: sql.raw("author_id") },
  publishers: { table: sql.raw("publications"), img: sql.raw("logo_url"), fk: sql.raw("publication_id") },
} as const;

export type WebPerson = { id: number; name: string; slug: string; image: string | null; books: number; popular: boolean };

/** জনপ্রিয় লেখক / প্রকাশনী: "জনপ্রিয়" টিক দেওয়াগুলো আগে, তারপর যাদের বই বেশি (শুধু যাদের অনলাইনে বই আছে) */
export async function popularPeople(kind: PersonKind, limit: number, popularOnly = false): Promise<WebPerson[]> {
  const k = PK[kind];
  const r = await db.execute(sql`
    select * from (
      select p.id, coalesce(p.name_bn, p.name) as name, coalesce(nullif(p.slug, ''), p.id::text) as slug, p.${k.img} as image, p.is_popular,
             (select count(*) from items i where i.${k.fk} = p.id and ${LIVE})::int as books
      from ${k.table} p
      where p.active ${popularOnly ? sql`and p.is_popular` : sql``}
    ) x where books > 0
    order by is_popular desc, books desc, name
    limit ${Math.max(1, Math.min(3000, limit))}`);
  type R = { id: number; name: string; slug: string; image: string | null; is_popular: boolean; books: number };
  return (r.rows as R[]).map((p) => ({ id: Number(p.id), name: p.name, slug: p.slug, image: p.image, books: Number(p.books), popular: p.is_popular }));
}

export type PersonProfile = WebPerson & { bio: string | null; website?: string | null; subjects: { id: number; name: string; slug: string | null; books: number }[] };

/** লেখক / প্রকাশনীর পাতা: পরিচিতি, ছবি, আর কোন বিষয়ে কয়টা বই */
export async function personProfile(kind: PersonKind, slugOrId: string): Promise<PersonProfile | null> {
  const k = PK[kind];
  const key = slugOrId.trim().toLowerCase().slice(0, 160);
  if (!key) return null;
  const r = await db.execute(sql`
    select p.id, coalesce(p.name_bn, p.name) as name, coalesce(nullif(p.slug, ''), p.id::text) as slug, p.${k.img} as image, p.is_popular, p.bio
           ${kind === "publishers" ? sql`, p.website` : sql``},
           (select count(*) from items i where i.${k.fk} = p.id and ${LIVE})::int as books
    from ${k.table} p
    where p.active and (lower(p.slug) = ${key} or p.id::text = ${key})
    limit 1`);
  type R = { id: number; name: string; slug: string; image: string | null; is_popular: boolean; bio: string | null; website?: string | null; books: number };
  const p = r.rows[0] as R | undefined;
  if (!p) return null;
  const sr = await db.execute(sql`
    select c.id, coalesce(c.name_bn, c.name) as name, c.slug, count(*)::int as n
    from items i join item_categories c on c.id = i.category_id
    where ${LIVE} and i.${k.fk} = ${Number(p.id)} and c.active and c.show_on_web
    group by c.id, c.name_bn, c.name, c.slug
    order by n desc, name
    limit 40`);
  type S = { id: number; name: string; slug: string | null; n: number };
  return {
    id: Number(p.id),
    name: p.name,
    slug: p.slug,
    image: p.image,
    popular: p.is_popular,
    books: Number(p.books),
    bio: p.bio,
    ...(kind === "publishers" ? { website: p.website ?? null } : {}),
    subjects: (sr.rows as S[]).map((x) => ({ id: Number(x.id), name: x.name, slug: x.slug, books: Number(x.n) })),
  };
}

export type SectionRow = {
  id: number;
  source: string;
  category_id: number | null;
  include_sub: boolean;
  sort_by: string;
  item_limit: number;
  in_stock_only: boolean;
  settings: Record<string, unknown> | null;
};

export type SectionData = {
  kind: "items" | "banners" | "trust" | "categories" | "people";
  total: number;
  items?: WebItem[];
  banners?: WebBanner[];
  trust?: TrustItem[];
  categories?: GridCat[];
  people?: WebPerson[];
};

/** একটা সেকশনের ভেতরের জিনিস — উৎস অনুযায়ী বই, ব্যানার, ক্যাটাগরি বা লেখক */
export async function sectionData(s: SectionRow, offset = 0): Promise<SectionData> {
  const lim = Number(s.item_limit) || 12;
  const set = s.settings ?? {};
  if (s.source === "hero") {
    const banners = await webBanners("home", null, lim);
    return { kind: "banners", total: banners.length, banners };
  }
  if (s.source === "trust") {
    const trust = Array.isArray(set.items) && set.items.length ? (set.items as TrustItem[]) : DEFAULT_TRUST;
    return { kind: "trust", total: trust.length, trust };
  }
  if (s.source === "catgrid") {
    const categories = await catGrid(s.category_id, lim, Number(set.children ?? 4) || 4);
    return { kind: "categories", total: categories.length, categories };
  }
  if (s.source === "authors" || s.source === "publishers") {
    const people = await popularPeople(s.source, lim);
    return { kind: "people", total: people.length, people };
  }
  if (!isItemSource(s.source)) return { kind: "items", total: 0, items: [] };
  const r = await webItems({
    source: s.source,
    categoryId: s.category_id,
    includeSub: s.include_sub,
    sortBy: s.sort_by,
    limit: lim,
    offset,
    inStockOnly: s.in_stock_only,
    sectionId: s.id,
  });
  return { kind: "items", total: r.total, items: r.items };
}
