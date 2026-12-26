import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

let cache: { at: number; keys: string[] } | null = null;

/** ক্যাটাগরির নিজস্ব ফিল্ডের মধ্যে কোনটা ব্র্যান্ড (নাম বদলানো বা নিজে যোগ করা হলেও) */
async function brandKeys(): Promise<string[]> {
  if (cache && Date.now() - cache.at < 300_000) return cache.keys;
  let keys = ["brand"];
  try {
    const r = await db.execute(sql`select distinct key from category_fields
      where key = 'brand' or lower(trim(label_en)) in ('brand', 'brand name')
         or regexp_replace(label_bn, '[\u200c\u200d ]', '', 'g') ~ '^(ব্র্যান্ড|ব্রান্ড|ব্র্যাণ্ড|ব্রাণ্ড)(ের)?(নাম)?$'`);
    keys = [...new Set(["brand", ...(r.rows as { key: string }[]).map((x) => x.key)])];
  } catch {
    // category-fields-web.sql চালানো না থাকলে শুধু "brand"
  }
  cache = { at: Date.now(), keys };
  return keys;
}

/** আইটেমের ব্র্যান্ডের নাম (না থাকলে null) — alias = items টেবিলের নাম */
export async function brandSql(alias: string): Promise<SQL> {
  const a = sql.raw(`${alias}.attributes`);
  const parts = (await brandKeys()).map((k) => sql`nullif(regexp_replace(trim(${a} ->> ${k}::text), '\\s+', ' ', 'g'), '')`);
  return sql`coalesce(${sql.join(parts, sql`, `)}, null)`;
}
