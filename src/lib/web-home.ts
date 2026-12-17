import { sql } from "drizzle-orm";
import { db } from "@/db";
import { NOT_ALL_CLOSED, webItems, type WebItem } from "./web-catalog";
import { DEFAULT_TRUST, isCatColSource, isItemSource, type TrustItem } from "./web-sections-shared";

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

export type PersonProfile = WebPerson & { bio: string | null; website?: string | null; /** লেখক হলে: কোন কোন ভূমিকায় বই আছে */ roles: ("author" | "translator" | "editor")[]; subjects: { id: number; name: string; slug: string | null; books: number }[] };

/** লেখক / প্রকাশনীর পাতা: পরিচিতি, ছবি, আর কোন বিষয়ে কয়টা বই */
export async function personProfile(kind: PersonKind, slugOrId: string): Promise<PersonProfile | null> {
  const k = PK[kind];
  const au = kind === "authors";
  const key = slugOrId.trim().toLowerCase().slice(0, 160);
  if (!key) return null;
  const r = await db.execute(sql`
    select p.id, coalesce(p.name_bn, p.name) as name, coalesce(nullif(p.slug, ''), p.id::text) as slug, p.${k.img} as image, p.is_popular, p.bio
           ${kind === "publishers" ? sql`, p.website` : sql``}
    from ${k.table} p
    where p.active and (lower(p.slug) = ${key} or p.id::text = ${key})
    limit 1`);
  type R = { id: number; name: string; slug: string; image: string | null; is_popular: boolean; bio: string | null; website?: string | null };
  const p = r.rows[0] as R | undefined;
  if (!p) return null;
  const id = Number(p.id);
  // নিচের তালিকার সাথে মেলে: যেকোনো ভূমিকায় (অনুবাদক, সম্পাদক, দ্বিতীয় লেখক) থাকা বই
  const at = (role: "author" | "translator" | "editor" | "publisher", col: string) =>
    sql`(i.${sql.raw(col)} is not distinct from ${id}::int or exists (select 1 from item_people ip where ip.item_id = i.id and ip.role = ${role} and ip.person_id = ${id}))`;
  const isAu = at("author", "author_id"), isTr = at("translator", "translator_id"), isEd = at("editor", "editor_id");
  const mine = au ? sql`(${isAu} or ${isTr} or ${isEd})` : at("publisher", "publication_id");
  const ok = sql`${LIVE} and ${NOT_ALL_CLOSED} and ${mine}`;
  const [cr, sr] = await Promise.all([
    db.execute(sql`select count(*)::int as books ${au ? sql`, coalesce(bool_or(${isAu}), false) as author, coalesce(bool_or(${isTr}), false) as translator, coalesce(bool_or(${isEd}), false) as editor` : sql``} from items i where ${ok}`),
    db.execute(sql`
    select c.id, coalesce(c.name_bn, c.name) as name, c.slug, count(*)::int as n
    from items i join item_categories c on c.id = i.category_id
    where ${ok} and c.active and c.show_on_web
    group by c.id, c.name_bn, c.name, c.slug
    order by n desc, name
    limit 40`),
  ]);
  const cnt = cr.rows[0] as { books: number; author?: boolean; translator?: boolean; editor?: boolean };
  type S = { id: number; name: string; slug: string | null; n: number };
  return {
    id: Number(p.id),
    name: p.name,
    slug: p.slug,
    image: p.image,
    popular: p.is_popular,
    books: Number(cnt.books),
    roles: (["author", "translator", "editor"] as const).filter((r) => cnt[r]),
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

// ───────────────────────── ক্যাম্পেইন / অফার ─────────────────────────
export type Campaign = {
  id: number;
  title: string;
  slug: string;
  kind: string;
  subtitle: string | null;
  description: string | null;
  image: string | null;
  banner: string | null;
  color: string;
  badge: string;
  discount: number;
  startsAt: string | null;
  endsAt: string | null;
  /** এখন চলছে (শুরু হয়েছে, শেষ হয়নি) */
  live: boolean;
};
const CAMP_COLS = sql`id, title, slug, kind, subtitle, description, image_url, banner_url, color, badge, discount_pct::float as discount_pct,
  starts_at, ends_at, (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())) as live`;
type CampRow = {
  id: number;
  title: string;
  slug: string;
  kind: string;
  subtitle: string | null;
  description: string | null;
  image_url: string | null;
  banner_url: string | null;
  color: string;
  badge: string | null;
  discount_pct: number;
  starts_at: string | Date | null;
  ends_at: string | Date | null;
  live: boolean;
};
const iso = (v: string | Date | null) => (v ? new Date(v).toISOString() : null);
export const KIND_LABEL: Record<string, string> = { flash: "ফ্ল্যাশ সেল", freeship: "ফ্রি শিপিং", discount: "অফার" };
const toCamp = (r: CampRow): Campaign => ({
  id: Number(r.id),
  title: r.title,
  slug: r.slug,
  kind: r.kind,
  subtitle: r.subtitle,
  description: r.description,
  image: r.image_url,
  banner: r.banner_url,
  color: r.color || "#dc3545",
  badge: r.badge || KIND_LABEL[r.kind] || "অফার",
  discount: Number(r.discount_pct) || 0,
  startsAt: iso(r.starts_at),
  endsAt: iso(r.ends_at),
  live: Boolean(r.live),
});

/** চলতি ক্যাম্পেইনগুলো ("আজকের অফার" পাতা) — টেবিল না থাকলে খালি */
export async function liveCampaigns(): Promise<Campaign[]> {
  try {
    const r = await db.execute(sql`select ${CAMP_COLS} from web_campaigns
      where active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
      order by sort_order, id`);
    return (r.rows as CampRow[]).map(toCamp);
  } catch {
    return [];
  }
}

export async function campaignBy(where: { id?: number; slug?: string }): Promise<Campaign | null> {
  try {
    const r = await db.execute(sql`select ${CAMP_COLS} from web_campaigns where ${where.id ? sql`id = ${where.id}` : sql`slug = ${where.slug ?? ""}`} limit 1`);
    const x = r.rows[0] as CampRow | undefined;
    return x ? toCamp(x) : null;
  } catch {
    return null;
  }
}

/** ERP-র সেকশন ফর্মের ড্রপডাউন */
export async function campaignOptions(): Promise<{ id: number; name: string }[]> {
  try {
    const r = await db.execute(sql`select id, title, active, ends_at < now() as over from web_campaigns order by sort_order, id`);
    return (r.rows as { id: number; title: string; active: boolean; over: boolean | null }[]).map((x) => ({
      id: Number(x.id),
      name: `${x.title}${!x.active ? " (বন্ধ)" : x.over ? " (শেষ)" : ""}`,
    }));
  } catch {
    return [];
  }
}

export type CatCol = { id: number; name: string; slug: string | null; items: WebItem[] };

/** ক্যাটাগরি ধরে কলাম/বাক্স: প্রতিটা সাব-ক্যাটাগরিতে প্রথম কয়েকটা বই (খালিগুলো বাদ) */
export async function catCols(rootId: number | null, limit: number, perCat: number, sortBy: string, inStockOnly: boolean): Promise<CatCol[]> {
  const pr = await db.execute(sql`
    select id, coalesce(name_bn, name) as name, slug from item_categories
    where active and show_on_web and ${rootId ? sql`parent_id = ${rootId}` : sql`is_featured`}
    order by sort_order, coalesce(name_bn, name)
    limit ${Math.max(1, Math.min(20, limit)) + 6}`);
  const cats = pr.rows as { id: number; name: string; slug: string | null }[];
  const out = await Promise.all(
    cats.map(async (c) => {
      const r = await webItems({ source: "category", categoryId: Number(c.id), includeSub: true, sortBy: sortBy || "bestseller", limit: perCat, inStockOnly });
      return { id: Number(c.id), name: c.name, slug: c.slug, items: r.items };
    }),
  );
  return out.filter((x) => x.items.length).slice(0, Math.max(1, Math.min(20, limit)));
}

export type SectionData = {
  kind: "items" | "banners" | "trust" | "categories" | "people" | "catcols";
  total: number;
  items?: WebItem[];
  banners?: WebBanner[];
  trust?: TrustItem[];
  categories?: GridCat[];
  people?: WebPerson[];
  /** উৎস = ক্যাম্পেইন হলে তার রং, লেবেল, সময় */
  camp?: Campaign | null;
  cols?: CatCol[];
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
  if (isCatColSource(s.source)) {
    const cols = await catCols(s.category_id, lim, Number(set.perCat ?? 4) || 4, s.sort_by === "manual" ? "bestseller" : s.sort_by, s.in_stock_only);
    return { kind: "catcols", total: cols.length, cols };
  }
  if (!isItemSource(s.source)) return { kind: "items", total: 0, items: [] };
  let camp: Campaign | null = null;
  if (s.source === "campaign") {
    camp = await campaignBy({ id: Number(set.campaignId) || -1 });
    // শেষ হয়ে গেলে / বন্ধ থাকলে সেকশনও দেখায় না
    if (!camp || !camp.live) return { kind: "items", total: 0, items: [], camp };
  }
  const r = await webItems({
    source: s.source,
    categoryId: s.category_id,
    includeSub: s.include_sub,
    sortBy: s.sort_by,
    limit: lim,
    offset,
    inStockOnly: s.in_stock_only,
    sectionId: s.id,
    campaignId: camp?.id ?? null,
  });
  return { kind: "items", total: r.total, items: r.items, camp };
}
