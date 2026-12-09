import { sql, type SQL } from "drizzle-orm";

/**
 * আইটেম খোঁজা/লোডের SQL-এর স্টক অংশ (alias i = items)।
 * একাধিক বারকোড (ভেরিয়েন্ট) থাকলে স্টক বারকোড ধরে, সাথে variants তালিকা (প্রতিটার স্টকসহ);
 * না থাকলে আগের মতো বইয়ের মোট স্টক।
 */
export function hitStockCols(wh: number, barcodeExpr: SQL) {
  const multi = sql`(select count(*) from item_variants vv where vv.item_id = i.id) > 1`;
  return sql`
    case when i.is_package or i.item_type = 'service' then null
         when ${multi} then coalesce((select sum(m.qty) from stock_movements m
                                      where m.item_id = i.id and m.warehouse_id = ${wh} and m.barcode = ${barcodeExpr}), 0)::text
         else coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${wh}), 0)::text end as stock,
    case when ${multi} then (
      select json_agg(json_build_object(
               'barcode', v2.barcode, 'description', v2.description, 'price', v2.price::text, 'status', v2.status,
               'stock', case when i.is_package or i.item_type = 'service' then null
                             else coalesce((select sum(m.qty) from stock_movements m
                                            where m.item_id = i.id and m.warehouse_id = ${wh} and m.barcode = v2.barcode), 0)::text end)
             order by v2.id)
      from item_variants v2 where v2.item_id = i.id) end as variants`;
}
