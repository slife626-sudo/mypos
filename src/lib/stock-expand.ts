import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { items } from "@/db/schema";
import { qtyStr } from "./amount";

export type StockLine = { itemId: number; qtyMilli: bigint; unitCost: string };

/**
 * স্টক মুভমেন্টে কোন আইটেম কত লিখতে হবে:
 * - সার্ভিস (Type = Service): স্টক নেই, বাদ
 * - প্যাকেজ (বান্ডেল): প্যাকেজের বদলে উপাদান আইটেমগুলো (Qty × উপাদানের পরিমাণ)
 * - বাকিগুলো যেমন আছে
 */
export async function expandStock(lines: StockLine[]): Promise<StockLine[]> {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  if (!ids.length) return [];
  const info = await db
    .select({ id: items.id, isPackage: items.isPackage, itemType: items.itemType })
    .from(items)
    .where(inArray(items.id, ids));
  const byId = new Map(info.map((i) => [i.id, i]));
  const pkgIds = info.filter((i) => i.isPackage).map((i) => i.id);

  const comps = new Map<number, { componentId: number; qtyMilli: bigint; cost: string }[]>();
  if (pkgIds.length) {
    const res = await db.execute(sql`
      select pc.package_id, pc.component_id, pc.qty::text as qty, c.purchase_price::text as cost, c.item_type
      from package_components pc join items c on c.id = pc.component_id
      where pc.package_id in (${sql.join(pkgIds.map((id) => sql`${id}`), sql`, `)})`);
    for (const r of res.rows as { package_id: number; component_id: number; qty: string; cost: string; item_type: string }[]) {
      if (r.item_type === "service") continue;
      const [int, frac = ""] = r.qty.split(".");
      const qm = BigInt(int) * 1000n + BigInt((frac + "000").slice(0, 3));
      const list = comps.get(Number(r.package_id)) ?? [];
      list.push({ componentId: Number(r.component_id), qtyMilli: qm, cost: r.cost });
      comps.set(Number(r.package_id), list);
    }
  }

  const out: StockLine[] = [];
  for (const l of lines) {
    const it = byId.get(l.itemId);
    if (!it || it.itemType === "service") continue;
    if (it.isPackage) {
      for (const c of comps.get(l.itemId) ?? []) {
        out.push({ itemId: c.componentId, qtyMilli: (l.qtyMilli * c.qtyMilli) / 1000n, unitCost: c.cost });
      }
    } else out.push(l);
  }
  return out;
}

/** stock_movements-এ বসানোর মতো সারি */
export function movementRows(
  lines: StockLine[],
  warehouseId: number,
  sign: 1 | -1,
  refType: string,
  refId: number,
  docDate: string,
) {
  return lines
    .filter((l) => l.qtyMilli !== 0n)
    .map((l) => ({
      itemId: l.itemId,
      warehouseId,
      qty: qtyStr(sign === 1 ? l.qtyMilli : -l.qtyMilli),
      unitCost: l.unitCost,
      refType,
      refId,
      docDate,
    }));
}
