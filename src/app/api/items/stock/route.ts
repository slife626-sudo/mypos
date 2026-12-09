import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import type { HitVariant } from "@/lib/item-hit";

const ALLOWED = ["sales.create", "purchases.create", "transfers.manage", "requisitions.create", "requisitions.approve", "inventory.adjust", "inventory.view"];

/**
 * GET /api/items/stock?wh=1&ids=3,5,9
 * কয়েকটা আইটেমের একটা ওয়্যারহাউসে বর্তমান স্টক (ওয়্যারহাউস বদলালে রিফ্রেশের জন্য)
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
  if (!ids.length) return NextResponse.json({ stock: {} });
  const res = await db.execute(sql`
    select i.id,
           case when i.is_package or i.item_type = 'service' then null
                else coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${wh}), 0)::text end as q
    from items i where i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  const stock: Record<number, string | null> = {};
  for (const r of res.rows as { id: number; q: string | null }[]) stock[Number(r.id)] = r.q;
  // একাধিক বারকোডের আইটেম: বারকোড ধরে স্টক (vars[itemId]) আর মূল বারকোড (main[itemId])
  const vres = await db.execute(sql`
    select v.item_id, v.barcode, v.description, v.price::text as price, v.status, nullif(i.barcode, '') as main,
           coalesce((select sum(m.qty) from stock_movements m where m.item_id = v.item_id and m.warehouse_id = ${wh} and m.barcode = v.barcode), 0)::text as q
    from item_variants v join items i on i.id = v.item_id
    where v.item_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})
      and (select count(*) from item_variants vv where vv.item_id = v.item_id) > 1
    order by v.item_id, v.id`);
  const vars: Record<number, HitVariant[]> = {};
  const main: Record<number, string | null> = {};
  for (const r of vres.rows as { item_id: number; barcode: string; description: string | null; price: string; status: string; main: string | null; q: string }[]) {
    const id = Number(r.item_id);
    main[id] = r.main;
    (vars[id] ??= []).push({ barcode: r.barcode, description: r.description, price: r.price, status: r.status, stock: stock[id] === null ? null : r.q });
  }
  return NextResponse.json({ stock, vars, main });
}
