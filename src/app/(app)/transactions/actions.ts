"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { manualJournals, purchaseReturns, purchases, saleReturns, sales, stockAdjustments, stockMovements, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { asBatch } from "@/lib/doc-actions";
import { canUseWarehouse } from "@/lib/docs";

/**
 * লেনদেন মুছে ফেলা (শুধু "লেনদেন — এডিট / মুছে ফেলা" অনুমতি থাকলে)।
 * বিক্রয়/ক্রয়/ভাউচার/জার্নাল: বাতিল (রেকর্ড থাকে, হিসাব ও স্টক থেকে উঠে যায়)।
 * ফেরত ও স্টক সমন্বয়: পুরোপুরি মুছে যায় (স্টক ও হিসাবসহ)।
 */
export async function deleteTransaction(fd: FormData) {
  const user = await requirePerm("transactions.manage");
  const refType = String(fd.get("refType") ?? "");
  const id = Number(fd.get("refId"));
  const back = String(fd.get("back") ?? "/transactions");
  const go = (q: string) => redirect(back + (back.includes("?") ? "&" : "?") + q);
  if (!Number.isInteger(id) || id <= 0) go("err=bad");

  const mv = (t: string) => db.delete(stockMovements).where(and(eq(stockMovements.refType, t), eq(stockMovements.refId, id)));

  switch (refType) {
    case "sale": {
      const [s] = await db.select().from(sales).where(eq(sales.id, id));
      if (!s || s.status !== "posted") go("err=gone");
      const [r] = await db.select({ id: saleReturns.id }).from(saleReturns).where(eq(saleReturns.saleId, id)).limit(1);
      if (r) go("err=returns");
      if (!(await canUseWarehouse(user, s!.warehouseId))) go("err=wh");
      await db.batch(asBatch([db.update(sales).set({ status: "void", updatedAt: new Date() }).where(eq(sales.id, id)), mv("sale")]));
      break;
    }
    case "purchase": {
      const [p] = await db.select().from(purchases).where(eq(purchases.id, id));
      if (!p || p.status !== "posted") go("err=gone");
      const [r] = await db.select({ id: purchaseReturns.id }).from(purchaseReturns).where(eq(purchaseReturns.purchaseId, id)).limit(1);
      if (r) go("err=returns");
      if (!(await canUseWarehouse(user, p!.warehouseId))) go("err=wh");
      await db.batch(asBatch([db.update(purchases).set({ status: "void", updatedAt: new Date() }).where(eq(purchases.id, id)), mv("purchase")]));
      break;
    }
    case "sale_return":
      await db.batch(asBatch([mv("sale_return"), db.delete(saleReturns).where(eq(saleReturns.id, id))]));
      break;
    case "purchase_return":
      await db.batch(asBatch([mv("purchase_return"), db.delete(purchaseReturns).where(eq(purchaseReturns.id, id))]));
      break;
    case "adjust":
      await db.batch(asBatch([mv("adjust"), db.delete(stockAdjustments).where(eq(stockAdjustments.id, id))]));
      break;
    case "voucher":
      await db.update(vouchers).set({ status: "void", updatedAt: new Date() }).where(eq(vouchers.id, id));
      break;
    case "manual":
      await db.update(manualJournals).set({ status: "void", updatedAt: new Date() }).where(eq(manualJournals.id, id));
      break;
    default:
      go("err=type");
  }
  for (const p of ["/transactions", "/sales", "/purchases", "/vouchers", "/inventory", "/dashboard"]) revalidatePath(p);
  go("ok=deleted");
}
