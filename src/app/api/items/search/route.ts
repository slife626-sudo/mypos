import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import type { ItemHit } from "@/lib/item-hit";

const ALLOWED = ["items.edit", "sales.create", "sales.modify", "purchases.create", "transfers.manage", "requisitions.create", "requisitions.approve", "inventory.adjust", "inventory.view"];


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
           case when i.is_package or i.item_type = 'service' then null
                else coalesce((select sum(m.qty) from stock_movements m
                               where m.item_id = i.id and m.warehouse_id = ${wh}), 0)::text end as stock
    from items i
    left join item_variants v on v.item_id = i.id and v.barcode = ${q}
    where i.active
      and (v.id is not null or i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q}
           or i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like})
    order by (v.id is not null or i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q}) desc nulls last, i.name
    limit 20
  `);

  return NextResponse.json({ items: res.rows as ItemHit[] }, { headers: { "Cache-Control": "no-store" } });
}
