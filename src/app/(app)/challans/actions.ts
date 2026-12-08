"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { sales } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse } from "@/lib/docs";
import { readShipForm } from "@/lib/shipping";

/** সেভ করা বিক্রয়ের প্রাপক / প্রেরক বদলানো — হিসাব বা স্টকে কোনো প্রভাব নেই */
export async function updateShipping(id: number, _prev: { error?: string } | null, fd: FormData): Promise<{ error?: string } | null> {
  const user = await requireUser();
  if (!user.perms.has("sales.create") && !user.perms.has("sales.modify")) return { error: "অনুমতি নেই" };
  const [s] = await db.select({ status: sales.status, warehouseId: sales.warehouseId }).from(sales).where(eq(sales.id, id));
  if (!s) return { error: "ইনভয়েস পাওয়া যায়নি" };
  if (s.status !== "posted") return { error: "বাতিল ইনভয়েস বদলানো যায় না" };
  if (!(await canUseWarehouse(user, s.warehouseId))) return { error: "এই ওয়্যারহাউসের অনুমতি নেই" };
  await db.update(sales).set(readShipForm(fd)).where(eq(sales.id, id));
  revalidatePath("/challans");
  revalidatePath(`/sales/${id}`);
  redirect(`/challans/${id}?ok=1`);
}
