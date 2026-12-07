"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { stockAdjustmentLines, stockAdjustments, stockMovements, transferLines, transfers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { qtyStr } from "@/lib/amount";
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
  await db.batch(
    asBatch([
      db.insert(transfers).values({ id, docDate: d.docDate, fromWarehouseId: d.warehouseId, toWarehouseId: to, note: d.note, createdBy: user.id }),
      db.insert(transferLines).values(d.lines.map((l) => ({ transferId: id, itemId: l.itemId, qty: l.qty }))),
      db.insert(stockMovements).values([
        ...d.lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: d.warehouseId,
          qty: qtyStr(-l.qtyMilli),
          unitCost: l.itemCost,
          refType: "transfer",
          refId: id,
          docDate: d.docDate,
        })),
        ...d.lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: to,
          qty: l.qty,
          unitCost: l.itemCost,
          refType: "transfer",
          refId: id,
          docDate: d.docDate,
        })),
      ]),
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
  await db.batch(
    asBatch([
      db.insert(stockAdjustments).values({ id, docDate: d.docDate, warehouseId: d.warehouseId, note: d.note, createdBy: user.id }),
      db.insert(stockAdjustmentLines).values(d.lines.map((l) => ({ adjustmentId: id, itemId: l.itemId, qty: l.qty, unitCost: l.unitPrice }))),
      db.insert(stockMovements).values(
        d.lines.map((l) => ({
          itemId: l.itemId,
          warehouseId: d.warehouseId,
          qty: l.qty,
          unitCost: l.unitPrice,
          refType: "adjust",
          refId: id,
          docDate: d.docDate,
        })),
      ),
    ]),
  );
  revalidatePath("/inventory");
  redirect(`/inventory/adjustments/${id}?ok=saved`);
}
