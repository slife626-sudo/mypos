"use server";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, suppliers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export type QuickParty = { ok: true; id: number; name: string; phone: string | null; existed: boolean } | { ok: false; error: string };

/** বিক্রয়/ক্রয়ের ফর্ম থেকেই নতুন কাস্টমার/সাপ্লায়ার যোগ (একই মোবাইল থাকলে সেটাই ফেরত) */
export async function quickAddParty(kind: "customer" | "supplier", input: { name: string; phone: string; address: string }): Promise<QuickParty> {
  const user = await getCurrentUser();
  const perm = kind === "customer" ? "customers.edit" : "suppliers.edit";
  if (!user || !user.perms.has(perm)) return { ok: false, error: "নতুন যোগ করার অনুমতি নেই" };
  const name = input.name.trim().slice(0, 200);
  const phone = input.phone.trim().slice(0, 50) || null;
  const address = input.address.trim().slice(0, 500) || null;
  if (!name) return { ok: false, error: "নাম লিখুন" };
  const t = kind === "customer" ? customers : suppliers;

  if (phone) {
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (digits.length >= 10) {
      const [dup] = await db
        .select({ id: t.id, name: t.name, phone: t.phone })
        .from(t)
        .where(sql`right(regexp_replace(coalesce(${t.phone}, ''), '\\D', '', 'g'), 10) = ${digits}`)
        .limit(1);
      if (dup) return { ok: true, id: dup.id, name: dup.name, phone: dup.phone, existed: true };
    }
  }
  const [row] =
    kind === "customer"
      ? await db.insert(customers).values({ name, phone, address }).returning({ id: customers.id, name: customers.name, phone: customers.phone })
      : await db.insert(suppliers).values({ name, phone, address }).returning({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone });
  return { ok: true, id: row.id, name: row.name, phone: row.phone, existed: false };
}
