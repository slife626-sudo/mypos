"use server";

import { checkPayMethod } from "@/lib/pay-methods";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { items, purchaseLines, purchaseReturnLines, purchaseReturns, purchases, stockMovements } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney, parseQty, qtyStr, ratio } from "@/lib/amount";
import { asBatch, returnedSoFar } from "@/lib/doc-actions";
import { canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { purchaseChargeLeft } from "@/lib/sale-return";
import { expandStock, movementRows } from "@/lib/stock-expand";
import type { ActionState } from "@/components/DocEditor";

const M = {
  bad: { bn: "ফর্মের তথ্য পড়া যায়নি", en: "Could not read the form" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  none: { bn: "অন্তত একটা বইয়ের ফেরত পরিমাণ দিন", en: "Enter a return quantity for at least one item" },
  line: { bn: "একটা লাইন এই সাপ্লায়ারের নয় বা ক্রয় বাতিল", en: "A line does not belong to this supplier or the purchase is void" },
  qty: { bn: "{x}: ফেরতের পরিমাণ কেনা বাকি পরিমাণের বেশি", en: "{x}: return quantity exceeds what remains" },
  stock: { bn: "\"{x}\" স্টকে যত আছে তার বেশি ফেরত দেওয়া যাবে না", en: "\"{x}\": cannot return more than the stock on hand" },
  wh: { bn: "এই ওয়্যারহাউসের ক্রয়ে ফেরত দেওয়ার অনুমতি নেই", en: "Not allowed for this warehouse" },
  refund: { bn: "নগদ ফেরত ০ থেকে ফেরতের মোটের মধ্যে হতে হবে", en: "Cash refund must be between 0 and the return total" },
};

type Row = { l: typeof purchaseLines.$inferSelect; p: typeof purchases.$inferSelect };

/**
 * সাপ্লায়ার ধরে ফেরত: কয়েকটা ক্রয়ের লাইন থেকে একসাথে (সবচেয়ে পুরনো আগে)।
 * প্রতিটা ক্রয়ের জন্য আলাদা ফেরত রেকর্ড (একই batch_id), দাম সেই ক্রয়ের ছাড়-বাদ কেনা দামে।
 */
export async function createSupplierReturn(supplierId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("purchases.return");
  const { lang } = await getT();
  let pl: { docDate?: unknown; note?: unknown; method?: unknown; refunded?: unknown; lines?: { lineId: unknown; qty: unknown }[]; charges?: unknown[] };
  try {
    pl = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: M.bad[lang] };
  }
  if (!isDate(pl.docDate)) return { error: M.date[lang] };
  const docDate = pl.docDate as string;

  const want = new Map<number, bigint>();
  for (const l of Array.isArray(pl.lines) ? pl.lines : []) {
    const q = parseQty(l.qty);
    const id = Number(l.lineId);
    if (q && q > 0n && Number.isInteger(id) && id > 0) want.set(id, q);
  }
  if (!want.size) return { error: M.none[lang] };
  const chargeIds = new Set((Array.isArray(pl.charges) ? pl.charges : []).map(Number));

  const rows: Row[] = await db
    .select({ l: purchaseLines, p: purchases })
    .from(purchaseLines)
    .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .where(and(inArray(purchaseLines.id, [...want.keys()]), eq(purchases.supplierId, supplierId), eq(purchases.status, "posted")));
  if (rows.length !== want.size) return { error: M.line[lang] };
  const returned = await returnedSoFar("purchase_return_lines", rows.map((r) => r.l.id));

  type G = { p: Row["p"]; lines: { l: Row["l"]; q: bigint; amount: bigint }[]; total: bigint; refunded: bigint; charge: bigint };
  const groups = new Map<number, G>();
  for (const { l, p } of rows.sort((a, b) => a.p.docDate.localeCompare(b.p.docDate) || a.p.id - b.p.id || a.l.id - b.l.id)) {
    const q = want.get(l.id)!;
    const bought = parseQty(l.qty)!;
    if (q > bought - (returned.get(l.id) ?? 0n)) return { error: M.qty[lang].replace("{x}", `P-${String(p.id).padStart(6, "0")}`) };
    const subtotal = parseMoney(p.subtotal)!;
    const lineAmt = ratio(parseMoney(l.lineTotal)!, q, bought);
    const goods = parseMoney(p.total)! - parseMoney(p.serviceCharge)!;
    const amount = subtotal > 0n ? ratio(lineAmt, goods, subtotal) : lineAmt;
    const g = groups.get(p.id) ?? { p, lines: [], total: 0n, refunded: 0n, charge: 0n };
    g.lines.push({ l, q, amount });
    g.total += amount;
    groups.set(p.id, g);
  }
  const plan = [...groups.values()];
  // ডেলিভারি/সার্ভিস চার্জ ফেরত (বুকিংয়ের আগে বাতিল হলে)
  for (const g of plan) {
    if (chargeIds.has(g.p.id)) {
      g.charge = await purchaseChargeLeft(g.p.id, g.p.serviceCharge);
      g.total += g.charge;
    }
  }
  for (const g of plan) if (!(await canUseWarehouse(user, g.p.warehouseId))) return { error: M.wh[lang] };

  // স্টক বের হওয়ার সারি ও স্টক যাচাই (ওয়্যারহাউস ধরে)
  const ids = await nextIds("purchase_returns", plan.length);
  const moves: ReturnType<typeof movementRows>[] = [];
  const need = new Map<string, bigint>();
  for (let i = 0; i < plan.length; i++) {
    const g = plan[i];
    const mv = movementRows(
      await expandStock(g.lines.map((y) => ({ itemId: y.l.itemId, qtyMilli: y.q, unitCost: moneyStr(ratio(y.amount, 1000n, y.q)), barcode: y.l.barcode }))),
      g.p.warehouseId,
      -1,
      "purchase_return",
      ids[i],
      docDate,
    );
    moves.push(mv);
    for (const m of mv) {
      const k = `${m.itemId}:${m.warehouseId}:${m.barcode ?? ""}`;
      need.set(k, (need.get(k) ?? 0n) - parseQty(m.qty)!);
    }
  }
  if (need.size) {
    // বারকোড ধরে আলাদা স্টক
    const pairs = [...need.keys()].map((k) => {
      const [a, b, ...c] = k.split(":");
      return { item: Number(a), wh: Number(b), bc: c.join(":") };
    });
    const res = await db.execute(sql`
      select sm.item_id, sm.warehouse_id, coalesce(sm.barcode, '') as bc, coalesce(sum(sm.qty), 0)::text as q, i.name
      from stock_movements sm join items i on i.id = sm.item_id
      where (sm.item_id, sm.warehouse_id, coalesce(sm.barcode, '')) in (${sql.join(pairs.map((x) => sql`(${x.item}::int, ${x.wh}::int, ${x.bc}::varchar)`), sql`, `)})
      group by sm.item_id, sm.warehouse_id, coalesce(sm.barcode, ''), i.name`);
    const have = new Map(
      (res.rows as { item_id: number; warehouse_id: number; bc: string; q: string; name: string }[]).map((r) => [`${r.item_id}:${r.warehouse_id}:${r.bc}`, { q: parseQty(r.q) ?? 0n, name: r.name }]),
    );
    for (const [k, q] of need) {
      const h = have.get(k);
      if (!h || h.q < q) {
        const name = h?.name ?? (await db.select({ n: items.name }).from(items).where(eq(items.id, Number(k.split(":")[0]))))[0]?.n ?? "";
        return { error: M.stock[lang].replace("{x}", name) };
      }
    }
  }

  const grand = plan.reduce((a, x) => a + x.total, 0n);
  let refund = parseMoney(pl.refunded ?? "0");
  if (refund !== null && refund > grand && refund - grand <= 5n) refund = grand;
  if (refund === null || refund < 0n || refund > grand) return { error: M.refund[lang] };
  let left = refund;
  for (const x of plan) {
    x.refunded = left > x.total ? x.total : left;
    left -= x.refunded;
  }
  const method = await checkPayMethod(pl.method ?? "cash");
  if (!method) return { error: lang === "bn" ? "পেমেন্ট মাধ্যমটি (নগদ/ব্যাংক খাত) আর সক্রিয় নেই — অন্যটা বাছুন" : "Payment account is no longer active" };
  const note = String(pl.note ?? "").trim().slice(0, 2000) || null;

  const batchId = ids[0];
  const ops: BatchItem<"pg">[] = [];
  plan.forEach((g, i) => {
    const rid = ids[i];
    ops.push(
      db.insert(purchaseReturns).values({
        id: rid,
        purchaseId: g.p.id,
        docDate,
        warehouseId: g.p.warehouseId,
        note,
        total: moneyStr(g.total),
        refunded: moneyStr(g.refunded),
        chargeRefund: moneyStr(g.charge),
        refundMethod: method,
        batchId,
        createdBy: user.id,
      }),
      db.insert(purchaseReturnLines).values(g.lines.map((y) => ({ returnId: rid, purchaseLineId: y.l.id, itemId: y.l.itemId, qty: qtyStr(y.q), amount: moneyStr(y.amount) }))),
    );
    if (moves[i].length) ops.push(db.insert(stockMovements).values(moves[i]));
  });
  await db.batch(asBatch(ops));
  for (const r of ["/purchases", "/purchases/returns", "/transactions", "/inventory", "/dashboard"]) revalidatePath(r);
  redirect(`/purchases/returns?batch=${batchId}&ok=returned`);
}
