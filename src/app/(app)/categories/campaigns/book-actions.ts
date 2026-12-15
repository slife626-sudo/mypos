"use server";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { campBooks, type CampBook } from "./books";

/** নাম, লেখক, প্রকাশনী, কোড, বারকোড বা ISBN দিয়ে খোঁজা; exact = কোড/বারকোড হুবহু মিলেছে (স্ক্যান) */
export async function searchCampBooks(q0: string): Promise<{ books: CampBook[]; exact: number | null }> {
  await requirePerm("item-categories.view");
  const q = String(q0 ?? "").trim().slice(0, 100);
  if (!q) return { books: [], exact: null };
  const like = `%${likeEscape(q)}%`;
  const hit = sql`(i.sku = ${q} or i.barcode = ${q} or i.isbn = ${q} or i.legacy_code = ${q} or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = ${q}))`;
  const [books, ex] = await Promise.all([
    campBooks(
      sql`i.active and (${hit} or i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like}
        or i.author_id in (select id from authors where name ilike ${like} or name_bn ilike ${like})
        or i.publication_id in (select id from publications where name ilike ${like} or name_bn ilike ${like}))`,
      sql`${hit} desc nulls last, i.is_ecommerce desc, coalesce(nullif(i.name_bn, ''), i.name)`,
      30,
    ),
    db.execute(sql`select i.id from items i where i.active and ${hit} order by i.id limit 2`),
  ]);
  return { books, exact: ex.rows.length === 1 ? Number((ex.rows[0] as { id: number }).id) : null };
}

/** একসাথে পেস্ট করা কোড → বই (দেওয়া ক্রমেই); না পাওয়াগুলো আলাদা */
export async function findCampCodes(codes0: string[]): Promise<{ found: { code: string; book: CampBook }[]; missing: string[] }> {
  await requirePerm("item-categories.view");
  const codes = [...new Set((Array.isArray(codes0) ? codes0 : []).map((c) => String(c).trim().slice(0, 64)).filter(Boolean))].slice(0, 500);
  if (!codes.length) return { found: [], missing: [] };
  const r = await db.execute(sql`
    select distinct on (c.code) c.code, i.id from (values ${sql.join(codes.map((c) => sql`(${c}::text)`), sql`, `)}) as c(code)
    join items i on i.sku = c.code or i.barcode = c.code or i.isbn = c.code or i.legacy_code = c.code
       or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = c.code)
    order by c.code, (i.sku = c.code) desc, i.id`);
  const by = new Map((r.rows as { code: string; id: number }[]).map((x) => [x.code, Number(x.id)]));
  const ids = [...new Set(by.values())];
  const books = ids.length ? await campBooks(sql`i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`, sql`i.id`, 500) : [];
  const bk = new Map(books.map((b) => [b.id, b]));
  return {
    found: codes.filter((c) => bk.has(by.get(c) ?? 0)).map((c) => ({ code: c, book: bk.get(by.get(c)!)! })),
    missing: codes.filter((c) => !by.has(c)),
  };
}
