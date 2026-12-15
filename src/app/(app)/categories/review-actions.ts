"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";

/** রিভিউ অনুমোদন / লুকানো / মোছা / দোকানের উত্তর */
export async function setReviewStatus(id: number, status: "approved" | "hidden" | "pending") {
  await requirePerm("item-categories.edit");
  await db.execute(sql`update product_reviews set status = ${status}, approved_at = case when ${status}::text = 'approved' then coalesce(approved_at, now()) else approved_at end where id = ${id}`);
  revalidatePath("/categories/reviews");
}

export async function deleteReview(id: number) {
  await requirePerm("item-categories.delete");
  await db.execute(sql`delete from product_reviews where id = ${id}`);
  revalidatePath("/categories/reviews");
}

export async function replyReview(id: number, fd: FormData) {
  await requirePerm("item-categories.edit");
  const reply = String(fd.get("reply") ?? "").trim().slice(0, 1000) || null;
  await db.execute(sql`update product_reviews set reply = ${reply} where id = ${id}`);
  revalidatePath("/categories/reviews");
}
