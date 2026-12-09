import { sql } from "drizzle-orm";
import { db } from "@/db";
import { qtyStr } from "./amount";
import { expandStock } from "./stock-expand";

export type Shortage = { itemId: number; name: string; have: string; need: string };

/**
 * ওয়্যারহাউসে যথেষ্ট স্টক আছে কিনা (প্যাকেজ হলে উপাদানগুলো, সার্ভিস বাদ)।
 * বারকোড ধরে আলাদা হিসাব — একই বইয়ের এক বারকোডের স্টক দিয়ে আরেকটা বিক্রি হয় না।
 * except: এডিটের সময় এই ডকুমেন্টের আগের মুভমেন্ট বাদ দিয়ে হিসাব।
 */
export async function stockShortages(
  lines: { itemId: number; qtyMilli: bigint; barcode?: string | null }[],
  warehouseId: number,
  except?: { refType: string; refId: number },
): Promise<Shortage[]> {
  const moved = await expandStock(lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: "0", barcode: l.barcode })));
  const key = (id: number, b: string | null | undefined) => `${id}|${b ?? ""}`;
  const need = new Map<string, { itemId: number; barcode: string | null; q: bigint }>();
  for (const m of moved) {
    const k = key(m.itemId, m.barcode);
    const cur = need.get(k) ?? { itemId: m.itemId, barcode: m.barcode ?? null, q: 0n };
    cur.q += m.qtyMilli;
    need.set(k, cur);
  }
  if (!need.size) return [];
  const pairs = [...need.values()];
  const res = await db.execute(sql`
    with want(item_id, barcode) as (values ${sql.join(
      pairs.map((p) => sql`(${p.itemId}::int, ${p.barcode}::varchar)`),
      sql`, `,
    )})
    select w.item_id as id, w.barcode, i.name,
           (select v.description from item_variants v where v.item_id = w.item_id and v.barcode = w.barcode limit 1) as descr,
           (select count(*) from item_variants v where v.item_id = w.item_id) > 1 as multi,
           coalesce((select sum(m.qty) from stock_movements m
                     where m.item_id = w.item_id and m.warehouse_id = ${warehouseId}
                       and m.barcode is not distinct from w.barcode
                     ${except ? sql`and not (m.ref_type = ${except.refType} and m.ref_id = ${except.refId})` : sql``}), 0)::text as q
    from want w join items i on i.id = w.item_id`);
  const out: Shortage[] = [];
  for (const r of res.rows as { id: number; barcode: string | null; name: string; descr: string | null; multi: boolean; q: string }[]) {
    const [int, frac = ""] = r.q.replace("-", "").split(".");
    const abs = BigInt(int || "0") * 1000n + BigInt((frac + "000").slice(0, 3));
    const have = r.q.startsWith("-") ? -abs : abs;
    const want = need.get(key(Number(r.id), r.barcode))?.q ?? 0n;
    // একাধিক বারকোডের বইয়ে কোনটার স্টক কম — বিবরণ, না থাকলে বারকোড
    const tag = r.multi ? r.descr?.trim() || r.barcode : null;
    if (have < want) out.push({ itemId: Number(r.id), name: tag ? `${r.name} — ${tag}` : r.name, have: qtyStr(have), need: qtyStr(want) });
  }
  return out;
}
