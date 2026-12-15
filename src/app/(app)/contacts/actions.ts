"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, suppliers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import type { ContactInput, ContactResult } from "@/lib/contact-types";
import { TIER_KEYS } from "@/lib/tiers";

const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;
const money = (v: string | undefined) => {
  const s = (v ?? "").replace(/,/g, "").trim() || "0";
  return MONEY_RE.test(s) ? s : null;
};
const last10 = (s: string) => s.replace(/\D/g, "").slice(-10);
const samePhone = (col: typeof customers.phone | typeof suppliers.phone, d: string) =>
  sql`right(regexp_replace(coalesce(${col}, ''), '\\D', '', 'g'), 10) = ${d}`;

/**
 * এক ফর্মে কাস্টমার ও/অথবা সাপ্লায়ার তৈরি বা আপডেট।
 * দুটোই হলে দুই টেবিলে রেকর্ড হয় এবং customers.supplier_id দিয়ে জোড়া থাকে।
 * quick = বিক্রয়/ক্রয় ফর্মের পপআপ: একই মোবাইলের কেউ থাকলে নতুন না বানিয়ে সেটাই ফেরত।
 */
export async function saveContact(input: ContactInput, quick = false): Promise<ContactResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "আবার লগইন করুন" };

  const name = input.name.trim().slice(0, 200);
  const phone = input.phone.trim().slice(0, 50) || null;
  const email = input.email.trim().slice(0, 200) || null;
  const address = input.address.trim().slice(0, 1000) || null;
  const code = (input.code ?? "").trim().slice(0, 32) || null;
  const active = input.active ?? true;
  const priceTier = TIER_KEYS.includes(input.priceTier) ? input.priceTier : null;
  if (!name) return { ok: false, error: "নাম লিখুন" };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "ইমেইল সঠিক নয়" };

  // আগে থেকে থাকা রেকর্ড (এডিট) — জোড়াটাও খুঁজে নেওয়া
  let custId = input.customerId;
  let suppId = input.supplierId;
  if (custId && !suppId) {
    const [c] = await db.select({ s: customers.supplierId }).from(customers).where(eq(customers.id, custId));
    if (!c) return { ok: false, error: "কাস্টমার পাওয়া যায়নি" };
    suppId = c.s;
  } else if (suppId && !custId) {
    const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.supplierId, suppId));
    custId = c?.id ?? null;
  }
  const wantCust = input.isCustomer || custId != null; // পুরনো ভূমিকা মুছে ফেলা হয় না
  const wantSupp = input.isSupplier || suppId != null;
  if (!wantCust && !wantSupp) return { ok: false, error: "কাস্টমার বা সাপ্লায়ার — অন্তত একটা টিক দিন" };
  // নতুন হলে "নতুন যোগ", আগে থেকে থাকলে "এডিট" পারমিশন লাগে
  if (wantCust && !user.perms.has(custId ? "customers.edit" : "customers.create"))
    return { ok: false, error: custId ? "কাস্টমার এডিটের অনুমতি নেই" : "নতুন কাস্টমার যোগের অনুমতি নেই" };
  if (wantSupp && !user.perms.has(suppId ? "suppliers.edit" : "suppliers.create"))
    return { ok: false, error: suppId ? "সাপ্লায়ার এডিটের অনুমতি নেই" : "নতুন সাপ্লায়ার যোগের অনুমতি নেই" };

  const custOpening = money(input.custOpening);
  const creditLimit = money(input.creditLimit);
  const suppOpening = money(input.suppOpening);
  if (custOpening == null || creditLimit == null || suppOpening == null) return { ok: false, error: "টাকার অংক সঠিক নয়" };

  // নতুন হলে: একই মোবাইল আগে থেকে আছে কিনা
  const d = phone ? last10(phone) : "";
  if (!input.customerId && !input.supplierId && d.length === 10) {
    const [c] = await db.select({ id: customers.id, name: customers.name, phone: customers.phone, tier: customers.priceTier, s: customers.supplierId }).from(customers).where(samePhone(customers.phone, d)).limit(1);
    const [s] = await db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone }).from(suppliers).where(samePhone(suppliers.phone, d)).limit(1);
    const hit = (input.isCustomer && c) || (input.isSupplier && s);
    if (hit) {
      if (quick) return { ok: true, customerId: c?.id ?? null, supplierId: s?.id ?? c?.s ?? null, name: (c ?? s)!.name, phone: (c ?? s)!.phone, priceTier: c?.tier ?? null, existed: true };
      return { ok: false, error: `এই মোবাইল নম্বরে আগে থেকেই আছে: ${(c ?? s)!.name} — তালিকা থেকে খুলে এডিট করুন` };
    }
  }

  const shared = { name, phone, email, address, code, active };
  try {
    // সাপ্লায়ার আগে (কাস্টমার তার id রাখে)
    if (wantSupp) {
      if (suppId) {
        await db.update(suppliers).set({ ...shared, ...(quick ? {} : { openingBalance: suppOpening }), updatedAt: new Date() }).where(eq(suppliers.id, suppId));
      } else {
        const [r] = await db.insert(suppliers).values({ ...shared, openingBalance: suppOpening }).returning({ id: suppliers.id });
        suppId = r.id;
      }
    }
    if (wantCust) {
      const custVals = { ...shared, priceTier, supplierId: suppId };
      if (custId) {
        await db.update(customers).set({ ...custVals, ...(quick ? {} : { openingBalance: custOpening, creditLimit }), updatedAt: new Date() }).where(eq(customers.id, custId));
      } else {
        const [r] = await db.insert(customers).values({ ...custVals, openingBalance: custOpening, creditLimit }).returning({ id: customers.id });
        custId = r.id;
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/unique|duplicate/i.test(msg)) return { ok: false, error: "একই কোড/তথ্যের আরেকটা রেকর্ড আছে" };
    throw e;
  }

  revalidatePath("/contacts");
  return { ok: true, customerId: wantCust ? custId : null, supplierId: wantSupp ? suppId : null, name, phone, priceTier, existed: false };
}
