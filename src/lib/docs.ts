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
export async function allowedWarehouses(user: CurrentUser, opts?: { noFair?: boolean }): Promise<{ id: number; name: string }[]> {
  // বইমেলার অস্থায়ী গুদাম (কোড FAIR-…) বিক্রি/ক্রয়/সমন্বয়ের ফর্মে দেখায় না: মেলার হিসাব "মেলা বন্ধ" থেকেই হয়
  const fair = opts?.noFair ? sql` and ${warehouses.code} not like 'FAIR-%'` : sql``;
  if (user.isSuperadmin) {
    return db
      .select({ id: warehouses.id, name: warehouses.name })
      .from(warehouses)
      .where(sql`${warehouses.active} = true${fair}`)
      .orderBy(asc(warehouses.name));
  }
  return db
    .select({ id: warehouses.id, name: warehouses.name })
    .from(warehouses)
    .innerJoin(userWarehouses, eq(userWarehouses.warehouseId, warehouses.id))
    .where(sql`${userWarehouses.userId} = ${user.id} and ${warehouses.active} = true${fair}`)
    .orderBy(asc(warehouses.name));
}

/** বন্ধ হয়ে যাওয়া শাখা/মেলা — রিপোর্টে ওগুলোর আগের বিক্রি ধরার জন্য (নতুন কাজে নয়); অনুমতি আগের মতোই */
export async function closedWarehouses(user: CurrentUser): Promise<{ id: number; name: string }[]> {
  return db
    .select({ id: warehouses.id, name: warehouses.name })
    .from(warehouses)
    .where(sql`${warehouses.active} = false${user.isSuperadmin ? sql`` : sql` and exists (select 1 from user_warehouses uw where uw.warehouse_id = ${warehouses.id} and uw.user_id = ${user.id})`}`)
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
    return new Map<number, { sku: string; name: string; unit: string; barcode: string | null; salePrice: string; purchasePrice: string; author: string | null; publisher: string | null; vdesc: string | null }>();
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
      /** বারকোডের বিবরণ — শুধু একটাই বারকোড থাকলে (একাধিক হলে লাইনের বাছাইয়ে দেখায়) */
      vdesc: sql<string | null>`(select btrim(v.description) from item_variants v where v.item_id = ${items.id} and btrim(coalesce(v.description, '')) <> ''
                                  and (select count(*) from item_variants vv where vv.item_id = ${items.id}) = 1 limit 1)`,
    })
    .from(items)
    .where(inArray(items.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

/** একাধিক বারকোডের আইটেম → বারকোড তালিকা (এডিটরের বারকোড বাছাইয়ের জন্য; wh দিলে প্রতিটার স্টকসহ) */
export async function itemVariantLists(ids: number[], wh?: number | null) {
  const out = new Map<number, { barcode: string; description: string | null; price: string; status: string; stock: string | null }[]>();
  const uniq = [...new Set(ids)];
  if (!uniq.length) return out;
  const res = await db.execute(sql`
    select v.item_id, v.barcode, v.description, v.price::text as price, v.status,
           ${wh ? sql`coalesce((select sum(m.qty) from stock_movements m where m.item_id = v.item_id and m.warehouse_id = ${wh} and m.barcode = v.barcode), 0)::text` : sql`null`} as stock
    from item_variants v
    where v.item_id in (${sql.join(uniq.map((x) => sql`${x}`), sql`, `)})
      and (select count(*) from item_variants vv where vv.item_id = v.item_id) > 1
    order by v.item_id, v.id`);
  for (const r of res.rows as { item_id: number; barcode: string; description: string | null; price: string; status: string; stock: string | null }[]) {
    const id = Number(r.item_id);
    const list = out.get(id) ?? [];
    list.push({ barcode: r.barcode, description: r.description, price: r.price, status: r.status, stock: r.stock });
    out.set(id, list);
  }
  return out;
}

/** লাইনের বারকোডের বিবরণ (যেমন "হার্ডকভার") — শুধু একাধিক বারকোডের বইয়ে; key = itemId|barcode */
export async function barcodeDescs(lines: { itemId: number; barcode?: string | null }[]) {
  const out = new Map<string, string>();
  const ids = [...new Set(lines.filter((l) => l.barcode).map((l) => l.itemId))];
  if (!ids.length) return out;
  const res = await db.execute(sql`
    select v.item_id, v.barcode, btrim(v.description) as d from item_variants v
    where v.item_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})
      and btrim(coalesce(v.description, '')) <> ''
      and (select count(*) from item_variants vv where vv.item_id = v.item_id) > 1`);
  for (const r of res.rows as { item_id: number; barcode: string; d: string }[]) out.set(`${r.item_id}|${r.barcode}`, r.d);
  return out;
}

/** "2026-12-07" → "৭ ডিসে, ২০২৬" / "7 Dec 2026" */
export function fmtDate(d: string | null | undefined, lang: "bn" | "en"): string {
  if (!d) return "";
  const dt = new Date(d + "T00:00:00Z");
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(dt);
}
