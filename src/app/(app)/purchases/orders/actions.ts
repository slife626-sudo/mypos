"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { items, purchaseRequests } from "@/db/schema";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { parseQty, qtyStr } from "@/lib/amount";
import { canUseWarehouse } from "@/lib/docs";

type Res = { ok: true } | { ok: false; error: string };
const CAN = ["purchases.view", "purchases.create", "sales.create", "inventory.view", "transfers.manage"];

async function guard(): Promise<CurrentUser | null> {
  const u = await requireUser();
  return CAN.some((p) => u.perms.has(p)) ? u : null;
}

/** চাহিদা তালিকায় বই যোগ — একই ওয়্যারহাউসের একই বই আগে থেকে থাকলে পরিমাণ যোগ হয় */
export async function addRequest(input: { itemId: number; qty: string; warehouseId: number; note?: string }): Promise<Res> {
  const user = await guard();
  if (!user) return { ok: false, error: "অনুমতি নেই" };
  const itemId = Number(input.itemId);
  const wh = Number(input.warehouseId);
  const q = parseQty(input.qty);
  if (!Number.isInteger(itemId) || itemId <= 0) return { ok: false, error: "বই বাছুন" };
  if (q === null || q <= 0n) return { ok: false, error: "সঠিক পরিমাণ দিন" };
  if (!Number.isInteger(wh) || wh <= 0 || !(await canUseWarehouse(user, wh))) return { ok: false, error: "এই ওয়্যারহাউসে আপনার অনুমতি নেই" };
  const [it] = await db.select({ id: items.id }).from(items).where(eq(items.id, itemId));
  if (!it) return { ok: false, error: "বই পাওয়া যায়নি" };
  const note = String(input.note ?? "").trim().slice(0, 300) || null;
  const [cur] = await db
    .select()
    .from(purchaseRequests)
    .where(and(eq(purchaseRequests.itemId, itemId), eq(purchaseRequests.warehouseId, wh), eq(purchaseRequests.status, "open")))
    .limit(1);
  if (cur) {
    const total = (parseQty(cur.qty) ?? 0n) + q;
    await db
      .update(purchaseRequests)
      .set({ qty: qtyStr(total), note: note ? [cur.note, note].filter(Boolean).join(" | ").slice(0, 300) : cur.note, updatedAt: new Date() })
      .where(eq(purchaseRequests.id, cur.id));
  } else {
    await db.insert(purchaseRequests).values({ itemId, qty: qtyStr(q), warehouseId: wh, note, requestedBy: user.id });
  }
  revalidatePath("/purchases/orders");
  return { ok: true };
}

export async function setRequestQty(id: number, qty: string): Promise<Res> {
  const user = await guard();
  if (!user) return { ok: false, error: "অনুমতি নেই" };
  const q = parseQty(qty);
  if (q === null || q <= 0n) return { ok: false, error: "সঠিক পরিমাণ দিন" };
  await db
    .update(purchaseRequests)
    .set({ qty: qtyStr(q), updatedAt: new Date() })
    .where(and(eq(purchaseRequests.id, Number(id)), eq(purchaseRequests.status, "open")));
  revalidatePath("/purchases/orders");
  return { ok: true };
}

/** তালিকা থেকে বাদ (বাতিল হিসেবে থাকে) */
export async function cancelRequests(ids: number[]): Promise<Res> {
  const user = await guard();
  if (!user) return { ok: false, error: "অনুমতি নেই" };
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000);
  if (!list.length) return { ok: true };
  await db
    .update(purchaseRequests)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(inArray(purchaseRequests.id, list), eq(purchaseRequests.status, "open")));
  revalidatePath("/purchases/orders");
  return { ok: true };
}

