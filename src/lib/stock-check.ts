import { sql } from "drizzle-orm";
import { db } from "@/db";
import { qtyStr } from "./amount";
import { expandStock } from "./stock-expand";

export type Shortage = { itemId: number; name: string; have: string; need: string };

/**
 * ওয়্যারহাউসে যথেষ্ট স্টক আছে কিনা (প্যাকেজ হলে উপাদানগুলো, সার্ভিস বাদ)।
 * except: এডিটের সময় এই ডকুমেন্টের আগের মুভমেন্ট বাদ দিয়ে হিসাব।
 */
export async function stockShortages(
  lines: { itemId: number; qtyMilli: bigint }[],
  warehouseId: number,
  except?: { refType: string; refId: number },
): Promise<Shortage[]> {
  const moved = await expandStock(lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: "0" })));
  const need = new Map<number, bigint>();
  for (const m of moved) need.set(m.itemId, (need.get(m.itemId) ?? 0n) + m.qtyMilli);
  if (!need.size) return [];
  const res = await db.execute(sql`
    select i.id, i.name,
           coalesce((select sum(m.qty) from stock_movements m
                     where m.item_id = i.id and m.warehouse_id = ${warehouseId}
                     ${except ? sql`and not (m.ref_type = ${except.refType} and m.ref_id = ${except.refId})` : sql``}), 0)::text as q
    from items i where i.id in (${sql.join([...need.keys()].map((x) => sql`${x}`), sql`, `)})`);
  const out: Shortage[] = [];
  for (const r of res.rows as { id: number; name: string; q: string }[]) {
    const [int, frac = ""] = r.q.replace("-", "").split(".");
    const abs = BigInt(int || "0") * 1000n + BigInt((frac + "000").slice(0, 3));
    const have = r.q.startsWith("-") ? -abs : abs;
    const want = need.get(Number(r.id)) ?? 0n;
    if (have < want) out.push({ itemId: Number(r.id), name: r.name, have: qtyStr(have), need: qtyStr(want) });
  }
  return out;
}
