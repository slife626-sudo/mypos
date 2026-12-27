import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ALL_BUILTIN, loadAllFields, type BuiltinKey, type FieldDef } from "./category-fields";
import { DISC, NOT_ALL_CLOSED, ONLINE_PRICE, WEB_STOCK, isItemSource, pkgStockSql } from "./web-catalog";
import { lookInside, youtubeId, type LookInside } from "./look-inside";
import { sectionData, type SectionData, type SectionRow } from "./web-home";

/** পাবলিক ওয়েবসাইটের (দোকানের) ডাটা — সব জায়গায় শুধু "অনলাইনে দেখাবে" টিক দেওয়া সক্রিয় জিনিস */

/** দোকানের লিংকের শুরু: নিজের ডোমেইনে "" , ERP-র ভেতরে দেখলে "/shop" (middleware বলে দেয়) */
export async function shopBase(): Promise<string> {
  const h = await headers();
  const b = h.get("x-shop-base");
  return b === null ? "/shop" : b;
}

/**
 * ওয়েবসাইট থেকে ERP-তে যাওয়ার ঠিকানা।
 * ERP-র ভেতরের প্রিভিউতে (/shop) — একই সাইট, তাই "/"; দোকানের ডোমেইনে — Vercel-এর ERP_URL (যেমন https://sales.atturath.vercel.app)।
 * কোনোটাই না থাকলে ফাঁকা — তখন লিংক দেখানো হয় না।
 */
export async function erpUrl(): Promise<string> {
  const base = await shopBase();
  if (base) return "/";
  const u = (process.env.ERP_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(u) ? u : "";
}

// ───────────────────────── সাইট সেটিং ─────────────────────────
export type SiteSettings = {
  name: string;
  shortName: string;
  tagline: string;
  hotline: string;
  whatsapp: string;
  email: string;
  address: string;
  logoUrl: string;
  facebook: string;
  youtube: string;
  footerAbout: string;
  primaryColor: string;
  accentColor: string;
  freeShipNote: string;
  /** ফুটারের লিংক: [{label, url}] */
  footerLinks: { label: string; url: string }[];
  /** অর্ডার: ডেলিভারি এলাকা ও চার্জ */
  shipZones: { name: string; charge: number }[];
  /** এত টাকার বেশি অর্ডারে ডেলিভারি ফ্রি (0 = বন্ধ) */
  freeShipOver: number;
  /** বিকাশ/নগদ নম্বর — খালি থাকলে শুধু ক্যাশ অন ডেলিভারি */
  bkash: string;
  /** অর্ডার হওয়ার পর কাস্টমারকে দেখানো লেখা */
  orderNote: string;
  /** বইয়ের পাতার নিচে ৩টা কার্ড: আইকন, ছোট লেখা, বড় লেখা */
  productTrust: { icon: string; top: string; title: string }[];
  /** Facebook Pixel ID — ল্যান্ডিং পেইজে চলে (খালি = বন্ধ) */
  fbPixel: string;
};
export const DEFAULT_SITE: SiteSettings = {
  name: "ওয়াহীদিয়া ইসলামিয়া লাইব্রেরী",
  shortName: "ওয়াহীদিয়া",
  tagline: "নির্ভরযোগ্য ইসলামী বইয়ের একমাত্র ঠিকানা",
  hotline: "",
  whatsapp: "",
  email: "",
  address: "",
  logoUrl: "",
  facebook: "",
  youtube: "",
  footerAbout: "",
  primaryColor: "#134621",
  accentColor: "#F26A30",
  freeShipNote: "",
  footerLinks: [
    { label: "গোপনীয়তা নীতি", url: "/page/privacy-policy" },
    { label: "সেবার শর্তাবলী", url: "/page/terms" },
    { label: "যোগাযোগ", url: "/page/contact" },
  ],
  shipZones: [
    { name: "রাজশাহী সিটির ভেতরে", charge: 60 },
    { name: "রাজশাহীর বাইরে (সারাদেশ)", charge: 120 },
  ],
  freeShipOver: 0,
  bkash: "",
  orderNote: "আমাদের প্রতিনিধি শীঘ্রই ফোন করে অর্ডার নিশ্চিত করবেন।",
  productTrust: [
    { icon: "truck", top: "সারা বাংলাদেশে", title: "হোম ডেলিভারি" },
    { icon: "arrow-counterclockwise", top: "শুধুমাত্র ত্রুটিযুক্ত", title: "বই ফেরত যোগ্য" },
    { icon: "bookmark", top: "প্রতি অর্ডারে", title: "বুকমার্ক ফ্রি" },
  ],
  fbPixel: "",
};

export const getSite = unstable_cache(
  async (): Promise<SiteSettings> => {
    try {
      const r = await db.execute(sql`select value from site_settings where key = 'site' limit 1`);
      const v = (r.rows[0] as { value: Partial<SiteSettings> } | undefined)?.value ?? {};
      return {
        ...DEFAULT_SITE,
        ...v,
        footerLinks: Array.isArray(v.footerLinks) ? v.footerLinks : DEFAULT_SITE.footerLinks,
        shipZones: Array.isArray(v.shipZones) && v.shipZones.length ? v.shipZones : DEFAULT_SITE.shipZones,
        freeShipOver: Number(v.freeShipOver) || 0,
        productTrust: Array.isArray(v.productTrust) ? v.productTrust : DEFAULT_SITE.productTrust,
      };
    } catch {
      return DEFAULT_SITE; // টেবিল এখনো না থাকলে
    }
  },
  ["shop-site"],
  { revalidate: 300, tags: ["shop-site"] },
);

// ───────────────────────── ক্যাটাগরি ─────────────────────────
export type ShopCat = {
  id: number;
  parentId: number | null;
  name: string;
  slug: string;
  image: string | null;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  featured: boolean;
  inMenu: boolean;
  builtin: BuiltinKey[] | null;
};

/** দেখানোর মতো সব ক্যাটাগরি (উপরের ধাপ লুকানো থাকলে নিচেরটাও লুকানো) + বাড়তি ফিল্ড — ৫ মিনিট ক্যাশ */
export const shopCatalog = unstable_cache(
  async (): Promise<{ cats: ShopCat[]; fields: FieldDef[] }> => {
    const [r, fields] = await Promise.all([
      db.execute(sql`
        select id, parent_id, coalesce(nullif(name_bn, ''), name) as name, coalesce(nullif(slug, ''), id::text) as slug, image_url, description,
               seo_title, seo_description, is_featured, show_in_menu, builtin_fields, active, show_on_web
        from item_categories order by sort_order, coalesce(nullif(name_bn, ''), name)`),
      loadAllFields(),
    ]);
    type R = {
      id: number;
      parent_id: number | null;
      name: string;
      slug: string;
      image_url: string | null;
      description: string | null;
      seo_title: string | null;
      seo_description: string | null;
      is_featured: boolean;
      show_in_menu: boolean;
      builtin_fields: string[] | null;
      active: boolean;
      show_on_web: boolean;
    };
    const rows = r.rows as R[];
    const byId = new Map(rows.map((x) => [Number(x.id), x]));
    const ok = new Map<number, boolean>();
    const vis = (id: number, depth = 0): boolean => {
      if (ok.has(id)) return ok.get(id)!;
      const x = byId.get(id);
      const v = Boolean(x && x.active && x.show_on_web && depth < 30 && (x.parent_id === null || vis(Number(x.parent_id), depth + 1)));
      ok.set(id, v);
      return v;
    };
    const cats = rows
      .filter((x) => vis(Number(x.id)))
      .map((x) => ({
        id: Number(x.id),
        parentId: x.parent_id === null ? null : Number(x.parent_id),
        name: x.name,
        slug: x.slug,
        image: x.image_url,
        description: x.description,
        seoTitle: x.seo_title,
        seoDescription: x.seo_description,
        featured: x.is_featured,
        inMenu: x.show_in_menu,
        builtin: Array.isArray(x.builtin_fields) ? (x.builtin_fields.filter((k) => (ALL_BUILTIN as string[]).includes(k)) as BuiltinKey[]) : null,
      }));
    return { cats, fields: fields.filter((f) => f.active) };
  },
  ["shop-catalog"],
  { revalidate: 300, tags: ["shop-catalog"] },
);

export type CatIndex = {
  cats: ShopCat[];
  byId: Map<number, ShopCat>;
  bySlug: Map<string, ShopCat>;
  kids: (id: number | null) => ShopCat[];
  chain: (id: number) => ShopCat[];
  /** একটা ক্যাটাগরির কার্যকর সেটআপ: কোন বিল্ট-ইন ঘর, কোন বাড়তি ঘর (উপর থেকে উত্তরাধিকার) */
  config: (id: number | null) => { builtin: BuiltinKey[]; fields: FieldDef[] };
};

export async function catIndex(): Promise<CatIndex> {
  const { cats, fields } = await shopCatalog();
  const byId = new Map(cats.map((c) => [c.id, c]));
  const bySlug = new Map(cats.map((c) => [c.slug.toLowerCase(), c]));
  const chain = (id: number) => {
    const out: ShopCat[] = [];
    for (let x = byId.get(id); x && out.length < 30; x = x.parentId === null ? undefined : byId.get(x.parentId)) out.unshift(x);
    return out;
  };
  return {
    cats,
    byId,
    bySlug,
    kids: (id) => cats.filter((c) => c.parentId === id),
    chain,
    config: (id) => {
      let builtin: BuiltinKey[] = ALL_BUILTIN;
      const f = new Map<string, FieldDef>();
      for (const c of id ? chain(id) : []) {
        if (c.builtin) builtin = c.builtin;
        for (const d of fields.filter((x) => x.categoryId === c.id)) f.set(d.key, d);
      }
      return { builtin, fields: [...f.values()].filter((d) => d.showOnWeb) };
    },
  };
}

// ───────────────────────── বইয়ের পাতা ─────────────────────────
export type ProductVariant = { id: number; label: string; mrp: number; price: number; discount: number; status: string; inStock: boolean; launch: string | null };
/** bio = পরিচিতি, না থাকলে null */
export type ProductPerson = { name: string; slug: string; bio: string | null; image: string | null };
export type Product = {
  id: number;
  sku: string;
  name: string;
  image: string | null;
  mrp: number;
  price: number;
  discount: number;
  inStock: boolean;
  preorder: boolean;
  /** প্রকাশিতব্য — অর্ডার নেওয়া হয় না */
  upcoming: boolean;
  description: string | null;
  samplePdf: string | null;
  /** একটু পড়ে দেখুন — PDF বা Drive (ওয়েবসাইটের ভেতরেই খোলে) */
  look: LookInside;
  /** গ্যালারির ছবি (সর্বোচ্চ ৫টি) */
  gallery: string[];
  /** YouTube ভিডিওর id */
  video: string | null;
  categoryId: number | null;
  /** অতিরিক্ত ক্যাটাগরি (Additional categories) */
  extraCategoryIds: number[];
  author: { name: string; slug: string; bio: string | null; image: string | null } | null;
  translator: { name: string; slug: string } | null;
  editor: { name: string; slug: string } | null;
  publisher: { id: number; name: string; slug: string; bio: string | null; image: string | null } | null;
  /** সবাই (প্রথমজনসহ) — একাধিক লেখক/অনুবাদক/সম্পাদক/প্রকাশনী, কমা দিয়ে দেখাতে */
  people: Record<"author" | "translator" | "editor" | "publisher", ProductPerson[]>;
  specs: { language: string | null; binding: string | null; pageCount: number | null; country: string | null; pubYear: number | null; weightGm: number | null; isbn: string | null };
  attributes: Record<string, unknown>;
  variants: ProductVariant[];
  /** চলতি ক্যাম্পেইন (সবচেয়ে বড় ছাড়ের) — বইয়ের পাতায় অফারের লেবেল আর কাউন্টডাউন */
  camp: { title: string; slug: string; badge: string; color: string; kind: string; endsAt: string | null } | null;
  /** প্যাকেজ/সেট — ভেতরের বইগুলো packageParts() দিয়ে */
  isPackage: boolean;
  /** "বেস্ট সেলার ব্যাজ" সুইচ */
  bestseller: boolean;
};

type PartPerson = { id: number; role: "author" | "translator" | "editor" | "publisher"; name: string; slug: string; bio: string | null; image: string | null };
/** প্যাকেজের ভেতরের সব বইয়ের লেখক, অনুবাদক, সম্পাদক, প্রকাশনী: এক ভূমিকায় এক নাম একবার, যার বই বেশি সে আগে */
async function packagePeople(id: number): Promise<PartPerson[]> {
  const r = await db.execute(sql`
    with b as (select i.id, i.author_id, i.translator_id, i.editor_id, i.publication_id from package_components pc join items i on i.id = pc.component_id where pc.package_id = ${id}),
    m as (select id, 'author' as role, author_id as pid, 0 as o from b union all select id, 'translator', translator_id, 0 from b union all select id, 'editor', editor_id, 0 from b
          union all select id, 'publisher', publication_id, 0 from b union all select b.id, ip.role, ip.person_id, 1 + ip.sort_order from b join item_people ip on ip.item_id = b.id),
    g as (select role, pid, count(distinct id) as n, min(o) as o from m where pid is not null group by role, pid)
    select * from (
      select g.role, x.id, coalesce(nullif(x.name_bn, ''), x.name) as name, coalesce(nullif(x.slug, ''), x.id::text) as slug, x.bio, x.photo_url as image, g.n, g.o from g join authors x on x.id = g.pid where g.role <> 'publisher'
      union all
      select g.role, x.id, coalesce(nullif(x.name_bn, ''), x.name), coalesce(nullif(x.slug, ''), x.id::text), x.bio, x.logo_url, g.n, g.o from g join publications x on x.id = g.pid where g.role = 'publisher') z
    order by n desc, o, name`);
  return r.rows as PartPerson[];
}

/** সংস্করণের ওয়েবসাইটের দাম: নিজের ছাড় থাকলে সেটা, না থাকলে বইয়ের; ক্যাম্পেইনের ছাড় বেশি হলে সেটা */
const variantPrice = (mrp: number, own: number | null, itemDisc: number, campDisc: number) => {
  const d = own === null ? itemDisc : Math.max(Number(own), campDisc);
  return { d, price: Math.round(mrp - (mrp * d) / 100) };
};

/** শুধু ওয়েবসাইটের দাম, অনেক বইয়ের একবারে (getProduct-এর মতোই, ছবি/লেখক/স্টক ছাড়া)। ওয়েবসাইটে নেই এমন বই ফলে থাকে না */
export async function webPrices(ids: number[]): Promise<Map<number, { price: number; variants: Map<number, number> }>> {
  const list = [...new Set(ids)].filter((x) => Number.isInteger(x) && x > 0);
  if (!list.length) return new Map();
  const inIds = sql`(${sql.join(list.map((x) => sql`${x}`), sql`, `)})`;
  const [r, v] = await Promise.all([
    db.execute(sql`select i.id, i.sale_price::float as mrp, ${DISC}::float as disc, ${ONLINE_PRICE}::float as price, web_camp_disc(i.id)::float as camp
      from items i where i.id in ${inIds} and i.active and i.is_ecommerce and ${NOT_ALL_CLOSED}`),
    db.execute(sql`select v.id, v.item_id, v.price::float as mrp, case when (v.tiers ->> 'ecomm') ~ '^[0-9]+(\\.[0-9]+)?$' then least(90, (v.tiers ->> 'ecomm')::numeric) end::float as disc
      from item_variants v where v.item_id in ${inIds} and v.status <> 'CLOSED'`),
  ]);
  const vs = v.rows as { id: number; item_id: number; mrp: number | null; disc: number | null }[];
  return new Map((r.rows as { id: number; mrp: number; disc: number; price: number; camp: number }[]).map((x) => [Number(x.id), {
    price: Number(x.price),
    variants: new Map(vs.filter((y) => Number(y.item_id) === Number(x.id)).map((y) => [Number(y.id), variantPrice(Number(y.mrp) || Number(x.mrp), y.disc, Number(x.disc) || 0, Number(x.camp) || 0).price])),
  }]));
}

export async function getProduct(id: number): Promise<Product | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const r = await db.execute(sql`
    select i.id, i.sku, coalesce(nullif(i.name_bn, ''), i.name) as name, i.image_url, i.sale_price::float as mrp, ${DISC}::float as discount, ${ONLINE_PRICE}::float as price,
           i.description, i.sample_pdf_url, i.sample_drive_url, i.gallery, i.video_url, i.category_id, (select coalesce(array_agg(ec.category_id), '{}') from item_extra_categories ec where ec.item_id = i.id) as extra_cats, i.publication_id, i.language, i.binding, i.page_count, i.country, i.pub_year, i.weight_gm, i.isbn, i.attributes,
           ${WEB_STOCK} > 0 as in_stock, i.is_package, i.is_bestseller,
           exists (select 1 from item_variants v where v.item_id = i.id and v.status = 'PRE-ORDER') as preorder,
           exists (select 1 from item_variants v where v.item_id = i.id and v.status = 'UPCOMING') as upcoming,
           coalesce(a.name_bn, a.name) as a_name, coalesce(nullif(a.slug, ''), a.id::text) as a_slug, a.bio as a_bio, a.photo_url as a_img,
           coalesce(t.name_bn, t.name) as t_name, coalesce(nullif(t.slug, ''), t.id::text) as t_slug, t.bio as t_bio, t.photo_url as t_img,
           coalesce(e.name_bn, e.name) as e_name, coalesce(nullif(e.slug, ''), e.id::text) as e_slug, e.bio as e_bio, e.photo_url as e_img,
           coalesce(p.name_bn, p.name) as p_name, coalesce(nullif(p.slug, ''), p.id::text) as p_slug, p.bio as p_bio, p.logo_url as p_img,
           (select coalesce(jsonb_agg(jsonb_build_object('role', ip.role, 'name', coalesce(nullif(x.name_bn, ''), x.name), 'slug', coalesce(nullif(x.slug, ''), x.id::text), 'bio', x.bio, 'image', x.photo_url) order by ip.sort_order), '[]'::jsonb)
              from item_people ip join authors x on x.id = ip.person_id where ip.item_id = i.id and ip.role <> 'publisher') as more_people,
           (select coalesce(jsonb_agg(jsonb_build_object('role', 'publisher', 'name', coalesce(nullif(x.name_bn, ''), x.name), 'slug', coalesce(nullif(x.slug, ''), x.id::text), 'bio', x.bio, 'image', x.logo_url) order by ip.sort_order), '[]'::jsonb)
              from item_people ip join publications x on x.id = ip.person_id where ip.item_id = i.id and ip.role = 'publisher') as more_pubs,
           web_camp_disc(i.id)::float as camp_disc,
           (select jsonb_build_object('title', wc.title, 'slug', wc.slug, 'badge', coalesce(nullif(wc.badge, ''), case wc.kind when 'flash' then 'ফ্ল্যাশ সেল' when 'freeship' then 'ফ্রি শিপিং' else 'অফার' end),
                                      'color', wc.color, 'kind', wc.kind, 'endsAt', wc.ends_at)
              from web_item_camps(i.id) x join web_campaigns wc on wc.id = x.id order by x.disc desc, x.id limit 1) as camp
    from items i
    left join authors a on a.id = i.author_id
    left join authors t on t.id = i.translator_id
    left join authors e on e.id = i.editor_id
    left join publications p on p.id = i.publication_id
    where i.id = ${id} and i.active and i.is_ecommerce and ${NOT_ALL_CLOSED}`);
  type R = Record<string, unknown>;
  const x = r.rows[0] as R | undefined;
  if (!x) return null;
  const vr = await db.execute(sql`
    select v.id, coalesce(nullif(v.description, ''), v.barcode) as label, v.price::float as mrp, v.status, v.launch_date::text as launch,
           case when (v.tiers ->> 'ecomm') ~ '^[0-9]+(\\.[0-9]+)?$' then least(90, (v.tiers ->> 'ecomm')::numeric) end::float as disc,
           (case when ${Boolean(x.is_package)}::boolean then ${pkgStockSql(sql`v.item_id`)}
                 else coalesce((select sum(m.qty) from stock_movements m where m.warehouse_id not in (select fw.id from warehouses fw where fw.code like 'FAIR-%') and m.item_id = v.item_id and m.barcode = v.barcode), 0) end) > 0 as in_stock
    from item_variants v where v.item_id = ${id} and v.status <> 'CLOSED' order by v.id`);
  const inside = x.is_package ? await packagePeople(id) : [];
  type V = { id: number; label: string; mrp: number; status: string; disc: number | null; in_stock: boolean; launch: string | null };
  const itemDisc = Number(x.discount) || 0;
  const campDisc = Number(x.camp_disc) || 0;
  const variants = (vr.rows as V[]).map((v) => {
    const mrp = Number(v.mrp) || Number(x.mrp);
    const { d, price } = variantPrice(mrp, v.disc, itemDisc, campDisc);
    return { id: Number(v.id), label: v.label, mrp, discount: Math.round(d), price, status: v.status,
      // অর্ডার করা যাবে: প্রি-অর্ডার, অথবা স্টক আছে আর STOCK-OUT নয়
      inStock: v.status === "PRE-ORDER" || (v.status !== "STOCK-OUT" && Boolean(v.in_stock)),
      launch: v.launch };
  });
  const s = (k: string) => (x[k] === null || x[k] === undefined || x[k] === "" ? null : String(x[k]));
  const n = (k: string) => (x[k] === null || x[k] === undefined ? null : Number(x[k]) || null);
  // প্যাকেজে নিজের লেখক/প্রকাশনী না বসালে আর ভেতরের সব বইয়ে একজনই হলে পরিচিতিও তার
  const sole = (role: PartPerson["role"]) => {
    const l = inside.filter((m) => m.role === role);
    return l.length === 1 ? l[0] : null;
  };
  const soleAu = sole("author"), solePu = sole("publisher");
  return {
    id: Number(x.id),
    sku: String(x.sku),
    isPackage: Boolean(x.is_package),
    bestseller: Boolean(x.is_bestseller),
    name: String(x.name),
    image: s("image_url"),
    mrp: Number(x.mrp),
    price: Number(x.price),
    discount: Math.round(itemDisc),
    inStock: variants.length ? variants.some((v) => v.inStock && v.status !== "PRE-ORDER") : Boolean(x.in_stock),
    preorder: Boolean(x.preorder),
    upcoming: Boolean(x.upcoming),
    description: s("description"),
    samplePdf: s("sample_pdf_url"),
    look: lookInside(s("sample_pdf_url"), s("sample_drive_url")),
    gallery: (Array.isArray(x.gallery) ? (x.gallery as unknown[]) : []).filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).slice(0, 5),
    video: youtubeId(s("video_url")),
    categoryId: n("category_id"),
    extraCategoryIds: (Array.isArray(x.extra_cats) ? (x.extra_cats as unknown[]) : []).map(Number).filter((v) => v > 0),
    author: x.a_name ? { name: String(x.a_name), slug: String(x.a_slug), bio: s("a_bio"), image: s("a_img") } : soleAu && { name: soleAu.name, slug: soleAu.slug, bio: soleAu.bio, image: soleAu.image },
    translator: x.t_name ? { name: String(x.t_name), slug: String(x.t_slug) } : null,
    editor: x.e_name ? { name: String(x.e_name), slug: String(x.e_slug) } : null,
    publisher: x.p_name ? { id: Number(x.publication_id), name: String(x.p_name), slug: String(x.p_slug), bio: s("p_bio"), image: s("p_img") } : solePu && { id: Number(solePu.id), name: solePu.name, slug: solePu.slug, bio: solePu.bio, image: solePu.image },
    people: (() => {
      type P = ProductPerson & { role: string };
      const more = [...((x.more_people as P[]) ?? []), ...((x.more_pubs as P[]) ?? [])];
      const pp = (m: ProductPerson): ProductPerson => ({ name: m.name, slug: m.slug, bio: m.bio || null, image: m.image || null });
      const first = (k: "a" | "t" | "e" | "p") => (x[`${k}_name`] ? [{ name: String(x[`${k}_name`]), slug: String(x[`${k}_slug`]), bio: s(`${k}_bio`), image: s(`${k}_img`) }] : []);
      const of = (role: string) => more.filter((m) => m.role === role).map(pp);
      // প্যাকেজ হলে ভেতরের বইগুলোর নামও, এক নাম একবার (নিজেরটা আগে)
      const uniq = (role: PartPerson["role"], own: ProductPerson[]) => {
        const seen = new Set<string>();
        return [...own, ...inside.filter((m) => m.role === role).map(pp)].filter((m) => {
          const k = m.name.trim().replace(/\s+/g, " ");
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      };
      return {
        author: uniq("author", [...first("a"), ...of("author")]),
        translator: uniq("translator", [...first("t"), ...of("translator")]),
        editor: uniq("editor", [...first("e"), ...of("editor")]),
        publisher: uniq("publisher", [...first("p"), ...of("publisher")]),
      };
    })(),
    specs: { language: s("language"), binding: s("binding"), pageCount: n("page_count"), country: s("country"), pubYear: n("pub_year"), weightGm: n("weight_gm"), isbn: s("isbn") },
    attributes: (x.attributes as Record<string, unknown>) ?? {},
    variants,
    camp: (x.camp as Product["camp"]) ?? null,
  };
}

/** দাম লেখা: ৳ ১২০ নয়, ৳ 120 — আপনার এখনকার সাইটের মতো ইংরেজি অঙ্ক */
export const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;

// ───────────────────────── হোম / ক্যাটাগরি পাতার সেকশন ─────────────────────────
export type ShopSection = { id: number; title: string; slug: string; source: string; moreUrl: string | null; logo: string | null; data: SectionData };

/** চালু সেকশনগুলো ডাটাসহ (হোমপেইজ বা একটা ক্যাটাগরি পাতার) — ৫ মিনিট ক্যাশ */
export const shopSections = unstable_cache(
  async (placement: string, categoryId: number | null): Promise<ShopSection[]> => {
    const r = await db.execute(sql`
      select s.*, c.slug as category_slug from web_sections s left join item_categories c on c.id = s.category_id
      where s.active and s.placement = ${placement}
        and (s.starts_on is null or s.starts_on <= (now() at time zone 'Asia/Dhaka')::date)
        and (s.ends_on is null or s.ends_on >= (now() at time zone 'Asia/Dhaka')::date)
        ${placement === "category" ? sql`and s.category_id = ${categoryId ?? 0}` : sql``}
      order by s.sort_order, s.id`);
    type S = SectionRow & { title_bn: string; slug: string; link_url: string | null; banner_url: string | null; category_slug: string | null };
    const MORE: Record<string, string> = { authors: "/authors", publishers: "/publishers", new: "/search?sort=newest", bestseller: "/search?sort=popularity" };
    return Promise.all(
      (r.rows as S[]).map(async (s) => ({
        id: Number(s.id),
        title: s.title_bn,
        slug: s.slug,
        source: s.source,
        logo: s.banner_url || null,
        moreUrl:
          s.link_url ||
          (s.source === "category" && s.category_slug ? `/category/${s.category_slug}` : MORE[s.source] ?? (isItemSource(s.source) ? `/section/${s.slug}` : null)),
        data: await sectionData(s),
      })),
    );
  },
  ["shop-sections"],
  { revalidate: 300, tags: ["shop-home"] },
);

// ───────────────────────── আলাদা পাতা (গোপনীয়তা নীতি, শর্তাবলী…) ─────────────────────────
export type SitePage = { slug: string; title: string; body: string };
export const getPages = unstable_cache(
  async (): Promise<SitePage[]> => {
    try {
      const r = await db.execute(sql`select value from site_settings where key = 'pages' limit 1`);
      const v = (r.rows[0] as { value: SitePage[] } | undefined)?.value;
      return Array.isArray(v) ? v.filter((p) => p && p.slug && p.title) : [];
    } catch {
      return [];
    }
  },
  ["shop-pages"],
  { revalidate: 300, tags: ["shop-site"] },
);

/**
 * প্রতিটা ক্যাটাগরিতে অনলাইনে দেখানো বই কয়টা — সাব-ক্যাটাগরিসহ, মূল ও অতিরিক্ত দুই ক্যাটাগরি ধরে, একই বই একবার।
 * [0] = মোট কয়টা বই। ৫ মিনিট ক্যাশ
 */
export const shopCatCounts = unstable_cache(
  async (): Promise<Record<number, number>> => {
    const r = await db.execute(sql`
      with recursive s(root, id) as (select id, id from item_categories union select s.root, k.id from item_categories k join s on k.parent_id = s.id),
      it as (select i.id, i.category_id from items i where i.active and i.is_ecommerce and ${NOT_ALL_CLOSED}),
      ic as (select id as item_id, category_id as cid from it where category_id is not null
             union select it.id, e.category_id from it join item_extra_categories e on e.item_id = it.id)
      select s.root as id, count(distinct ic.item_id)::int as n from ic join s on s.id = ic.cid group by s.root
      union all select 0, count(distinct item_id)::int from ic`);
    const out: Record<number, number> = {};
    for (const x of r.rows as { id: number; n: number }[]) out[Number(x.id)] = Number(x.n);
    return out;
  },
  ["shop-cat-counts-v2"],
  { revalidate: 300, tags: ["shop-catalog"] },
);


/** প্যাকেজের একেকটা বই — বইয়ের পাতার "এই প্যাকেজের বইসমূহ" সারণির জন্য */
export type PackPart = {
  id: number;
  name: string;
  image: string | null;
  qty: number;
  people: string[];
  publisher: string | null;
  pages: number | null;
  binding: string | null;
  mrp: number;
  price: number;
  discount: number;
  /** ওয়েবসাইটে আলাদা পাতা আছে — তাহলে নামে লিংক */
  onWeb: boolean;
  /** মূল + অতিরিক্ত ক্যাটাগরি — প্যাকেজের "বিষয়" এখান থেকে */
  categoryIds: number[];
};

export async function packageParts(id: number): Promise<PackPart[]> {
  if (!Number.isInteger(id) || id <= 0) return [];
  const r = await db.execute(sql`
    select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.image_url, pc.qty::float as qty, i.page_count, i.binding, i.category_id,
           (select coalesce(array_agg(ec.category_id), '{}') from item_extra_categories ec where ec.item_id = i.id) as extra_cats,
           i.sale_price::float as mrp, ${DISC}::float as discount, ${ONLINE_PRICE}::float as price,
           (i.active and i.is_ecommerce and ${NOT_ALL_CLOSED}) as on_web,
           coalesce(nullif(a.name_bn, ''), a.name) as a_name, coalesce(nullif(t.name_bn, ''), t.name) as t_name, coalesce(nullif(e.name_bn, ''), e.name) as e_name,
           coalesce(nullif(p.name_bn, ''), p.name) as p_name
    from package_components pc
    join items i on i.id = pc.component_id
    left join authors a on a.id = i.author_id
    left join authors t on t.id = i.translator_id
    left join authors e on e.id = i.editor_id
    left join publications p on p.id = i.publication_id
    where pc.package_id = ${id}
    order by coalesce(nullif(i.name_bn, ''), i.name)`);
  type R = Record<string, unknown>;
  const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  // "১ম খণ্ড", "২য় খণ্ড" … নাম অনুযায়ী ঠিক ক্রমে (বাংলা/ইংরেজি অঙ্ক দুটোই)
  const num = (n: string) => {
    const m = n.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).match(/(\d+)\s*[^\s\d()\-–]{0,4}\s*(?:খণ্ড|খন্ড|পর্ব|vol)/i);
    return m ? Number(m[1]) : 9999;
  };
  return (r.rows as R[])
    .map((x) => ({
      id: Number(x.id),
      name: String(x.name),
      image: str(x.image_url),
      qty: Number(x.qty) || 1,
      people: [str(x.a_name), x.t_name ? `অনুবাদ: ${x.t_name}` : null, x.e_name ? `সম্পাদনা: ${x.e_name}` : null].filter((v): v is string => Boolean(v)),
      publisher: str(x.p_name),
      pages: x.page_count === null || x.page_count === undefined ? null : Number(x.page_count) || null,
      binding: str(x.binding),
      mrp: Number(x.mrp) || 0,
      price: Number(x.price) || 0,
      discount: Math.round(Number(x.discount) || 0),
      onWeb: Boolean(x.on_web),
      categoryIds: [x.category_id, ...(Array.isArray(x.extra_cats) ? (x.extra_cats as unknown[]) : [])].map(Number).filter((v) => v > 0),
    }))
    .sort((a, b) => num(a.name) - num(b.name) || a.name.localeCompare(b.name, "bn"));
}
