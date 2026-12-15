import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { hitStockCols } from "@/lib/item-hit-sql";

const ALLOWED = ["items.create", "items.edit", "sales.create", "sales.modify", "purchases.create", "purchases.view", "transfers.manage", "inventory.adjust", "inventory.view"];

/**
 * GET /api/items/byids?ids=3,5&wh=1
 * কয়েকটা আইটেমের সর্বশেষ তথ্য (নাম, দাম, বারকোড, লেখক/প্রকাশনী, স্টক) — এডিটরের লাইন রিলোডের জন্য
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!ALLOWED.some((p) => user.perms.has(p))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const wh = Number(req.nextUrl.searchParams.get("wh")) || 0;
  const ids = (req.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
  if (!ids.length) return NextResponse.json({ items: [] });
  const res = await db.execute(sql`
    select i.id, i.sku, i.barcode, i.name, i.name_bn as "nameBn", i.unit,
           i.sale_price as "salePrice", i.purchase_price as "purchasePrice", i.price_tiers as tiers,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author,
           (select string_agg(distinct btrim(v3.description), ' / ') from item_variants v3
             where v3.item_id = i.id and btrim(coalesce(v3.description, '')) <> '') as vdesc,
           ${hitStockCols(wh, sql`i.barcode`)}
    from items i where i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  return NextResponse.json({ items: res.rows }, { headers: { "Cache-Control": "no-store" } });
}
