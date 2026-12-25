import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { BookCard } from "./chat-shared";
import { getProduct } from "./shop";
import { TIERS } from "./tiers";

/** কাস্টমারকে পাঠানো লিংকের সাইট: আত-তুরাসের ঠিকানা, SHOP_HOSTS-এ অন্যটা আগে থাকলেও */
function shopSite(): string {
  const hosts = (process.env.SHOP_HOSTS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return `https://${hosts.find((h) => h.includes("atturath")) ?? hosts[0] ?? "atturath.vercel.app"}`;
}
const t = (n: number) => `৳${Math.round(n).toLocaleString("en-IN")}`;
/** Messenger-এর সীমা: নাম ও বিবরণ ৮০ অক্ষর করে */
const cut = (s: string, n = 80) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** বইয়ের কার্ড। দাম ওয়েবসাইটেরটাই, যাতে লিংক খুললে একই দাম দেখেন; ওয়েবসাইটে না থাকলে লিংক ছাড়া */
export async function bookCards(ids: number[], customerId: number | null): Promise<BookCard[]> {
  const list = [...new Set(ids.map(Number))].filter((x) => Number.isInteger(x) && x > 0 && x <= 2147483647).slice(0, 10);
  if (!list.length) return [];
  const site = shopSite();
  const [rows, k] = await Promise.all([
    db.execute(sql`select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.sale_price::float as price, i.image_url as image, i.price_tiers as tiers,
      (select coalesce(a.name_bn, a.name) from authors a where a.id = i.author_id) as author, (select coalesce(p.name_bn, p.name) from publications p where p.id = i.publication_id) as pub,
      (select count(distinct v.price) from item_variants v where v.item_id = i.id and v.status <> 'CLOSED')::int as prices
      from items i where i.active and i.id in (${sql.join(list.map((x) => sql`${x}`), sql`, `)})`),
    customerId ? db.execute(sql`select price_tier from customers where id = ${customerId}`) : null,
  ]);
  type Row = { id: number; name: string; price: number; image: string | null; tiers: Record<string, number> | null; author: string | null; pub: string | null; prices: number };
  const by = new Map((rows.rows as Row[]).map((x) => [Number(x.id), x]));
  const tier = TIERS.find((x) => x.key === (k?.rows[0] as { price_tier: string | null } | undefined)?.price_tier);
  const web = await Promise.all(list.map((id) => (by.has(id) ? getProduct(id) : null)));
  return list.flatMap((id, i) => {
    const x = by.get(id);
    if (!x) return [];
    const w = web[i];
    // একই বইয়ের একাধিক দাম থাকলে একটা দাম বলা ভুল হতো
    const many = w ? new Set(w.variants.map((v) => v.price)).size > 1 : x.prices > 1;
    const price = w ? (w.variants.length === 1 ? w.variants[0].price : w.price) : x.price;
    const mrp = w ? (w.variants.length === 1 ? w.variants[0].mrp : w.mrp) : x.price;
    let sub = many && w ? `${t(Math.min(...w.variants.map((v) => v.price)))} থেকে` : many || !(price > 0) ? "" : price < mrp ? `${t(price)} (মূল্য ${t(mrp)})` : t(price);
    // ওয়েবসাইটে থাকলে সবার জন্য একই দাম; না থাকলে তবেই কাস্টমারের কমিশন
    const pct = tier && !w ? Number(x.tiers?.[tier.key] ?? tier.def) : 0;
    const mine = Math.floor(Math.round(mrp * (100 - pct)) / 100);
    if (sub && !many && pct > 0 && mine < price) sub = `মূল্য ${t(mrp)}, আপনার জন্য ${t(mine)}`;
    const state = w?.upcoming ? "শীঘ্রই আসছে" : w?.preorder && !w.inStock ? "প্রি-অর্ডার" : w && !w.inStock ? "এখন স্টকে নেই" : "";
    const image = x.image && /^https:\/\//i.test(x.image) ? x.image : null;
    return [{
      id, title: cut(x.name), sub: cut([sub, state, x.author ?? x.pub].filter(Boolean).join(" · ") || "বই"), image,
      wide: image ? `${site}/api/public/card/${id}?v=${createHash("sha1").update(image).digest("hex").slice(0, 8)}` : null,
      url: w ? `${site}/product/${id}` : null,
    }];
  });
}
