import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import type { ItemHit } from "@/lib/item-hit";
import { hitStockCols } from "@/lib/item-hit-sql";

const ALLOWED = ["items.create", "items.edit", "sales.create", "sales.modify", "purchases.create", "transfers.manage", "requisitions.create", "requisitions.approve", "inventory.adjust", "inventory.view", "transfers.receive"];


/**
 * GET /api/items/search?q=...&wh=1
 * বারকোড/SKU/ISBN হুবহু মিললে সেটা আগে, তারপর নামে আংশিক মিল। সাথে ওই ওয়্যারহাউসের স্টক।
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!ALLOWED.some((p) => user.perms.has(p))) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const wh = Number(req.nextUrl.searchParams.get("wh")) || 0;
  if (!q) return NextResponse.json({ items: [] });
  const like = `%${likeEscape(q)}%`;

  const res = await db.execute(sql`
    select i.id, i.sku, coalesce(v.barcode, i.barcode) as barcode, i.name, i.name_bn as "nameBn", i.unit,
           coalesce(v.price, i.sale_price) as "salePrice", i.purchase_price as "purchasePrice",
           coalesce(nullif(v.tiers, '{}'::jsonb), i.price_tiers) as tiers,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author,
           -- বারকোডের বিবরণ: স্ক্যান করা বারকোডেরটা, না হলে সব বারকোডের বিবরণ (যেমন "পুরাতন দাম / নতুন দাম")
           coalesce(nullif(btrim(v.description), ''),
                    (select string_agg(distinct btrim(v3.description), ' / ') from item_variants v3
                      where v3.item_id = i.id and v3.status <> 'CLOSED' and btrim(coalesce(v3.description, '')) <> '')) as vdesc,
           ${hitStockCols(wh, sql`coalesce(v.barcode, i.barcode)`)}
    from items i
    left join item_variants v on v.item_id = i.id and v.barcode = ${q} and v.status <> 'CLOSED'
    where i.active
      -- CLOSED: বন্ধ বারকোড স্ক্যানে আসে না; সব বারকোড বন্ধ এমন বই খোঁজেও আসে না
      and not exists (select 1 from item_variants vc where vc.item_id = i.id and vc.barcode = ${q} and vc.status = 'CLOSED')
      and not (exists (select 1 from item_variants va where va.item_id = i.id)
               and not exists (select 1 from item_variants vb where vb.item_id = i.id and vb.status <> 'CLOSED'))
      and (v.id is not null or i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q}
           or i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like}
           -- বারকোডের বিবরণে মিল: একবারেই খুঁজে নেওয়া (প্রতিটা বইয়ের জন্য আলাদা খোঁজ নয় — তাতে ধীর হত)
           or i.id in (select v4.item_id from item_variants v4 where v4.status <> 'CLOSED' and v4.description ilike ${like})
           -- ট্যাগে মিল (যেমন "রিয়াদুস সালেহীন" লিখলে "শারহু রিয়াযিস সালিহীন")
           or i.id in (select tg.item_id from item_tags tg where tg.tag ilike ${like}))
    order by (v.id is not null or i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q}) desc nulls last, i.name
    limit 20
  `);

  return NextResponse.json({ items: res.rows as ItemHit[] }, { headers: { "Cache-Control": "no-store" } });
}
