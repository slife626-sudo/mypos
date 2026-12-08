import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, items, suppliers, userWarehouses, warehouses } from "@/db/schema";
import type { CurrentUser } from "./auth";

/** ঢাকার আজকের তারিখ, YYYY-MM-DD */
export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

/** ডকুমেন্ট নম্বর: S-000123, P-000045 ইত্যাদি (পুরনো নম্বর থাকলে সেটাই) */
export function docNo(prefix: string, id: number, legacyNo?: string | null) {
  return legacyNo || `${prefix}-${String(id).padStart(6, "0")}`;
}

/** ইউজার যে ওয়্যারহাউসগুলোতে কাজ করতে পারে (সুপার-অ্যাডমিন সবগুলো) */
export async function allowedWarehouses(user: CurrentUser): Promise<{ id: number; name: string }[]> {
  if (user.isSuperadmin) {
    return db
      .select({ id: warehouses.id, name: warehouses.name })
      .from(warehouses)
      .where(eq(warehouses.active, true))
      .orderBy(asc(warehouses.name));
  }
  return db
    .select({ id: warehouses.id, name: warehouses.name })
    .from(warehouses)
    .innerJoin(userWarehouses, eq(userWarehouses.warehouseId, warehouses.id))
    .where(sql`${userWarehouses.userId} = ${user.id} and ${warehouses.active} = true`)
    .orderBy(asc(warehouses.name));
}

export async function canUseWarehouse(user: CurrentUser, warehouseId: number): Promise<boolean> {
  return (await allowedWarehouses(user)).some((w) => w.id === warehouseId);
}

/** সব ওয়্যারহাউসের নাম (দেখানোর জন্য) */
export async function warehouseNames(ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: warehouses.id, name: warehouses.name })
    .from(warehouses)
    .where(inArray(warehouses.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * serial সিকোয়েন্স থেকে আগেই আইডি নেওয়া — যাতে হেডার, লাইন ও স্টক মুভমেন্ট
 * সবকিছু একটা db.batch()-এ (একটা ট্রানজেকশনে) লেখা যায়।
 */
export async function nextIds(table: string, count = 1): Promise<number[]> {
  const res = await db.execute(
    sql`select nextval(pg_get_serial_sequence(${table}, 'id'))::int as id from generate_series(1, ${count})`,
  );
  return (res.rows as { id: number }[]).map((r) => Number(r.id));
}

/** ইনভয়েস এডিটরের কাস্টমার/সাপ্লায়ার তালিকা */
export async function partyOptions(kind: "customer" | "supplier") {
  const t = kind === "customer" ? customers : suppliers;
  return db
    .select({ id: t.id, name: t.name, phone: t.phone })
    .from(t)
    .where(eq(t.active, true))
    .orderBy(asc(t.name));
}

/** আইটেম আইডি → নাম/SKU/একক */
export async function itemInfo(ids: number[]) {
  if (!ids.length)
    return new Map<number, { sku: string; name: string; unit: string; barcode: string | null; salePrice: string; purchasePrice: string; author: string | null; publisher: string | null }>();
  const rows = await db
    .select({
      id: items.id,
      sku: items.sku,
      name: items.name,
      unit: items.unit,
      barcode: items.barcode,
      salePrice: items.salePrice,
      purchasePrice: items.purchasePrice,
      author: sql<string | null>`(select coalesce(name_bn, name) from authors where id = ${items.authorId})`,
      publisher: sql<string | null>`(select coalesce(name_bn, name) from publications where id = ${items.publicationId})`,
    })
    .from(items)
    .where(inArray(items.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

/** "2026-12-07" → "৭ ডিসে, ২০২৬" / "7 Dec 2026" */
export function fmtDate(d: string | null | undefined, lang: "bn" | "en"): string {
  if (!d) return "";
  const dt = new Date(d + "T00:00:00Z");
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(dt);
}
