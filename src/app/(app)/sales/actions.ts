"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { saleLines, saleReturnLines, saleReturns, sales, stockMovements } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney } from "@/lib/amount";
import { saleChargeLeft } from "@/lib/sale-return";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { canUseWarehouse, nextIds } from "@/lib/docs";
import { docMsg, parseDocPayload, type ParsedDoc } from "@/lib/doc-input";
import { asBatch, parseReturnPayload, partyExists, returnedSoFar } from "@/lib/doc-actions";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";

const M = {
  customer: { bn: "কাস্টমার পাওয়া যায়নি বা নিষ্ক্রিয়", en: "Customer not found or inactive" },
  notFound: { bn: "ইনভয়েস পাওয়া যায়নি", en: "Invoice not found" },
  voided: { bn: "বাতিল ইনভয়েস পরিবর্তন করা যায় না", en: "A voided invoice cannot be changed" },
  hasReturns: {
    bn: "এই ইনভয়েসে ফেরত আছে — পরিবর্তন বা বাতিল করা যাবে না",
    en: "This invoice has returns — it cannot be modified or voided",
  },
};

async function lineAndStockOps(saleId: number, d: ParsedDoc): Promise<BatchItem<"pg">[]> {
  const ops: BatchItem<"pg">[] = [
    db.insert(saleLines).values(
      d.lines.map((l) => ({
        saleId,
        itemId: l.itemId,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discount: l.discount,
        lineTotal: l.lineTotal,
        unitCost: l.itemCost,
        priceTier: l.priceTier,
        remarks: l.remarks,
      })),
    ),
  ];
  // প্যাকেজ হলে উপাদানগুলোর স্টক কমে, সার্ভিসের স্টক নেই
  const stock = await expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.itemCost })));
  const rows = movementRows(stock, d.warehouseId, -1, "sale", saleId, d.docDate);
  if (rows.length) ops.push(db.insert(stockMovements).values(rows));
  return ops;
}

export async function createSale(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.create");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "sale", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  if (!(await canUseWarehouse(user, d.warehouseId))) return { error: docMsg("whAccess", lang) };
  if (!(await partyExists("customer", d.partyId))) return { error: M.customer[lang] };

  const [id] = await nextIds("sales");
  await db.batch(
    asBatch([
      db.insert(sales).values({
        id,
        docDate: d.docDate,
        warehouseId: d.warehouseId,
        customerId: d.partyId,
        subtotal: d.subtotal,
        discount: d.discount,
        serviceCharge: d.serviceCharge,
        total: d.total,
        paid: d.paid,
        paymentMethod: d.paymentMethod,
        note: d.note,
        createdBy: user.id,
      }),
      ...(await lineAndStockOps(id, d)),
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${id}?ok=saved`);
}

async function loadEditable(id: number, lang: "bn" | "en") {
  const [s] = await db.select().from(sales).where(eq(sales.id, id));
  if (!s) return { error: M.notFound[lang] };
  if (s.status !== "posted") return { error: M.voided[lang] };
  const [r] = await db.select({ id: saleReturns.id }).from(saleReturns).where(eq(saleReturns.saleId, id)).limit(1);
  if (r) return { error: M.hasReturns[lang] };
  return { sale: s };
}

/** Sale Modify — পুরনো লাইন ও স্টক মুছে নতুন করে লেখা, সব এক ট্রানজেকশনে */
export async function updateSale(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.modify");
  const { lang } = await getT();
  const cur = await loadEditable(id, lang);
  if ("error" in cur) return { error: cur.error };
  if (!(await canUseWarehouse(user, cur.sale.warehouseId))) return { error: docMsg("whAccess", lang) };

  const parsed = await parseDocPayload(fd, "sale", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  if (!(await canUseWarehouse(user, d.warehouseId))) return { error: docMsg("whAccess", lang) };
  if (!(await partyExists("customer", d.partyId))) return { error: M.customer[lang] };

  await db.batch(
    asBatch([
      db
        .update(sales)
        .set({
          docDate: d.docDate,
          warehouseId: d.warehouseId,
          customerId: d.partyId,
          subtotal: d.subtotal,
          discount: d.discount,
          serviceCharge: d.serviceCharge,
          total: d.total,
          paid: d.paid,
          paymentMethod: d.paymentMethod,
          note: d.note,
          updatedAt: new Date(),
        })
        .where(eq(sales.id, id)),
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "sale"), eq(stockMovements.refId, id))),
      db.delete(saleLines).where(eq(saleLines.saleId, id)),
      ...(await lineAndStockOps(id, d)),
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${id}?ok=saved`);
}

/** ইনভয়েস বাতিল — স্টক ফেরত আসে, রেকর্ড থেকে যায় */
export async function voidSale(id: number) {
  const user = await requirePerm("sales.modify");
  const { lang } = await getT();
  const cur = await loadEditable(id, lang);
  if ("error" in cur) redirect(`/sales/${id}?err=locked`);
  if (!(await canUseWarehouse(user, cur.sale.warehouseId))) redirect(`/sales/${id}?err=wh`);

  await db.batch(
    asBatch([
      db.update(sales).set({ status: "void", updatedAt: new Date() }).where(eq(sales.id, id)),
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "sale"), eq(stockMovements.refId, id))),
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${id}?ok=voided`);
}

export async function createSaleReturn(saleId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.return");
  const { lang } = await getT();
  const [s] = await db.select().from(sales).where(eq(sales.id, saleId));
  if (!s) return { error: M.notFound[lang] };
  if (s.status !== "posted") return { error: M.voided[lang] };
  if (!(await canUseWarehouse(user, s.warehouseId))) return { error: docMsg("whAccess", lang) };

  const lines = await db.select().from(saleLines).where(eq(saleLines.saleId, saleId)).orderBy(saleLines.id);
  const returned = await returnedSoFar("sale_return_lines", lines.map((l) => l.id));
  // ফেরতের দাম বইয়ের অংশ থেকে (সার্ভিস চার্জ বাদে); চার্জ আলাদা করে ফেরত দেওয়া যায়
  const goods = moneyStr(parseMoney(s.total)! - parseMoney(s.serviceCharge)!);
  const chargeLeft = await saleChargeLeft(saleId, s.serviceCharge);
  const parsed = parseReturnPayload(fd, lang, { lines, subtotal: s.subtotal, total: goods }, returned, chargeLeft);
  if ("error" in parsed) return parsed;
  const r = parsed.ret;

  const [rid] = await nextIds("sale_returns");
  const retRows = movementRows(
    await expandStock(r.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.unitCost }))),
    s.warehouseId,
    1,
    "sale_return",
    rid,
    r.docDate,
  );
  const retStock: BatchItem<"pg">[] = retRows.length ? [db.insert(stockMovements).values(retRows)] : [];
  await db.batch(
    asBatch([
      db.insert(saleReturns).values({
        id: rid,
        saleId,
        docDate: r.docDate,
        warehouseId: s.warehouseId,
        note: r.note,
        total: r.total,
        refunded: r.refunded,
        chargeRefund: r.chargeRefund,
        createdBy: user.id,
      }),
      db.insert(saleReturnLines).values(
        r.lines.map((l) => ({ returnId: rid, saleLineId: l.sourceLineId, itemId: l.itemId, qty: l.qty, amount: l.amount })),
      ),
      ...retStock,
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${saleId}?ok=returned`);
}
