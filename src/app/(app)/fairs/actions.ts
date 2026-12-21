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
import { fairDiscLabel, fairExpensePays, fairLine, fairRows, fairsReady, getFair, promoReady, spreadToTarget, warehouseLeft, type FairRow } from "@/lib/fairs";
import { createSale } from "../sales/actions";
import { TIER_KEYS } from "@/lib/tiers";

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
  const tier = String(fd.get("tier") ?? "");
  if (tier && !TIER_KEYS.includes(tier)) return { error: "প্রাইস লিস্ট বাছুন" };
  if (!(await tierColReady())) return { error: "আগে Neon-এ fairs-2.sql চালাতে হবে" };
  const disc = 0;
  if (!name) return { error: "মেলার নাম দিন" };
  if (!isDate(start)) return { error: "শুরুর তারিখ দিন" };
  if (end && (!isDate(end) || end < start)) return { error: "শেষের তারিখ শুরুর আগে হতে পারে না" };
  if (!Number.isInteger(home) || !(await canUseWarehouse(user, home))) return { error: "যে গুদাম থেকে বই যাবে সেটা বাছুন" };
  const [hw] = (await db.execute(sql`select company_id from warehouses where id = ${home}`)).rows as { company_id: number }[];
  const [fid] = await nextIds("fairs");
  const [wid] = await nextIds("warehouses");
  // মেলার বিক্রি আলাদা নামে থাকে: কাস্টমার-ভিত্তিক রিপোর্ট আর লেজারে প্রতিটা মেলা আলাদা দেখা যায়
  const [cid] = await nextIds("customers");
  await db.batch(
    asBatch([
      db.insert(customers).values({ id: cid, name: `বইমেলা: ${name}`.slice(0, 200), address: place }),
      db.insert(warehouses).values({ id: wid, companyId: hw.company_id, code: `FAIR-W${wid}`, name: `মেলা: ${name}`.slice(0, 200), nameBn: `মেলা: ${name}`.slice(0, 200), address: place, active: true }),
      db.execute(sql`insert into user_warehouses (user_id, warehouse_id)
        select distinct u, ${wid}::int from (select user_id as u from user_warehouses where warehouse_id = ${home}::int union select ${user.id}::int) x
        on conflict do nothing`),
      db.execute(sql`insert into fairs (id, name, place, start_date, end_date, manager, note, warehouse_id, home_warehouse_id, discount_pct, created_by)
        values (${fid}, ${name}, ${place}, ${start}, ${end || null}, ${manager}, ${note}, ${wid}, ${home}, ${disc}, ${user.id})`),
      db.execute(sql`update fairs set customer_id = ${cid}, price_tier = ${tier || null} where id = ${fid}`),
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
  // হাতে আনা টাকা + মেলার টাকা থেকে দেওয়া খরচ = আসল বিক্রি (খরচ খরচের খাতেই থাকে, দুবার কাটে না)
  let addIds: number[] = [];
  try {
    addIds = (JSON.parse(String(fd.get("addBack") ?? "[]")) as unknown[]).map(Number);
  } catch {
    addIds = [];
  }
  const add = await fairExpensePays(f.id, addIds);
  const parts = new Map<string, number>();
  for (const p of pays) parts.set(p.m, (parts.get(p.m) ?? 0) + p.a * 100);
  for (const [m, a] of add) parts.set(m, (parts.get(m) ?? 0) + a);
  const addTotal = [...add.values()].reduce((s, x) => s + x, 0);
  const brought = pays.reduce((s, p) => s + p.a, 0) * 100;
  // মেলা চলার সময় প্রতিদিন জমা দেওয়া বিক্রির টাকা (মেলার কাস্টমারের কাছ থেকে আদায় হিসেবে আগেই লেখা): বিক্রিতে যোগ হয়, কিন্তু বিলে আবার "পরিশোধ" ধরা হয় না
  const deposited = Math.round(
    Number(((await db.execute(sql`select coalesce(sum(amount), 0)::float as a from vouchers where fair_id = ${f.id} and kind = 'receive' and status = 'posted'`)).rows[0] as { a: number }).a) * 100,
  );
  const target = brought + addTotal + deposited;
  if (!sold.length) {
    await db.batch(
      asBatch([
        db.execute(sql`update fairs set status = 'closed', closed_at = now(), closed_by = ${user.id}, expected = 0, received = ${target / 100} where id = ${f.id}`),
        db.execute(sql`update warehouses set active = false where id = ${f.warehouse_id}`),
      ]),
    );
    revalidatePath("/fairs");
    redirect(`/fairs/${f.id}?ok=closed`);
  }
  const base = sold.map((r) => ({ r, ...fairLine(r.price, fix(r.stock), r.pct) }));
  const expected = base.reduce((s, b) => s + b.net, 0);
  const gross = base.reduce((s, b) => s + b.gross, 0);
  const sp = spreadToTarget(base, target);
  const lines = base.map((b, i) => ({
    itemId: b.r.item_id,
    qty: String(fix(b.r.stock)),
    price: b.r.price.toFixed(2),
    discount: ((b.gross - sp.nets[i]) / 100).toFixed(2),
    barcode: b.r.barcode || null,
    remarks: null,
    priceTier: f.price_tier,
  }));
  const tk = (p: number) => `৳${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const pct = (p: number) => (gross ? ((100 * (gross - p)) / gross).toFixed(1) : "0");
  const split = [...parts].filter(([, a]) => a > 0).map(([m, a]) => ({ m, a: (a / 100).toFixed(2) }));
  const userNote = String(fd.get("note") ?? "").trim().slice(0, 300);
  const payload = {
    docDate: date,
    warehouseId: f.warehouse_id,
    partyId: f.customer_id ?? null,
    lines,
    discount: "0",
    serviceCharge: (sp.extra / 100).toFixed(2),
    paid: ((brought + addTotal) / 100).toFixed(2),
    paymentMethod: split[0]?.m ?? "cash",
    paySplit: split.length > 1 ? split : null,
    note: [
      `বইমেলা "${f.name}"${f.place ? `, ${f.place}` : ""}: মেলা শেষে বাকি বই গুনে মোট বিক্রি`,
      `${fairDiscLabel(f)} অনুযায়ী আসার কথা ${tk(expected)} (গড় ছাড় ${pct(expected)}%), আসলে বিক্রি ${tk(target)} (গড় ছাড় ${pct(Math.min(target, gross))}%); পার্থক্য সব বইয়ের ছাড়ে ভাগ করা`,
      addTotal || deposited ? [`হাতে আনা ${tk(brought)}`, addTotal && `মেলার টাকা থেকে খরচ ${tk(addTotal)}`, deposited && `আগে জমা দেওয়া ${tk(deposited)}`].filter(Boolean).join(" + ") : "",
      sp.extra ? `মুদ্রিত দামের চেয়ে বেশি ${tk(sp.extra)} আলাদা আয়ে` : "",
      userNote && `নোট: ${userNote}`,
    ]
      .filter(Boolean)
      .join("। ")
      .slice(0, 2000),
  };
  const sfd = new FormData();
  sfd.set("payload", JSON.stringify(payload));
  sfd.set("fairId", String(f.id));
  sfd.set("fairExpected", (expected / 100).toFixed(2));
  sfd.set("fairReceived", (target / 100).toFixed(2));
  revalidatePath("/fairs");
  revalidatePath(`/fairs/${f.id}`);
  // বিক্রি সেভ হলে createSale মেলাটাও বন্ধ করে মেলার পাতায় নিয়ে যায়
  const r = await createSale({} as Parameters<typeof createSale>[0], sfd);
  return { error: r?.error ?? undefined };
}

async function tierColReady() {
  const r = await db.execute(sql`select exists (select 1 from information_schema.columns where table_name = 'fairs' and column_name = 'price_tier') as ok`);
  return Boolean((r.rows[0] as { ok: boolean }).ok);
}

/** অ্যাডমিন: চলমান মেলার তথ্য বদলানো (নাম বদলালে মেলার গুদাম আর কাস্টমারের নামও) */
export async function updateFair(_prev: { error?: string; ok?: boolean } | undefined, fd: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser();
  if (!user.isSuperadmin) return { error: "শুধু অ্যাডমিন মেলা এডিট করতে পারেন" };
  const f = await getFair(Number(fd.get("fairId")));
  if (!f || f.status !== "open") return { error: "মেলা খোলা নেই" };
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const place = String(fd.get("place") ?? "").trim().slice(0, 200) || null;
  const manager = String(fd.get("manager") ?? "").trim().slice(0, 120) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const start = String(fd.get("start") ?? ""), end = String(fd.get("end") ?? "");
  const tier = String(fd.get("tier") ?? "");
  if (!name) return { error: "মেলার নাম দিন" };
  if (!isDate(start)) return { error: "শুরুর তারিখ দিন" };
  if (end && (!isDate(end) || end < start)) return { error: "শেষের তারিখ শুরুর আগে হতে পারে না" };
  if (tier && !TIER_KEYS.includes(tier)) return { error: "প্রাইস লিস্ট বাছুন" };
  if (!(await tierColReady())) return { error: "আগে Neon-এ fairs-2.sql চালাতে হবে" };
  const label = `মেলা: ${name}`.slice(0, 200);
  // আগের বছরগুলোর সাথে একই গুদাম/কাস্টমার হলে সেগুলোর নাম বদলায় না (বছরের নাম শুধু এই বছরের পাতায়)
  const shared = ((await db.execute(sql`select exists (select 1 from fairs where warehouse_id = ${f.warehouse_id} and id <> ${f.id}) as s`)).rows[0] as { s: boolean }).s;
  await db.batch(
    asBatch([
      db.execute(sql`update fairs set name = ${name}, place = ${place}, manager = ${manager}, note = ${note}, start_date = ${start}::date, end_date = ${end || null}::date, price_tier = ${tier || null} where id = ${f.id}`),
      ...(shared
        ? []
        : [
            db.execute(sql`update warehouses set name = ${label}, name_bn = ${label}, address = ${place}, updated_at = now() where id = ${f.warehouse_id}`),
            db.execute(sql`update customers set name = ${`বইমেলা: ${name}`.slice(0, 200)}, address = ${place}, updated_at = now() where id = ${f.customer_id ?? 0}`),
          ]),
    ]),
  );
  revalidatePath("/fairs");
  revalidatePath(`/fairs/${f.id}`);
  return { ok: true };
}

/**
 * অ্যাডমিন: ভুল করে খোলা মেলা মুছে ফেলা।
 * মেলায় বই পাঠানো থাকলে সব বই প্রধান গুদামে ফেরত যায়; খরচগুলো থাকে, শুধু মেলার সাথে জোড়া খোলে।
 */
export async function deleteFair(fd: FormData) {
  const user = await requireUser();
  const f = await getFair(Number(fd.get("fairId")));
  if (!user.isSuperadmin || !f) redirect("/fairs");
  if (f.status !== "open" || f.sale_id) redirect(`/fairs/${f.id}?err=del`);
  const date = todayDhaka();
  const rows = (await fairRows(f, user.id)).filter((r) => r.stock > 0.0005);
  if (rows.length) {
    const [tid] = await nextIds("transfers");
    const st = await expandStock(rows.map((r) => ({ itemId: r.item_id, qtyMilli: milli(r.stock), unitCost: String(r.cost), barcode: r.barcode || null })));
    await db.batch(
      asBatch([
        db.insert(transfers).values({ id: tid, docDate: date, fromWarehouseId: f.warehouse_id, toWarehouseId: f.home_warehouse_id, note: `বইমেলা "${f.name}" মুছে ফেলায় সব বই ফেরত`, status: "received", receivedDate: date, receivedAt: new Date(), receivedBy: user.id, createdBy: user.id }),
        db.insert(transferLines).values(rows.map((r) => ({ transferId: tid, itemId: r.item_id, qty: qtyStr(milli(r.stock)), receivedQty: qtyStr(milli(r.stock)), condition: "good", salePrice: String(r.price), unitCost: String(r.cost), barcode: r.barcode || null }))),
        db.insert(stockMovements).values([...movementRows(st, f.warehouse_id, -1, "transfer", tid, date), ...movementRows(st, f.home_warehouse_id, 1, "transfer", tid, date)]),
      ]),
    );
  }
  // আগের বছরের একই মেলা থাকলে গুদাম আর কাস্টমার তাদের, শুধু বন্ধ করা হয়
  const series = ((await db.execute(sql`select exists (select 1 from fairs where warehouse_id = ${f.warehouse_id} and id <> ${f.id}) as s`)).rows[0] as { s: boolean }).s;
  if (series) {
    await db.batch(asBatch([db.execute(sql`delete from fairs where id = ${f.id}`), db.execute(sql`update warehouses set active = false where id = ${f.warehouse_id}`)]));
    revalidatePath("/fairs");
    redirect("/fairs?ok=deleted");
  }
  const used = (await db.execute(sql`select exists (select 1 from stock_movements where warehouse_id = ${f.warehouse_id}) or exists (select 1 from transfers where from_warehouse_id = ${f.warehouse_id} or to_warehouse_id = ${f.warehouse_id}) as u`)).rows[0] as { u: boolean };
  const custUsed = f.customer_id ? ((await db.execute(sql`select exists (select 1 from sales where customer_id = ${f.customer_id}) or exists (select 1 from vouchers where party_type = 'customer' and party_id = ${f.customer_id}) as u`)).rows[0] as { u: boolean }).u : true;
  await db.batch(
    asBatch([
      db.execute(sql`delete from fairs where id = ${f.id}`),
      // বই আসা-যাওয়া হয়ে থাকলে গুদামটা রেখে বন্ধ করা হয় (পুরনো ট্রান্সফার যেন ঠিক থাকে)
      used.u
        ? db.execute(sql`update warehouses set active = false, name = left('বাতিল ' || name, 200), name_bn = left('বাতিল ' || coalesce(name_bn, name), 200) where id = ${f.warehouse_id}`)
        : db.execute(sql`delete from user_warehouses where warehouse_id = ${f.warehouse_id}`),
      ...(used.u ? [] : [db.execute(sql`delete from warehouses where id = ${f.warehouse_id}`)]),
      ...(custUsed ? [] : [db.execute(sql`delete from customers where id = ${f.customer_id}`)]),
    ]),
  );
  revalidatePath("/fairs");
  revalidatePath("/inventory");
  redirect("/fairs?ok=deleted");
}

/**
 * বন্ধ মেলা নতুন বছরে আবার শুরু: একই গুদাম আর একই কাস্টমার, নতুন বছরের হিসাবের পাতা।
 * গুদামে আগের কোনো বই থেকে গেলে শুরু হবে না।
 */
export async function reopenFair(_prev: { error?: string; ok?: boolean } | undefined, fd: FormData): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser();
  if (!user.perms.has("transfers.manage")) return { error: "মেলা শুরুর অনুমতি নেই (ওয়্যারহাউস ট্রান্সফারের অনুমতি লাগে)" };
  const prev = await getFair(Number(fd.get("fairId")));
  if (!prev || prev.status !== "closed") return { error: "শুধু বন্ধ মেলা আবার শুরু করা যায়" };
  if (!(await canUseWarehouse(user, prev.home_warehouse_id))) return { error: "গুদামের অনুমতি নেই" };
  const busy = (await db.execute(sql`select id from fairs where warehouse_id = ${prev.warehouse_id} and status = 'open' limit 1`)).rows[0] as { id: number } | undefined;
  if (busy) return { error: "এই মেলার একটা বছর এখনো চলছে। আগে সেটা বন্ধ করুন।" };
  const left = await warehouseLeft(prev.warehouse_id);
  if (left) return { error: `মেলার গুদামে আগের ${left}টা বই এখনো রয়ে গেছে। আগে সেগুলো প্রধান গুদামে ট্রান্সফার করুন।` };
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const place = String(fd.get("place") ?? "").trim().slice(0, 200) || null;
  const manager = String(fd.get("manager") ?? "").trim().slice(0, 120) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const start = String(fd.get("start") ?? ""), end = String(fd.get("end") ?? "");
  const tier = String(fd.get("tier") ?? "");
  // প্রতি বছর একই থাকা নাম (গুদাম ও কাস্টমারের), যেমন "তাবলীগী ইজতেমা" — সাল ছাড়া
  const series = String(fd.get("series") ?? "").trim().slice(0, 120);
  if (!name) return { error: "মেলার নাম দিন" };
  if (!isDate(start)) return { error: "শুরুর তারিখ দিন" };
  if (end && (!isDate(end) || end < start)) return { error: "শেষের তারিখ শুরুর আগে হতে পারে না" };
  if (tier && !TIER_KEYS.includes(tier)) return { error: "প্রাইস লিস্ট বাছুন" };
  const [fid] = await nextIds("fairs");
  await db.batch(
    asBatch([
      db.execute(sql`insert into fairs (id, name, place, start_date, end_date, manager, note, warehouse_id, home_warehouse_id, discount_pct, created_by, customer_id, price_tier)
        values (${fid}, ${name}, ${place}, ${start}::date, ${end || null}::date, ${manager}, ${note}, ${prev.warehouse_id}, ${prev.home_warehouse_id}, 0, ${user.id}, ${prev.customer_id}, ${tier || null})`),
      db.execute(sql`update warehouses set active = true, address = coalesce(${place}, address), updated_at = now()
        ${series ? sql`, name = ${`মেলা: ${series}`}, name_bn = ${`মেলা: ${series}`}` : sql``} where id = ${prev.warehouse_id}`),
      ...(series && prev.customer_id ? [db.execute(sql`update customers set name = ${`বইমেলা: ${series}`}, updated_at = now() where id = ${prev.customer_id}`)] : []),
      db.execute(sql`insert into user_warehouses (user_id, warehouse_id) values (${user.id}, ${prev.warehouse_id}) on conflict do nothing`),
    ]),
  );
  revalidatePath("/fairs");
  redirect(`/fairs/${fid}?ok=reopened`);
}

/* ---------- মেলার পাতা থেকে খরচের কাজ (শুধু চলমান মেলায়) ---------- */

async function openFairFor(fd: FormData, perm: string) {
  const user = await requireUser();
  const f = await getFair(Number(fd.get("fairId")));
  if (!f) redirect("/fairs");
  if (f.status !== "open" || !user.perms.has(perm)) redirect(`/fairs/${f.id}?err=exp#exp`);
  return { user, f };
}

/** খরচ বাতিল (হিসাব থেকে উঠে যায়, ভাউচারের রেকর্ড থাকে) */
export async function voidFairExpense(fd: FormData) {
  const { f } = await openFairFor(fd, "vouchers.void");
  const vid = Number(fd.get("voucherId")) || 0;
  const dep = ((await db.execute(sql`select kind from vouchers where id = ${vid}`)).rows[0] as { kind: string } | undefined)?.kind === "receive";
  await db.execute(sql`update vouchers set status = 'void', updated_at = now() where (id = ${vid} or linked_id = ${vid}) and status = 'posted'
    and ${vid} in (select id from vouchers where fair_id = ${f.id})`);
  revalidatePath(`/fairs/${f.id}`);
  revalidatePath("/vouchers");
  redirect(dep ? `/fairs/${f.id}?ok=dep_void#dep` : `/fairs/${f.id}?ok=exp_void#exp`);
}

/** ভুল করে মেলায় জোড়া খরচ: মেলা থেকে সরিয়ে সাধারণ খরচ */
export async function unlinkFairExpense(fd: FormData) {
  const { f } = await openFairFor(fd, "vouchers.create");
  await db.execute(sql`update vouchers set fair_id = null where id = ${Number(fd.get("voucherId")) || 0} and fair_id = ${f.id}`);
  revalidatePath(`/fairs/${f.id}`);
  redirect(`/fairs/${f.id}?ok=exp_unlink#exp`);
}

/** সাধারণ খরচ হিসেবে লেখা খরচগুলো এই মেলার খরচ বানানো */
export async function attachFairExpenses(fd: FormData) {
  const { f } = await openFairFor(fd, "vouchers.create");
  const ids = fd.getAll("voucherId").map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 200);
  if (ids.length)
    await db.execute(sql`update vouchers set fair_id = ${f.id} where id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})
      and kind = 'expense' and status = 'posted' and fair_id is null`);
  revalidatePath(`/fairs/${f.id}`);
  redirect(`/fairs/${f.id}?ok=exp_attach#exp`);
}
