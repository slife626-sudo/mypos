import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

export * from "./web-sections-shared";

export type WebItem = {
  id: number;
  sku: string;
  name: string;
  nameBn: string | null;
  /** অনলাইনে বিক্রির দাম (ছাড় বাদে) */
  price: number;
  /** আসল দাম (কাটা দাগে দেখায়) */
  mrp: number;
  /** ছাড় % — আইটেমের "ecomm" দামের স্তর থেকে */
  discount: number;
  image: string | null;
  author: string | null;
  authorSlug: string | null;
  publisher: string | null;
  publisherSlug: string | null;
  category: string | null;
  categorySlug: string | null;
  inStock: boolean;
  preorder: boolean;
  /** প্রকাশিতব্য */
  upcoming: boolean;
  /** সংস্করণ / ভ্যারিয়েন্ট কয়টা (২+ হলে কার্টে দেওয়ার সময় বাছতে হয়) */
  variantCount: number;
  attributes: Record<string, unknown>;
  /** স্টকের পরিমাণ (ফ্ল্যাশ সেলে "আর মাত্র Nটি বাকি") */
  stock: number;
  /** চলতি ক্যাম্পেইনের লেবেল (কার্ডের কোণে) */
  badge: { text: string; color: string; kind: string } | null;
  /** আইটেমের "বেস্ট সেলার ব্যাজ" সুইচ */
  bestseller: boolean;
};

/** একটা ক্যাটাগরি আর তার সব সাব-ক্যাটাগরির id (SQL সাবকোয়েরি) */
export const subtreeSql = (rootId: number) =>
  sql`(with recursive t(id) as (select ${rootId}::int union all select c.id from item_categories c join t on c.parent_id = t.id) select id from t)`;

/** প্যাকেজের নিজের স্টক থাকে না (বিক্রিতে উপাদানগুলোর স্টক কমে) — তাই উপাদানগুলো দিয়ে কয়টা পুরো সেট হয় */
export const pkgStockSql = (itemId: SQL) =>
  sql`coalesce((select min(floor(coalesce((select sum(m.qty) from stock_movements m where m.warehouse_id not in (select fw.id from warehouses fw where fw.code like 'FAIR-%') and m.item_id = pc.component_id), 0) / nullif(pc.qty, 0)))
                from package_components pc where pc.package_id = ${itemId}), 0)`;
/** ওয়েবসাইটের স্টক (প্যাকেজ হলে উপাদান থেকে) */
export const WEB_STOCK = sql`(case when i.is_package then ${pkgStockSql(sql`i.id`)} else coalesce((select sum(m.qty) from stock_movements m where m.warehouse_id not in (select fw.id from warehouses fw where fw.code like 'FAIR-%') and m.item_id = i.id), 0) end)`;
const STOCK = WEB_STOCK;
const SOLD90 = sql`coalesce((select sum(sl.qty) from sale_lines sl join sales s on s.id = sl.sale_id
                             where sl.item_id = i.id and s.status = 'posted' and s.doc_date >= current_date - 90), 0)`;
/** সব বারকোড CLOSED এমন বই ওয়েবসাইটে দেখায় না */
export const NOT_ALL_CLOSED = sql`not (exists (select 1 from item_variants vz where vz.item_id = i.id) and not exists (select 1 from item_variants vy where vy.item_id = i.id and vy.status <> 'CLOSED'))`;
const PRE = sql`exists (select 1 from item_variants v where v.item_id = i.id and v.status = 'PRE-ORDER')`;
/** প্রকাশিতব্য: কোনো বারকোড UPCOMING (অর্ডার নেওয়া হয় না, শুধু দেখায়) */
const UPC = sql`exists (select 1 from item_variants v where v.item_id = i.id and v.status = 'UPCOMING')`;
/** আইটেমের নিজের অনলাইন ছাড় %: দামের স্তর "ecomm" (০–৯০) */
export const BASE_DISC = sql`least(90, greatest(0, coalesce(case when (i.price_tiers ->> 'ecomm') ~ '^[0-9]+(\\.[0-9]+)?$' then (i.price_tiers ->> 'ecomm')::numeric end, 0)))`;
/** অনলাইন ছাড় %: আইটেমের ছাড় আর চলতি ক্যাম্পেইনের ছাড় — যেটা বেশি (sql/campaigns.sql) */
export const DISC = sql`greatest(${BASE_DISC}, web_camp_disc(i.id))`;
export const ONLINE_PRICE = sql`round(i.sale_price - i.sale_price * ${DISC} / 100)`;

const ORDER: Record<string, SQL> = {
  newest: sql`i.pin_new desc, i.pinned_at desc nulls last, i.created_at desc, i.id desc`,
  bestseller: sql`${SOLD90} desc, i.is_bestseller desc, i.id desc`,
  popularity: sql`${SOLD90} desc, i.is_bestseller desc, i.id desc`,
  price_asc: sql`${ONLINE_PRICE} asc, i.id`,
  price_desc: sql`${ONLINE_PRICE} desc, i.id`,
  price_low: sql`${ONLINE_PRICE} asc, i.id`,
  price_high: sql`${ONLINE_PRICE} desc, i.id`,
  name: sql`coalesce(i.name_bn, i.name)`,
  random: sql`random()`,
};

export type ItemQuery = {
  source: string;
  categoryId?: number | null;
  includeSub?: boolean;
  sortBy?: string;
  limit?: number;
  offset?: number;
  inStockOnly?: boolean;
  sectionId?: number;
  /** ওয়েবসাইটের ফিল্টার: {"size":"XL"} বা {"size":["XL","L"]} — attributes-এর সাথে মিলবে */
  attrs?: Record<string, string | string[]>;
  q?: string;
  /** লেখক / প্রকাশনীর পাতা */
  authorId?: number | null;
  publicationId?: number | null;
  /** একাধিক লেখক / প্রকাশনী (ফিল্টারের টিক) */
  authorIds?: number[];
  translatorIds?: number[];
  editorIds?: number[];
  publicationIds?: number[];
  /** একাধিক ক্যাটাগরি (বিষয় দিয়ে ছাঁকা) — প্রতিটার সাবসহ */
  categoryIds?: number[];
  minPrice?: number;
  maxPrice?: number;
  /** এই আইটেমগুলো বাদ (যেমন বইয়ের পাতার "সম্পর্কিত বই"-এ বইটা নিজে) */
  excludeIds?: number[];
  /** শুধু এই চলতি ক্যাম্পেইনের বই */
  campaignId?: number | null;
  /** শুধু এই আইটেমগুলো (উইশলিস্টের হালনাগাদ দাম/স্টক) */
  onlyIds?: number[];
};

const ids = (l?: number[]) => (l ?? []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 50);
const inList = (l: number[]) => sql`(${sql.join(l.map((x) => sql`${x}`), sql`, `)})`;

/** একজন মানুষ এক বইয়ে লেখক, আরেকটায় অনুবাদক বা সম্পাদক হতে পারেন, তাই ভূমিকা ধরে আলাদা। প্রথমজন items-এর ঘরে, বাকিরা item_people-এ */
const ROLE = {
  author: { col: "author_id", key: "authorIds" },
  translator: { col: "translator_id", key: "translatorIds" },
  editor: { col: "editor_id", key: "editorIds" },
  publisher: { col: "publication_id", key: "publicationIds" },
} as const;
export type Role = keyof typeof ROLE;

/** এই বইয়ে (i) এই ভূমিকায় এই মানুষদের কেউ আছেন কি না। প্যাকেজ হলে ভেতরের বইগুলোর মানুষও প্যাকেজের মানুষ */
export function hasRole(role: Role, l: number[]): SQL {
  const c = sql.raw(ROLE[role].col), li = inList(l);
  const own = (t: SQL) => sql`(coalesce(${t}.${c} in ${li}, false) or exists (select 1 from item_people ip where ip.item_id = ${t}.id and ip.role = ${role} and ip.person_id in ${li}))`;
  return sql`(${own(sql`i`)} or (i.is_package and exists (select 1 from package_components pc join items ci on ci.id = pc.component_id where pc.package_id = i.id and ${own(sql`ci`)})))`;
}

/** ফিল্টার থেকে FROM / WHERE / ORDER — তালিকা আর ফিল্টারের সংখ্যা দুই জায়গাতেই লাগে */
export function itemFilter(o: ItemQuery): { from: SQL; where: SQL; order: SQL } {
  const conds: SQL[] = [sql`i.active`, sql`i.is_ecommerce`, NOT_ALL_CLOSED];
  let order = ORDER[o.sortBy ?? "newest"] ?? ORDER.newest;
  let from = sql`items i`;
  if (o.source === "category" && o.categoryId) {
    const sub = o.includeSub === false ? sql`(select ${o.categoryId}::int)` : subtreeSql(o.categoryId);
    conds.push(sql`(i.category_id in ${sub} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id in ${sub}))`);
  } else if (o.source === "featured") conds.push(sql`i.is_featured`);
  else if (o.source === "preorder") conds.push(sql`(${PRE} or ${UPC})`);
  else if (o.source === "bestseller") {
    conds.push(sql`(i.is_bestseller or ${SOLD90} > 0)`);
    // সুইচ অন করা বই আগে, তারপর বিক্রি অনুযায়ী
    if (!o.sortBy || o.sortBy === "newest" || o.sortBy === "bestseller") order = sql`i.is_bestseller desc, ${ORDER.bestseller}`;
  } else if (o.source === "manual" && o.sectionId) {
    from = sql`items i join web_section_items wsi on wsi.item_id = i.id and wsi.section_id = ${o.sectionId}`;
    if (!o.sortBy || o.sortBy === "manual") order = sql`wsi.sort_order, i.id`;
  }
  if (o.campaignId) {
    conds.push(sql`exists (select 1 from web_item_camps(i.id) x where x.id = ${o.campaignId})`);
    if (o.source === "campaign" && (!o.sortBy || o.sortBy === "manual"))
      order = sql`(select ci.sort_order from web_campaign_items ci where ci.campaign_id = ${o.campaignId} and ci.item_id = i.id) nulls last, ${ORDER.bestseller}`;
  } else if (o.source === "campaign") conds.push(sql`false`);
  if (o.sortBy === "manual" && o.source !== "manual" && o.source !== "campaign") order = ORDER.newest;
  // একাধিক লেখক/প্রকাশনী: প্রথমজন items-এ, বাকিরা item_people-এ
  if (o.authorId)
    conds.push(sql`(${hasRole("author", [o.authorId])} or ${hasRole("translator", [o.authorId])} or ${hasRole("editor", [o.authorId])})`);
  if (o.publicationId)
    conds.push(hasRole("publisher", [o.publicationId]));
  for (const role of Object.keys(ROLE) as Role[]) {
    const l = ids(o[ROLE[role].key]);
    if (l.length) conds.push(hasRole(role, l));
  }
  const cids = ids(o.categoryIds).slice(0, 20);
  if (cids.length)
    conds.push(
      sql`(${sql.join(
        cids.map((c) => sql`(i.category_id in ${subtreeSql(c)} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id in ${subtreeSql(c)}))`),
        sql` or `,
      )})`,
    );
  if (o.minPrice && o.minPrice > 0) conds.push(sql`${ONLINE_PRICE} >= ${o.minPrice}`);
  if (o.maxPrice && o.maxPrice > 0) conds.push(sql`${ONLINE_PRICE} <= ${o.maxPrice}`);
  const only = (o.onlyIds ?? []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 100);
  if (o.onlyIds) conds.push(only.length ? sql`i.id in ${inList(only)}` : sql`false`);
  const ex = ids(o.excludeIds);
  if (ex.length) conds.push(sql`i.id not in ${inList(ex)}`);
  if (o.inStockOnly) conds.push(sql`(${STOCK} > 0 or ${PRE})`);
  for (const [k, raw] of Object.entries(o.attrs ?? {}).slice(0, 10)) {
    const vals = (Array.isArray(raw) ? raw : [raw]).map((x) => String(x).slice(0, 100)).filter(Boolean).slice(0, 20);
    if (!/^[a-z0-9_]{1,50}$/.test(k) || !vals.length) continue;
    conds.push(sql`(${sql.join(vals.map((v) => sql`(i.attributes ->> ${k} = ${v} or (i.attributes -> ${k}) @> to_jsonb(${v}::text))`), sql` or `)})`);
  }
  if (o.q?.trim()) {
    const like = `%${o.q.trim().replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    // খোঁজা হয়: বইয়ের নাম (বাংলা/ইংরেজি), কোড, ISBN, কি-ওয়ার্ড, ট্যাগ, বারকোড ও তার বিবরণ,
    // সব লেখক/অনুবাদক/সম্পাদক, সব প্রকাশনী
    // বিষয়বস্তু: নামে মিলে যাওয়া ক্যাটাগরি ও তার সব সাব-ক্যাটাগরির বই
    const catHit = sql`(with recursive s(id) as (select c0.id from item_categories c0 where c0.active and (c0.name ilike ${like} or c0.name_bn ilike ${like})
      union select c1.id from item_categories c1 join s on c1.parent_id = s.id) select id from s)`;
    conds.push(sql`(i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.isbn ilike ${like} or i.keywords ilike ${like}
      or exists (select 1 from item_tags tg where tg.item_id = i.id and tg.tag ilike ${like})
      or i.category_id in ${catHit}
      or exists (select 1 from item_extra_categories ec where ec.item_id = i.id and ec.category_id in ${catHit})
      or exists (select 1 from item_variants vq where vq.item_id = i.id and vq.status <> 'CLOSED' and (vq.barcode = ${o.q.trim()} or vq.description ilike ${like}))
      or exists (select 1 from authors a where a.id in (i.author_id, i.translator_id, i.editor_id) and (a.name ilike ${like} or a.name_bn ilike ${like}))
      or exists (select 1 from publications p2 where p2.id = i.publication_id and (p2.name ilike ${like} or p2.name_bn ilike ${like}))
      or exists (select 1 from item_people ip join authors a2 on a2.id = ip.person_id where ip.item_id = i.id and ip.role <> 'publisher' and (a2.name ilike ${like} or a2.name_bn ilike ${like}))
      or exists (select 1 from item_people ip join publications p3 on p3.id = ip.person_id where ip.item_id = i.id and ip.role = 'publisher' and (p3.name ilike ${like} or p3.name_bn ilike ${like})))`);
  }
  return { from, where: sql.join(conds, sql` and `), order };
}

const SELECT = sql`
  i.id, i.sku, i.name, i.name_bn, i.sale_price::float as mrp, ${DISC}::float as discount, ${ONLINE_PRICE}::float as price, i.image_url as image,
  coalesce(a.name_bn, a.name) as author, coalesce(nullif(a.slug, ''), a.id::text) as author_slug,
  coalesce(p.name_bn, p.name) as publisher, coalesce(nullif(p.slug, ''), p.id::text) as publisher_slug,
  coalesce(c.name_bn, c.name) as category, c.slug as category_slug,
  ${STOCK}::float as stock_n, ${PRE} as preorder, ${UPC} as upcoming,
  (select count(*) from item_variants v where v.item_id = i.id and v.status <> 'CLOSED')::int as variant_count,
  i.attributes, i.is_bestseller,
  (select jsonb_build_object('text', coalesce(nullif(x.badge, ''), case x.kind when 'flash' then 'ফ্ল্যাশ সেল' when 'freeship' then 'ফ্রি শিপিং' else 'অফার' end), 'color', x.color, 'kind', x.kind)
     from web_item_camps(i.id) x order by x.disc desc, x.id limit 1) as badge`;
const JOINS = sql`
  left join authors a on a.id = i.author_id
  left join publications p on p.id = i.publication_id
  left join item_categories c on c.id = i.category_id`;

type Row = {
  id: number;
  sku: string;
  name: string;
  name_bn: string | null;
  mrp: number;
  discount: number;
  price: number;
  image: string | null;
  author: string | null;
  author_slug: string | null;
  publisher: string | null;
  publisher_slug: string | null;
  category: string | null;
  category_slug: string | null;
  stock_n: number;
  preorder: boolean;
  upcoming: boolean;
  variant_count: number;
  attributes: Record<string, unknown> | null;
  badge: { text: string; color: string; kind: string } | null;
  is_bestseller: boolean;
};
export const toWebItem = (r: Row): WebItem => ({
  id: Number(r.id),
  sku: r.sku,
  name: r.name,
  nameBn: r.name_bn,
  price: Number(r.price),
  mrp: Number(r.mrp),
  discount: Math.round(Number(r.discount) || 0),
  image: r.image,
  author: r.author,
  authorSlug: r.author ? r.author_slug : null,
  publisher: r.publisher,
  publisherSlug: r.publisher ? r.publisher_slug : null,
  category: r.category,
  categorySlug: r.category_slug,
  inStock: Number(r.stock_n) > 0,
  preorder: r.preorder,
  upcoming: Boolean(r.upcoming),
  variantCount: Number(r.variant_count) || 0,
  attributes: r.attributes ?? {},
  stock: Math.max(0, Math.floor(Number(r.stock_n) || 0)),
  badge: r.badge ?? null,
  bestseller: Boolean(r.is_bestseller),
});

/** ওয়েবসাইটে দেখানোর মতো বই (অনলাইনে দেখাবে টিক + সক্রিয়) */
export async function webItems(o: ItemQuery): Promise<{ items: WebItem[]; total: number }> {
  const { from, where, order } = itemFilter(o);
  const limit = Math.max(1, Math.min(100, o.limit ?? 12));
  const [rows, cnt] = await Promise.all([
    db.execute(sql`select ${SELECT} from ${from} ${JOINS} where ${where} order by ${order} limit ${limit} offset ${Math.max(0, o.offset ?? 0)}`),
    db.execute(sql`select count(*)::int as n from ${from} where ${where}`),
  ]);
  return { total: Number((cnt.rows[0] as { n: number }).n), items: (rows.rows as Row[]).map(toWebItem) };
}

export type FacetOpt = { value: string; label: string; count: number };

/**
 * ফিল্টারের সংখ্যা: প্রতিটা ঘরের জন্য বাকি সব ফিল্টার রেখে নিজেরটা বাদ দিয়ে গোনা
 * (তাই একটা লেখক টিক দিলেও অন্য লেখকেরা তালিকায় থাকে)।
 * subOf: এই ক্যাটাগরির সরাসরি সাব-ক্যাটাগরি অনুযায়ী গোনা; না দিলে বইয়ের সবচেয়ে ভেতরের ক্যাটাগরি অনুযায়ী (মূল + অতিরিক্ত)।
 */
export async function webFacets(
  o: ItemQuery,
  opts: { subOf?: number | null; categories?: boolean; attrKeys?: string[] },
): Promise<{ categories: FacetOpt[]; people: Record<Role, FacetOpt[]>; attrs: Record<string, FacetOpt[]>; minPrice: number; maxPrice: number }> {
  const out = { categories: [] as FacetOpt[], people: { author: [], translator: [], editor: [], publisher: [] } as Record<Role, FacetOpt[]>, attrs: {} as Record<string, FacetOpt[]>, minPrice: 0, maxPrice: 0 };
  type F = { value: string; label: string; count: number };
  const conv = (r: { rows: unknown[] }) => (r.rows as F[]).map((x) => ({ value: String(x.value), label: String(x.label ?? x.value), count: Number(x.count) }));
  const jobs: Promise<void>[] = [];
  if (opts.categories) {
    const f = itemFilter({ ...o, categoryIds: [] });
    // বইয়ের সব ক্যাটাগরি = মূল + অতিরিক্ত (ওয়েবসাইটে দেখায় এমন)
    const cte = sql`it as (select i.id, i.category_id from ${f.from} where ${f.where}),
      ic as (select distinct m.item_id, m.cid
             from (select id as item_id, category_id as cid from it union all
                   select it.id, e.category_id from it join item_extra_categories e on e.item_id = it.id) m
             join item_categories mc on mc.id = m.cid where mc.active and mc.show_on_web)`;
    jobs.push(
      db
        .execute(
          opts.subOf
            ? // প্রতিটা সরাসরি সাব-ক্যাটাগরি: তার ভেতরের যেকোনো স্তরে থাকা বই
              sql`with recursive s(root, id) as (select t.id, t.id from item_categories t where t.parent_id = ${opts.subOf}
                    union select s.root, k.id from item_categories k join s on k.parent_id = s.id), ${cte}
                  select c.id::text as value, coalesce(c.name_bn, c.name) as label, count(distinct ic.item_id)::int as count
                  from ic join s on s.id = ic.cid join item_categories c on c.id = s.root
                  where c.active and c.show_on_web group by c.id, c.name_bn, c.name order by count desc, label limit 60`
            : // একই বইয়ে উপরের আর ভেতরের দুটোই থাকলে শুধু ভেতরেরটা (যেমন "বই" + "অনূদিত হাদীস" → অনূদিত হাদীস)
              sql`with recursive up(id, anc) as (select id, parent_id from item_categories where parent_id is not null
                    union select up.id, p.parent_id from up join item_categories p on p.id = up.anc where p.parent_id is not null), ${cte}
                  select c.id::text as value, coalesce(c.name_bn, c.name) as label, count(*)::int as count
                  from ic join item_categories c on c.id = ic.cid
                  where not exists (select 1 from ic d join up on up.id = d.cid and up.anc = ic.cid where d.item_id = ic.item_id)
                  group by c.id, c.name_bn, c.name order by count desc, label limit 60`,
        )
        .then((r) => void (out.categories = conv(r))),
    );
  }
  // লেখক, অনুবাদক, সম্পাদক, প্রকাশনী: সব পাতাতেই। টিক দেওয়া নাম বাকি ফিল্টারে না মিললেও (০টি) তালিকায় থাকে, নইলে টিক তোলা যায় না
  for (const role of Object.keys(ROLE) as Role[]) {
    const { col, key } = ROLE[role];
    const f = itemFilter({ ...o, [key]: [] });
    const sel = ids(o[key]);
    const table = role === "publisher" ? sql`publications` : sql`authors`;
    jobs.push(
      db
        .execute(
          sql`with w as (select i.id, i.is_package from ${f.from} where ${f.where}),
                   -- src = যে বইয়ের মানুষ: বইটা নিজে, আর প্যাকেজ হলে ভেতরের বইগুলো
                   s as (select id, id as src from w union select w.id, pc.component_id from w join package_components pc on pc.package_id = w.id where w.is_package),
                   it as (select s.id, s.src, b.${sql.raw(col)} as pid from s join items b on b.id = s.src),
                   m as (select id, pid from it where pid is not null
                         union select it.id, ip.person_id from it join item_people ip on ip.item_id = it.src and ip.role = ${role})
              select p.id::text as value, coalesce(nullif(p.name_bn, ''), p.name) as label, count(distinct m.id)::int as count
              from ${table} p left join m on m.pid = p.id
              where m.id is not null ${sel.length ? sql`or p.id in ${inList(sel)}` : sql``}
              group by p.id, p.name_bn, p.name order by ${sel.length ? sql`(p.id in ${inList(sel)}) desc,` : sql``} count desc, label limit 300`,
        )
        .then((r) => void (out.people[role] = conv(r))),
    );
  }
  for (const k of (opts.attrKeys ?? []).filter((x) => /^[a-z0-9_]{1,50}$/.test(x)).slice(0, 8)) {
    const rest = { ...(o.attrs ?? {}) };
    delete rest[k];
    const f = itemFilter({ ...o, attrs: rest });
    jobs.push(
      db
        .execute(
          sql`select v as value, v as label, count(*)::int as count from (
                select jsonb_array_elements_text(case jsonb_typeof(i.attributes -> ${k}) when 'array' then i.attributes -> ${k} else jsonb_build_array(i.attributes ->> ${k}) end) as v
                from ${f.from} where ${f.where} and i.attributes ? ${k}) z
              where v is not null and v <> '' group by v order by count desc, v limit 60`,
        )
        .then((r) => void (out.attrs[k] = conv(r))),
    );
  }
  {
    const f = itemFilter({ ...o, minPrice: 0, maxPrice: 0 });
    jobs.push(
      db
        .execute(sql`select coalesce(min(${ONLINE_PRICE}), 0)::float as lo, coalesce(max(${ONLINE_PRICE}), 0)::float as hi from ${f.from} where ${f.where}`)
        .then((r) => {
          const x = r.rows[0] as { lo: number; hi: number } | undefined;
          out.minPrice = Number(x?.lo ?? 0);
          out.maxPrice = Number(x?.hi ?? 0);
        }),
    );
  }
  await Promise.all(jobs);
  return out;
}
