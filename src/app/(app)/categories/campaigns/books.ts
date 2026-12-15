import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { BASE_DISC, NOT_ALL_CLOSED, WEB_STOCK } from "@/lib/web-catalog";

/** ক্যাম্পেইনের ফর্মে দেখানোর মতো বইয়ের তথ্য */
export type CampBook = {
  id: number;
  sku: string;
  name: string;
  who: string;
  image: string | null;
  mrp: number;
  /** বইয়ের নিজের অনলাইন ছাড় % — ক্যাম্পেইনের চেয়ে বেশি হলে এটাই থাকে */
  own: number;
  stock: number;
  /** ওয়েবসাইটে দেখায় (না দেখালে অফারেও আসবে না) */
  web: boolean;
};

export async function campBooks(where: SQL, order: SQL, limit: number): Promise<CampBook[]> {
  const r = await db.execute(sql`
    select i.id, i.sku, coalesce(nullif(i.name_bn, ''), i.name) as name, i.image_url as image, i.sale_price::float as mrp, ${BASE_DISC}::float as own,
           ${WEB_STOCK}::float as stock, (i.active and i.is_ecommerce and ${NOT_ALL_CLOSED}) as web,
           concat_ws(' · ', (select coalesce(nullif(name_bn, ''), name) from authors where id = i.author_id), (select coalesce(nullif(name_bn, ''), name) from publications where id = i.publication_id)) as who
    from items i where ${where} order by ${order} limit ${limit}`);
  return (r.rows as CampBook[]).map((x) => ({ ...x, id: Number(x.id), mrp: Number(x.mrp) || 0, own: Number(x.own) || 0, stock: Math.floor(Number(x.stock) || 0), web: Boolean(x.web) }));
}
