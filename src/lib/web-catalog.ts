import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

export * from "./web-sections-shared";

export type WebItem = {
  id: number;
  sku: string;
  name: string;
  nameBn: string | null;
  price: number;
  image: string | null;
  author: string | null;
  publisher: string | null;
  category: string | null;
  categorySlug: string | null;
  inStock: boolean;
  preorder: boolean;
  attributes: Record<string, unknown>;
};

/** একটা ক্যাটাগরি আর তার সব সাব-ক্যাটাগরির id (SQL সাবকোয়েরি) */
export const subtreeSql = (rootId: number) =>
  sql`(with recursive t(id) as (select ${rootId}::int union all select c.id from item_categories c join t on c.parent_id = t.id) select id from t)`;

const STOCK = sql`coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id), 0)`;
const SOLD90 = sql`coalesce((select sum(sl.qty) from sale_lines sl join sales s on s.id = sl.sale_id
                             where sl.item_id = i.id and s.status = 'posted' and s.doc_date >= current_date - 90), 0)`;
const PRE = sql`exists (select 1 from item_variants v where v.item_id = i.id and v.status = 'PRE-ORDER')`;

const ORDER: Record<string, SQL> = {
  newest: sql`i.pin_new desc, i.pinned_at desc nulls last, i.created_at desc, i.id desc`,
  bestseller: sql`${SOLD90} desc, i.is_bestseller desc, i.id desc`,
  price_asc: sql`i.sale_price asc, i.id`,
  price_desc: sql`i.sale_price desc, i.id`,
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
  /** ওয়েবসাইটের ফিল্টার: {"size":"XL"} — attributes-এর সাথে মিলবে */
  attrs?: Record<string, string>;
  q?: string;
  /** লেখক / প্রকাশনীর পাতা */
  authorId?: number | null;
  publicationId?: number | null;
  /** একাধিক ক্যাটাগরি (লেখকের পাতায় বিষয় দিয়ে ছাঁকা) — প্রতিটার সাবসহ */
  categoryIds?: number[];
};

/** ওয়েবসাইটে দেখানোর মতো বই (অনলাইনে দেখাবে টিক + সক্রিয়) */
export async function webItems(o: ItemQuery): Promise<{ items: WebItem[]; total: number }> {
  const conds: SQL[] = [sql`i.active`, sql`i.is_ecommerce`];
  let order = ORDER[o.sortBy ?? "newest"] ?? ORDER.newest;
  let from = sql`items i`;
  if (o.source === "category" && o.categoryId) {
    const ids = o.includeSub === false ? sql`(select ${o.categoryId}::int)` : subtreeSql(o.categoryId);
    conds.push(sql`(i.category_id in ${ids} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id in ${ids}))`);
  } else if (o.source === "featured") conds.push(sql`i.is_featured`);
  else if (o.source === "preorder") conds.push(PRE);
  else if (o.source === "bestseller") {
    conds.push(sql`(i.is_bestseller or ${SOLD90} > 0)`);
    if (!o.sortBy || o.sortBy === "newest") order = ORDER.bestseller;
  } else if (o.source === "manual" && o.sectionId) {
    from = sql`items i join web_section_items wsi on wsi.item_id = i.id and wsi.section_id = ${o.sectionId}`;
    if (!o.sortBy || o.sortBy === "manual") order = sql`wsi.sort_order, i.id`;
  }
  if (o.sortBy === "manual" && o.source !== "manual") order = ORDER.newest;
  if (o.authorId) conds.push(sql`(i.author_id = ${o.authorId} or i.translator_id = ${o.authorId} or i.editor_id = ${o.authorId})`);
  if (o.publicationId) conds.push(sql`i.publication_id = ${o.publicationId}`);
  const cids = (o.categoryIds ?? []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 20);
  if (cids.length)
    conds.push(
      sql`(${sql.join(
        cids.map((c) => sql`(i.category_id in ${subtreeSql(c)} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id in ${subtreeSql(c)}))`),
        sql` or `,
      )})`,
    );
  if (o.inStockOnly) conds.push(sql`(${STOCK} > 0 or ${PRE})`);
  for (const [k, v] of Object.entries(o.attrs ?? {}).slice(0, 10)) {
    if (!/^[a-z0-9_]{1,50}$/.test(k) || !v) continue;
    conds.push(sql`(i.attributes ->> ${k} = ${v} or (i.attributes -> ${k}) @> to_jsonb(${v}::text))`);
  }
  if (o.q?.trim()) {
    const like = `%${o.q.trim().replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    conds.push(sql`(i.name ilike ${like} or i.name_bn ilike ${like} or exists (select 1 from authors a where a.id = i.author_id and (a.name ilike ${like} or a.name_bn ilike ${like})))`);
  }
  const where = sql.join(conds, sql` and `);
  const limit = Math.max(1, Math.min(100, o.limit ?? 12));
  const [rows, cnt] = await Promise.all([
    db.execute(sql`
      select i.id, i.sku, i.name, i.name_bn, i.sale_price::float as price, i.image_url as image,
             coalesce(a.name_bn, a.name) as author, coalesce(p.name_bn, p.name) as publisher,
             coalesce(c.name_bn, c.name) as category, c.slug as category_slug,
             (${STOCK} > 0) as in_stock, ${PRE} as preorder, i.attributes
      from ${from}
      left join authors a on a.id = i.author_id
      left join publications p on p.id = i.publication_id
      left join item_categories c on c.id = i.category_id
      where ${where}
      order by ${order}
      limit ${limit} offset ${Math.max(0, o.offset ?? 0)}`),
    db.execute(sql`select count(*)::int as n from ${from} where ${where}`),
  ]);
  type R = {
    id: number;
    sku: string;
    name: string;
    name_bn: string | null;
    price: number;
    image: string | null;
    author: string | null;
    publisher: string | null;
    category: string | null;
    category_slug: string | null;
    in_stock: boolean;
    preorder: boolean;
    attributes: Record<string, unknown> | null;
  };
  return {
    total: Number((cnt.rows[0] as { n: number }).n),
    items: (rows.rows as R[]).map((r) => ({
      id: Number(r.id),
      sku: r.sku,
      name: r.name,
      nameBn: r.name_bn,
      price: Number(r.price),
      image: r.image,
      author: r.author,
      publisher: r.publisher,
      category: r.category,
      categorySlug: r.category_slug,
      inStock: r.in_stock,
      preorder: r.preorder,
      attributes: r.attributes ?? {},
    })),
  };
}
