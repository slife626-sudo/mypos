"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { customers, stockAdjustmentLines, stockAdjustments, stockMovements, transferLines, transfers, warehouses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { qtyStr } from "@/lib/amount";
import { asBatch } from "@/lib/doc-actions";
import { canUseWarehouse, isDate, nextIds, todayDhaka } from "@/lib/docs";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { fairRows, fairsReady, fairUnitPaisa, getFair, promoReady, type FairRow } from "@/lib/fairs";
import { createSale } from "../sales/actions";

const milli = (n: number) => BigInt(Math.round(n * 1000));
const fix = (n: number) => Math.round(n * 1000) / 1000;

/** নতুন মেলা: মেলার গুদাম তৈরি, যারা প্রধান গুদামে কাজ করেন তারা মেলার গুদামেও পারবেন */
export async function openFair(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!user.perms.has("transfers.manage")) return { error: "মেলা খোলার অনুমতি নেই (ওয়্যারহাউস ট্রান্সফারের অনুমতি লাগে)" };
  if (!(await fairsReady())) return { error: "আগে Neon-এ fairs.sql চালাতে হবে" };
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const place = String(fd.get("place") ?? "").trim().slice(0, 200) || null;
  const manager = String(fd.get("manager") ?? "").trim().slice(0, 120) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const start = String(fd.get("start") ?? ""), end = String(fd.get("end") ?? "");
  const home = Number(fd.get("home"));
  const disc = Number(String(fd.get("discount") ?? "0").trim() || "0");
  if (!name) return { error: "মেলার নাম দিন" };
  if (!isDate(start)) return { error: "শুরুর তারিখ দিন" };
  if (end && (!isDate(end) || end < start)) return { error: "শেষের তারিখ শুরুর আগে হতে পারে না" };
  if (!Number.isFinite(disc) || disc < 0 || disc > 90) return { error: "ছাড় ০ থেকে ৯০%-এর মধ্যে দিন" };
  if (!Number.isInteger(home) || !(await canUseWarehouse(user, home))) return { error: "যে গুদাম থেকে বই যাবে সেটা বাছুন" };
  const [hw] = (await db.execute(sql`select company_id from warehouses where id = ${home}`)).rows as { company_id: number }[];
  const [fid] = await nextIds("fairs");
  const [wid] = await nextIds("warehouses");
  // মেলার বিক্রি আলাদা নামে থাকে: কাস্টমার-ভিত্তিক রিপোর্ট আর লেজারে প্রতিটা মেলা আলাদা দেখা যায়
  const [cid] = await nextIds("customers");
  await db.batch(
    asBatch([
      db.insert(customers).values({ id: cid, name: `বইমেলা: ${name}`.slice(0, 200), address: place }),
      db.insert(warehouses).values({ id: wid, companyId: hw.company_id, code: `FAIR-${fid}`, name: `মেলা: ${name}`.slice(0, 200), nameBn: `মেলা: ${name}`.slice(0, 200), address: place, active: true }),
      db.execute(sql`insert into user_warehouses (user_id, warehouse_id)
        select distinct u, ${wid}::int from (select user_id as u from user_warehouses where warehouse_id = ${home}::int union select ${user.id}::int) x
        on conflict do nothing`),
      db.execute(sql`insert into fairs (id, name, place, start_date, end_date, manager, note, warehouse_id, home_warehouse_id, discount_pct, created_by)
        values (${fid}, ${name}, ${place}, ${start}, ${end || null}, ${manager}, ${note}, ${wid}, ${home}, ${disc}, ${user.id})`),
      db.execute(sql`update fairs set customer_id = ${cid} where id = ${fid}`),
    ]),
  );
  revalidatePath("/fairs");
  redirect(`/fairs/${fid}?ok=opened`);
}

async function countGuard(fairId: number) {
  const user = await requireUser();
  if (!user.perms.has("transfers.manage") && !user.perms.has("transfers.receive")) return { error: "গোনার অনুমতি নেই" } as const;
  const f = await getFair(fairId);
  if (!f) return { error: "মেলা পাওয়া যায়নি" } as const;
  if (f.status !== "open") return { error: "মেলা বন্ধ হয়ে গেছে" } as const;
  if (f.return_transfer_id || f.gift_adjust_id || f.damage_adjust_id) return { error: "মেলা বন্ধ করা শুরু হয়েছে, এখন আর গোনা বদলানো যাবে না" } as const;
  if (!(await canUseWarehouse(user, f.warehouse_id))) return { error: "এই মেলার গুদামে কাজের অনুমতি নেই" } as const;
  return { user, f } as const;
}

/** স্ক্যান বা হাতে: আমার গোনায় যোগ (delta) অথবা ঠিক সংখ্যা বসানো (set) */
export async function countChange(fairId: number, itemId: number, barcode: string, kind: "ret" | "gift" | "damage", op: { delta?: number; set?: number }): Promise<{ error?: string; rows?: FairRow[] }> {
  const g = await countGuard(Number(fairId));
  if ("error" in g) return { error: g.error };
  const k = kind === "gift" ? "gift" : kind === "damage" ? "damage" : "ret";
  const bc = String(barcode ?? "").trim().slice(0, 64);
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) return { error: "বই পাওয়া যায়নি" };
  const ok = (await db.execute(sql`select 1 from items where id = ${id} and not coalesce(is_package, false)`)).rows.length;
  if (!ok) return { error: "প্যাকেজ গোনা যায় না, ভেতরের বইগুলো আলাদা গুনুন" };
  if (op.set !== undefined) {
    const q = fix(Number(op.set));
    if (!Number.isFinite(q) || q < 0 || q > 100000) return { error: "সংখ্যা ঠিক নেই" };
    await db.execute(sql`insert into fair_counts (fair_id, item_id, barcode, kind, user_id, qty) values (${g.f.id}, ${id}, ${bc}, ${k}, ${g.user.id}, ${q})
      on conflict (fair_id, item_id, barcode, kind, user_id) do update set qty = excluded.qty, updated_at = now()`);
  } else {
    const d = fix(Number(op.delta ?? 1));
    if (!Number.isFinite(d) || Math.abs(d) > 10000) return { error: "সংখ্যা ঠিক নেই" };
    await db.execute(sql`insert into fair_counts (fair_id, item_id, barcode, kind, user_id, qty) values (${g.f.id}, ${id}, ${bc}, ${k}, ${g.user.id}, greatest(0, ${d}::numeric))
      on conflict (fair_id, item_id, barcode, kind, user_id) do update set qty = greatest(0, fair_counts.qty + ${d}::numeric), updated_at = now()`);
  }
  return { rows: await fairRows(g.f, g.user.id) };
}

/** সবার গোনা আবার আনা (প্রতি কয়েক সেকেন্ডে) */
export async function countRows(fairId: number): Promise<{ error?: string; rows?: FairRow[] }> {
  const user = await requireUser();
  const f = await getFair(Number(fairId));
  if (!f || !(await canUseWarehouse(user, f.warehouse_id))) return { error: "মেলা পাওয়া যায়নি" };
  return { rows: await fairRows(f, user.id) };
}

/**
 * মেলা বন্ধ (ধাপে ধাপে, মাঝপথে থামলে আবার চাপলে বাকিটুকু হয়):
 * ১) গোনা বাকি বই প্রধান গুদামে ফেরত  ২) সৌজন্য কপি (প্রচার খরচ) ও নষ্ট (স্টক সমন্বয়) বাদ
 * ৩) বাকি সব = বিক্রি, মেলার কাস্টমারের নামে এক বিলে, হাতে আসা টাকাসহ
 */
export async function closeFair(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!user.perms.has("transfers.manage") || !user.perms.has("sales.create")) return { error: "মেলা বন্ধ করার অনুমতি নেই (ট্রান্সফার ও বিক্রির অনুমতি লাগে)" };
  const f = await getFair(Number(fd.get("fairId")));
  if (!f || f.status !== "open") return { error: "মেলা খোলা নেই" };
  if (!(await canUseWarehouse(user, f.warehouse_id)) || !(await canUseWarehouse(user, f.home_warehouse_id))) return { error: "গুদামের অনুমতি নেই" };
  const date = String(fd.get("date") ?? "");
  if (!isDate(date) || date < f.start_date || date > todayDhaka()) return { error: "বন্ধের তারিখ ঠিক নেই" };
  let pays: { m: string; a: number }[] = [];
  try {
    pays = (JSON.parse(String(fd.get("pays") ?? "[]")) as { m: string; a: unknown }[]).map((p) => ({ m: String(p.m), a: Math.round(Number(p.a) || 0) })).filter((p) => p.a > 0);
  } catch {
    return { error: "টাকার ঘর পড়া যায়নি" };
  }
  if (pays.some((p) => p.a < 0)) return { error: "টাকার অংক ঠিক নেই" };

  const rows = await fairRows(f, user.id);
  const retDone = Boolean(f.return_transfer_id), giftDone = Boolean(f.gift_adjust_id), dmgDone = Boolean(f.damage_adjust_id);
  for (const r of rows) {
    const take = (retDone ? 0 : r.ret) + (giftDone ? 0 : r.gift) + (dmgDone ? 0 : r.damage);
    if (take > r.stock + 0.0005) return { error: `"${r.name}": মেলায় আছে ${r.stock}, অথচ গোনা হয়েছে ${take}। আগে গোনা ঠিক করুন।` };
  }

  // ১) ফেরত
  const ret = retDone ? [] : rows.filter((r) => r.ret > 0);
  if (ret.length) {
    const [tid] = await nextIds("transfers");
    const lines = ret.map((r) => ({ itemId: r.item_id, qtyMilli: milli(r.ret), unitCost: String(r.cost), barcode: r.barcode || null }));
    const st = await expandStock(lines);
    await db.batch(
      asBatch([
        db.insert(transfers).values({ id: tid, docDate: date, fromWarehouseId: f.warehouse_id, toWarehouseId: f.home_warehouse_id, note: `বইমেলা "${f.name}" শেষে অবিক্রিত বই ফেরত`, status: "received", receivedDate: date, receivedAt: new Date(), receivedBy: user.id, createdBy: user.id }),
        db.insert(transferLines).values(ret.map((r) => ({ transferId: tid, itemId: r.item_id, qty: qtyStr(milli(r.ret)), receivedQty: qtyStr(milli(r.ret)), condition: "good", salePrice: String(r.price), unitCost: String(r.cost), barcode: r.barcode || null }))),
        db.insert(stockMovements).values([...movementRows(st, f.warehouse_id, -1, "transfer", tid, date), ...movementRows(st, f.home_warehouse_id, 1, "transfer", tid, date)]),
        db.execute(sql`update fairs set return_transfer_id = ${tid} where id = ${f.id} and return_transfer_id is null`),
      ]),
    );
  }
  // ২) সৌজন্য কপি → প্রচার খরচ (promo), নষ্ট → স্টক সমন্বয় (adjust)
  const promoOk = await promoReady();
  for (const [kind, col, done, label] of [
    ["gift", "gift_adjust_id", giftDone, "সৌজন্য কপি (প্রচার)"],
    ["damage", "damage_adjust_id", dmgDone, "নষ্ট বই"],
  ] as const) {
    const list = done ? [] : rows.filter((r) => r[kind] > 0);
    if (!list.length) continue;
    const [aid] = await nextIds("stock_adjustments");
    const st = await expandStock(list.map((r) => ({ itemId: r.item_id, qtyMilli: -milli(r[kind]), unitCost: String(r.cost), barcode: r.barcode || null })));
    const ops: BatchItem<"pg">[] = [
      db.insert(stockAdjustments).values({ id: aid, docDate: date, warehouseId: f.warehouse_id, kind: kind === "gift" && promoOk ? "promo" : "adjust", note: `বইমেলা "${f.name}": ${label}`, createdBy: user.id }),
      db.insert(stockAdjustmentLines).values(list.map((r) => ({ adjustmentId: aid, itemId: r.item_id, qty: qtyStr(-milli(r[kind])), unitCost: String(r.cost), barcode: r.barcode || null }))),
      db.execute(sql`update fairs set ${sql.raw(col)} = ${aid} where id = ${f.id} and ${sql.raw(col)} is null`),
    ];
    const mv = movementRows(st, f.warehouse_id, 1, "adjust", aid, date);
    if (mv.length) ops.push(db.insert(stockMovements).values(mv));
    await db.batch(asBatch(ops));
  }

  // ৩) বাকি সব বিক্রি
  const after = await fairRows(f, user.id);
  const sold = after.filter((r) => r.stock > 0.0005);
  const received = pays.reduce((s, p) => s + p.a, 0);
  if (!sold.length) {
    await db.batch(
      asBatch([
        db.execute(sql`update fairs set status = 'closed', closed_at = now(), closed_by = ${user.id}, expected = 0, received = ${received} where id = ${f.id}`),
        db.execute(sql`update warehouses set active = false where id = ${f.warehouse_id}`),
      ]),
    );
    revalidatePath("/fairs");
    redirect(`/fairs/${f.id}?ok=closed`);
  }
  let subtotal = 0;
  const lines = sold.map((r) => {
    const gross = Math.round(r.price * 100 * r.stock);
    const net = Math.round(fairUnitPaisa(r.price, f.discount_pct) * r.stock);
    subtotal += net;
    return { itemId: r.item_id, qty: String(fix(r.stock)), price: r.price.toFixed(2), discount: ((gross - net) / 100).toFixed(2), barcode: r.barcode || null, remarks: null, priceTier: null };
  });
  const recP = received * 100;
  const payload = {
    docDate: date,
    warehouseId: f.warehouse_id,
    partyId: f.customer_id ?? null,
    lines,
    discount: (Math.max(0, subtotal - recP) / 100).toFixed(2),
    serviceCharge: (Math.max(0, recP - subtotal) / 100).toFixed(2),
    paid: String(received),
    paymentMethod: pays[0]?.m ?? "cash",
    paySplit: pays.length > 1 ? pays.map((p) => ({ m: p.m, a: String(p.a) })) : null,
    note: `বইমেলা "${f.name}"${f.place ? `, ${f.place}` : ""}: মেলা শেষে বাকি বই গুনে মোট বিক্রি (${f.discount_pct}% ছাড়)${subtotal > recP ? `; হাতে কম এসেছে ৳${((subtotal - recP) / 100).toFixed(2)}, বাড়তি ছাড় হিসেবে` : recP > subtotal ? `; হাতে বেশি এসেছে ৳${((recP - subtotal) / 100).toFixed(2)}` : ""}${String(fd.get("note") ?? "").trim() ? `। নোট: ${String(fd.get("note")).trim().slice(0, 300)}` : ""}`,
  };
  const sfd = new FormData();
  sfd.set("payload", JSON.stringify(payload));
  sfd.set("fairId", String(f.id));
  sfd.set("fairExpected", (subtotal / 100).toFixed(2));
  sfd.set("fairReceived", String(received));
  revalidatePath("/fairs");
  revalidatePath(`/fairs/${f.id}`);
  // বিক্রি সেভ হলে createSale মেলাটাও বন্ধ করে মেলার পাতায় নিয়ে যায়
  const r = await createSale({} as Parameters<typeof createSale>[0], sfd);
  return { error: r?.error ?? undefined };
}
