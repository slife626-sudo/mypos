import { sql } from "drizzle-orm";
import { db } from "@/db";

/** আইটেম কোডের প্রিফিক্স — পুরনো সিস্টেমের মতো WIL (চাইলে ITEM_CODE_PREFIX env দিয়ে বদলানো যায়) */
export const ITEM_CODE_PREFIX = (process.env.ITEM_CODE_PREFIX || "WIL").replace(/[^A-Za-z0-9-]/g, "") || "WIL";

/** পরের আইটেম কোড: WIL0001, WIL0002 … WIL10077 (সবচেয়ে বড় নম্বরের পরেরটা, কমপক্ষে ৪ অঙ্ক) */
// সতর্কতা: "from"-এর সংখ্যাটা ::int না দিলে Postgres এটাকে লেখা (regex) ধরে — তখন ভুল নম্বর আসত (যেমন MYB0005)
export async function nextItemCode(): Promise<string> {
  const prefix = ITEM_CODE_PREFIX;
  const res = await db.execute(sql`
    select coalesce(max(substring(btrim(sku) from ${prefix.length + 1}::int)::bigint), 0)::text as n
    from items where upper(btrim(sku)) ~ ${"^" + prefix.toUpperCase() + "[0-9]{1,15}$"}`);
  const n = BigInt((res.rows[0] as { n: string }).n) + 1n;
  return prefix + n.toString().padStart(4, "0");
}
