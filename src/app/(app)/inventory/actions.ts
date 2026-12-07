"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { stockAdjustmentLines, stockAdjustments, stockMovements, transferLines, transfers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import type { BatchItem } from "drizzle-orm/batch";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { canUseWarehouse, nextIds } from "@/lib/docs";
import { docMsg, parseDocPayload } from "@/lib/doc-input";
import { asBatch } from "@/lib/doc-actions";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";

export async function createTransfer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("transfers.manage");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "transfer", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  const to = d.toWarehouseId!;
  if (!(await canUseWarehouse(user, d.warehouseId)) || !(await canUseWarehouse(user, to))) {
    return { error: docMsg("whAccess", lang) };
  }

  const [id] = await nextIds("transfers");
  const moved = await expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.itemCost })));
  const tRows = [
    ...movementRows(moved, d.warehouseId, -1, "transfer", id, d.docDate),
    ...movementRows(moved, to, 1, "transfer", id, d.docDate),
  ];
  const tStock: BatchItem<"pg">[] = tRows.length ? [db.insert(stockMovements).values(tRows)] : [];
  await db.batch(
    asBatch([
      db.insert(transfers).values({ id, docDate: d.docDate, fromWarehouseId: d.warehouseId, toWarehouseId: to, note: d.note, createdBy: user.id }),
      db.insert(transferLines).values(d.lines.map((l) => ({ transferId: id, itemId: l.itemId, qty: l.qty }))),
      ...tStock,
    ]),
  );
  revalidatePath("/transfers");
  redirect(`/transfers/${id}?ok=saved`);
}

/** ওপেনিং স্টক / গণনার পর সমন্বয় — পরিমাণ + বা − */
export async function createAdjustment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("inventory.adjust");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "adjust", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  if (!(await canUseWarehouse(user, d.warehouseId))) return { error: docMsg("whAccess", lang) };

  const [id] = await nextIds("stock_adjustments");
  // সমন্বয়ে পরিমাণ + বা − হতে পারে, তাই চিহ্নসহ রাখা হয় (sign = 1)
  const aRows = movementRows(
    await expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.unitPrice }))),
    d.warehouseId,
    1,
    "adjust",
    id,
    d.docDate,
  );
  const aStock: BatchItem<"pg">[] = aRows.length ? [db.insert(stockMovements).values(aRows)] : [];
  await db.batch(
    asBatch([
      db.insert(stockAdjustments).values({ id, docDate: d.docDate, warehouseId: d.warehouseId, kind: d.adjustKind, note: d.note, createdBy: user.id }),
      db.insert(stockAdjustmentLines).values(d.lines.map((l) => ({ adjustmentId: id, itemId: l.itemId, qty: l.qty, unitCost: l.unitPrice }))),
      ...aStock,
    ]),
  );
  revalidatePath("/inventory");
  redirect(`/inventory/adjustments/${id}?ok=saved`);
}
