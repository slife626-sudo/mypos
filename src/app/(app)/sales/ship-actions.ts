"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";

/** কুরিয়ার পপআপে "কাস্টমারের ঠিকানাতেই" দেখানোর জন্য */
export async function customerBrief(
  id: number,
): Promise<{ name: string; phone: string; address: string } | null> {
  await requirePerm("sales.create");
  if (!Number.isInteger(id) || id <= 0) return null;
  const [c] = await db
    .select({
      name: customers.name,
      phone: customers.phone,
      address: customers.address,
    })
    .from(customers)
    .where(eq(customers.id, id));
  return c
    ? { name: c.name ?? "", phone: c.phone ?? "", address: c.address ?? "" }
    : null;
}
