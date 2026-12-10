import { sql, type SQL } from "drizzle-orm";
import { likeEscape } from "./crud";

export type ItemListParams = {
  q?: string;
  publisher_id?: string;
  author_id?: string;
  category_id?: string;
  ecommerce?: string;
  look_inside?: string;
  min_price?: string;
  max_price?: string;
  stat?: string;
  page?: string;
};

export const STATS = [
  "ecom_on",
  "ecom_off",
  "out_of_stock",
  "low_stock",
  "closed",
  "ebook",
  "zero_price",
  "no_description",
  "no_look_inside",
  "no_image",
  "no_category",
] as const;

/** আইটেম বন্ধ (Closed): নিষ্ক্রিয়, অথবা সব বারকোড CLOSED */
const CLOSED = sql`(not i.active or (exists (select 1 from item_variants v where v.item_id = i.id)
  and not exists (select 1 from item_variants v where v.item_id = i.id and v.status <> 'CLOSED')))`;

export const STAT_SQL: Record<(typeof STATS)[number], SQL> = {
  ecom_on: sql`i.is_ecommerce`,
  ecom_off: sql`not i.is_ecommerce`,
  out_of_stock: sql`coalesce(s.qty, 0) <= 0 and not i.is_package and i.item_type = 'product'`,
  low_stock: sql`coalesce(s.qty, 0) between 1 and 5`,
  closed: CLOSED,
  ebook: sql`i.ebook = 'YES'`,
  zero_price: sql`coalesce(i.sale_price, 0) = 0`,
  no_description: sql`(i.description is null or trim(i.description) = '' or i.description = '<p><br></p>')`,
  no_look_inside: sql`(coalesce(i.sample_pdf_url, '') = '' and coalesce(i.sample_drive_url, '') = '')`,
  no_image: sql`(i.image_url is null or i.image_url = '')`,
  no_category: sql`i.category_id is null`,
};

const posInt = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : null);
const price = (v?: string) => (v && /^\d+(\.\d+)?$/.test(v) ? v : null);

/** FROM + JOIN (স্টকসহ) — তালিকা ও কার্ড দুই জায়গাতেই */
export const ITEM_FROM = sql`
  from items i
  left join publications p on p.id = i.publication_id
  left join authors a on a.id = i.author_id
  left join item_categories c on c.id = i.category_id
  left join (select item_id, sum(qty) as qty from stock_movements group by item_id) s on s.item_id = i.id`;

/** ফিল্টার → WHERE (stat ছাড়া/সহ) */
export function itemWhere(p: ItemListParams, withStat = true): SQL {
  const conds: SQL[] = [sql`true`];
  const q = (p.q ?? "").trim().slice(0, 100);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    // নাম, কোড, বারকোড, ISBN, কি-ওয়ার্ড, ট্যাগ, প্রকাশনী, আর লেখক/অনুবাদক/সম্পাদক
    conds.push(sql`(i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.isbn = ${q}
      or i.barcode = ${q} or i.keywords ilike ${like} or p.name ilike ${like}
      or exists (select 1 from authors x where x.id in (i.author_id, i.translator_id, i.editor_id) and (x.name ilike ${like} or x.name_bn ilike ${like}))
      or exists (select 1 from item_tags t where t.item_id = i.id and t.tag ilike ${like})
      or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = ${q}))`);
  }
  const pub = posInt(p.publisher_id);
  if (pub) conds.push(sql`i.publication_id = ${pub}`);
  const aut = posInt(p.author_id);
  if (aut) conds.push(sql`i.author_id = ${aut}`);
  const cat = posInt(p.category_id);
  // ক্যাটাগরি: তার সব সাব-ক্যাটাগরির বইসহ
  if (cat) {
    const sub = sql`(with recursive t(id) as (select ${cat}::int union all select c.id from item_categories c join t on c.parent_id = t.id) select id from t)`;
    conds.push(sql`(i.category_id in ${sub} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id in ${sub}))`);
  }
  if (p.ecommerce === "1") conds.push(sql`i.is_ecommerce`);
  if (p.ecommerce === "0") conds.push(sql`not i.is_ecommerce`);
  if (p.look_inside === "1") conds.push(sql`(coalesce(i.sample_pdf_url, '') <> '' or coalesce(i.sample_drive_url, '') <> '')`);
  if (p.look_inside === "0") conds.push(sql`(coalesce(i.sample_pdf_url, '') = '' and coalesce(i.sample_drive_url, '') = '')`);
  const min = price(p.min_price);
  if (min) conds.push(sql`i.sale_price >= ${min}`);
  const max = price(p.max_price);
  if (max) conds.push(sql`i.sale_price <= ${max}`);
  if (withStat && p.stat && p.stat in STAT_SQL) conds.push(STAT_SQL[p.stat as keyof typeof STAT_SQL]);
  return sql.join(conds, sql` and `);
}
