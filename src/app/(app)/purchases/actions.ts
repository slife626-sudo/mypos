"use server";

import { addAttachments, parseAttach } from "@/lib/attachments";
import { markRequestsPurchased } from "@/lib/purchase-requests";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { items, purchaseLines, purchaseReturnLines, purchaseReturns, purchases, stockMovements } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney, ratio } from "@/lib/amount";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { canUseWarehouse, nextIds } from "@/lib/docs";
import { docMsg, parseDocPayload, type ParsedDoc } from "@/lib/doc-input";
import { asBatch, parseReturnPayload, partyExists, returnedSoFar } from "@/lib/doc-actions";
import { getT } from "@/lib/i18n";
import { splitOps } from "@/lib/pay-split-server";
import { purchaseChargeLeft } from "@/lib/sale-return";
import type { ActionState } from "@/components/DocEditor";

const M = {
  supplier: { bn: "সাপ্লায়ার পাওয়া যায়নি বা নিষ্ক্রিয়", en: "Supplier not found or inactive" },
  notFound: { bn: "ক্রয় পাওয়া যায়নি বা বাতিল", en: "Purchase not found or voided" },
  hasReturns: { bn: "এই ক্রয়ে ফেরত আছে — এডিট বা বাতিল করা যাবে না", en: "This purchase has returns — it cannot be edited or voided" },
};

export async function createPurchase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("purchases.create");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "purchase", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  // যাচাই আর স্টকের হিসাব একসাথে (দ্রুত সেভ)
  const [whOk, partyOk, stock] = await Promise.all([canUseWarehouse(user, d.warehouseId), partyExists("supplier", d.partyId), purchaseStock(d)]);
  if (!whOk) return { error: docMsg("whAccess", lang) };
  if (!partyOk) return { error: M.supplier[lang] };

  const [id] = await nextIds("purchases");
  await db.batch(
    asBatch([
      db.insert(purchases).values({
        id,
        docDate: d.docDate,
        warehouseId: d.warehouseId,
        supplierId: d.partyId,
        supplierRef: d.supplierRef,
        subtotal: d.subtotal,
        discount: d.discount,
        serviceCharge: d.serviceCharge,
        total: d.total,
        paid: d.paid,
        paymentMethod: d.paymentMethod,
        note: d.note,
        createdBy: user.id,
      }),
      ...purchaseLineOps(id, d, stock),
      ...(await splitOps("purchases", id, d.paySplit)),
    ]),
  );
  // বিলের ছবি (হিসাবে কোনো প্রভাব নেই; না গেলেও ক্রয় সেভ থাকে)
  await addAttachments("purchase", id, parseAttach(fd.get("attach")), user.id).catch(() => {});
  // চাহিদা তালিকা থেকে এলে সেই সারিগুলো "কেনা হয়েছে"
  await markRequestsPurchased(fd.get("reqIds"), id);
  revalidatePath("/purchases");
  revalidatePath("/purchases/orders");
  redirect(`/purchases/${id}?ok=saved`);
}

/** ক্রয় এডিট — ফেরত না থাকলে; পুরনো লাইন ও স্টক মুছে নতুন করে, এক ট্রানজেকশনে */
export async function updatePurchase(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("purchases.create");
  const { lang } = await getT();
  const [[cur], [r], parsed] = await Promise.all([
    db.select().from(purchases).where(eq(purchases.id, id)),
    db.select({ id: purchaseReturns.id }).from(purchaseReturns).where(eq(purchaseReturns.purchaseId, id)).limit(1),
    parseDocPayload(fd, "purchase", lang),
  ]);
  if (!cur || cur.status !== "posted") return { error: M.notFound[lang] };
  if (r) return { error: M.hasReturns[lang] };
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  const [whOld, whOk, partyOk, stock] = await Promise.all([
    canUseWarehouse(user, cur.warehouseId),
    canUseWarehouse(user, d.warehouseId),
    partyExists("supplier", d.partyId),
    purchaseStock(d),
  ]);
  if (!whOld || !whOk) return { error: docMsg("whAccess", lang) };
  if (!partyOk) return { error: M.supplier[lang] };
  await db.batch(
    asBatch([
      db
        .update(purchases)
        .set({
          docDate: d.docDate,
          warehouseId: d.warehouseId,
          supplierId: d.partyId,
          supplierRef: d.supplierRef,
          subtotal: d.subtotal,
          discount: d.discount,
          serviceCharge: d.serviceCharge,
          total: d.total,
          paid: d.paid,
          paymentMethod: d.paymentMethod,
          note: d.note,
          updatedAt: new Date(),
        })
        .where(eq(purchases.id, id)),
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "purchase"), eq(stockMovements.refId, id))),
      db.delete(purchaseLines).where(eq(purchaseLines.purchaseId, id)),
      ...purchaseLineOps(id, d, stock),
      ...(await splitOps("purchases", id, d.paySplit)),
    ]),
  );
  revalidatePath("/purchases");
  revalidatePath("/transactions");
  redirect(`/purchases/${id}?ok=saved`);
}

/** প্রতি এককের আসল খরচ = লাইনের মোট ÷ পরিমাণ, তারপর ইনভয়েসের ছাড় অনুপাতে */
function unitCosts(d: ParsedDoc): string[] {
  const subtotal = parseMoney(d.subtotal)!;
  // ডেলিভারি/সার্ভিস চার্জ স্টকের দামে নয়, আলাদা খরচের খাতে
  const total = parseMoney(d.total)! - parseMoney(d.serviceCharge)!;
  return d.lines.map((l) => {
    const perUnit = ratio(l.lineTotalPaisa, 1000n, l.qtyMilli);
    return moneyStr(subtotal > 0n ? ratio(perUnit, total, subtotal) : perUnit);
  });
}

/** ক্রয়ের স্টক লাইন (প্যাকেজ হলে উপাদান) — যাচাইয়ের সাথে একসাথে আগেই বের করা */
function purchaseStock(d: ParsedDoc) {
  const unitCost = unitCosts(d);
  return expandStock(d.lines.map((l, i) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: unitCost[i], barcode: l.barcode })));
}

/** ক্রয়ের লাইন, স্টক ও আইটেমের ক্রয়মূল্য — নতুন ও এডিট দুই জায়গায় */
function purchaseLineOps(id: number, d: ParsedDoc, stock: Awaited<ReturnType<typeof purchaseStock>>): BatchItem<"pg">[] {
  const unitCost = unitCosts(d);

  const ops: BatchItem<"pg">[] = [
    db.insert(purchaseLines).values(
      d.lines.map((l) => ({
        purchaseId: id,
        itemId: l.itemId,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discount: l.discount,
        lineTotal: l.lineTotal,
        remarks: l.remarks,
        barcode: l.barcode,
      })),
    ),
  ];
  const inRows = movementRows(
    stock,
    d.warehouseId,
    1,
    "purchase",
    id,
    d.docDate,
  );
  if (inRows.length) ops.push(db.insert(stockMovements).values(inRows));
  // আইটেমের ক্রয়মূল্য সর্বশেষ কেনা দামে হালনাগাদ
  const latest = new Map<number, string>();
  d.lines.forEach((l, i) => latest.set(l.itemId, unitCost[i]));
  for (const [itemId, cost] of latest) {
    ops.push(db.update(items).set({ purchasePrice: cost, updatedAt: new Date() }).where(eq(items.id, itemId)));
  }

  return ops;
}

export async function createPurchaseReturn(purchaseId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("purchases.return");
  const { lang } = await getT();
  const [p] = await db.select().from(purchases).where(eq(purchases.id, purchaseId));
  if (!p) return { error: M.notFound[lang] };
  if (!(await canUseWarehouse(user, p.warehouseId))) return { error: docMsg("whAccess", lang) };

  const lines = await db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, purchaseId)).orderBy(purchaseLines.id);
  const returned = await returnedSoFar("purchase_return_lines", lines.map((l) => l.id));
  const goods = moneyStr(parseMoney(p.total)! - parseMoney(p.serviceCharge)!);
  const chargeLeft = await purchaseChargeLeft(purchaseId, p.serviceCharge);
  const parsed = parseReturnPayload(fd, lang, { lines, subtotal: p.subtotal, total: goods }, returned, chargeLeft);
  if ("error" in parsed) return parsed;
  const r = parsed.ret;

  const [rid] = await nextIds("purchase_returns");
  const outRows = movementRows(
    await expandStock(
      r.lines.map((l) => ({
        itemId: l.itemId,
        qtyMilli: l.qtyMilli,
        unitCost: moneyStr(l.qtyMilli > 0n ? ratio(parseMoney(l.amount)!, 1000n, l.qtyMilli) : 0n),
        barcode: l.barcode,
      })),
    ),
    p.warehouseId,
    -1,
    "purchase_return",
    rid,
    r.docDate,
  );
  const outStock: BatchItem<"pg">[] = outRows.length ? [db.insert(stockMovements).values(outRows)] : [];
  await db.batch(
    asBatch([
      db.insert(purchaseReturns).values({
        id: rid,
        purchaseId,
        docDate: r.docDate,
        warehouseId: p.warehouseId,
        note: r.note,
        total: r.total,
        refunded: r.refunded,
        chargeRefund: r.chargeRefund,
        createdBy: user.id,
      }),
      db.insert(purchaseReturnLines).values(
        r.lines.map((l) => ({ returnId: rid, purchaseLineId: l.sourceLineId, itemId: l.itemId, qty: l.qty, amount: l.amount })),
      ),
      ...outStock,
    ]),
  );
  revalidatePath("/purchases");
  redirect(`/purchases/${purchaseId}?ok=returned`);
}
