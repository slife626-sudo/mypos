"use server";

import { fairOfWarehouse } from "@/lib/fairs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { parseQty, qtyStr } from "@/lib/amount";
import { items, requisitions, stockAdjustmentLines, stockAdjustments, stockMovements, transferLines, transfers } from "@/db/schema";
import { requirePerm, requireUser } from "@/lib/auth";
import type { BatchItem } from "drizzle-orm/batch";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { docMsg, closedBarcodeMsg, normBarcodes, parseDocPayload } from "@/lib/doc-input";
import { stockShortages } from "@/lib/stock-check";
import { asBatch } from "@/lib/doc-actions";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";

/**
 * ওয়্যারহাউস ট্রান্সফার: যেখান থেকে স্টক কমে, যেখানে বাড়ে।
 * যেখান থেকে যাচ্ছে সেখানে যতটা স্টক আছে তার বেশি পাঠানো যায় না।
 */
export async function createTransfer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { lang } = await getT();
  // রিকুইজিশন অনুযায়ী পাঠালে: যার কাছে চাওয়া সেই শাখার অনুমতি থাকলেই হবে (requisitions.approve)
  const reqId = Number(fd.get("reqId")) || 0;
  const bn = lang === "bn";
  let p: { docDate?: unknown; from?: unknown; to?: unknown; note?: unknown; lines?: { itemId: unknown; qty: unknown; condition?: unknown; barcode?: unknown }[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: docMsg("bad", lang) };
  }
  if (!isDate(p.docDate)) return { error: docMsg("date", lang) };
  const from = Number(p.from), to = Number(p.to);
  if (!Number.isInteger(from) || from <= 0) return { error: docMsg("wh", lang) };
  if (!Number.isInteger(to) || to <= 0 || to === from) return { error: docMsg("toWh", lang) };

  // একই বই (একই বারকোড) একাধিকবার থাকলে অবস্থা অনুযায়ী যোগ
  const merged = new Map<string, { itemId: number; qtyMilli: bigint; condition: "good" | "damaged"; barcode: string | null }>();
  const raw = Array.isArray(p.lines) ? p.lines : [];
  if (!raw.length) return { error: docMsg("noLines", lang) };
  if (raw.length > 500) return { error: docMsg("tooMany", lang) };
  for (let i = 0; i < raw.length; i++) {
    const itemId = Number(raw[i].itemId);
    const q = parseQty(raw[i].qty);
    if (!Number.isInteger(itemId) || itemId <= 0 || q === null || q <= 0n) return { error: docMsg("qty", lang, i + 1) };
    const condition = raw[i].condition === "damaged" ? "damaged" : "good";
    const barcode = String(raw[i].barcode ?? "").trim().slice(0, 64) || null;
    const k = `${itemId}:${condition}:${barcode ?? ""}`;
    const cur = merged.get(k);
    merged.set(k, { itemId, qtyMilli: (cur?.qtyMilli ?? 0n) + q, condition, barcode });
  }
  const lines = [...merged.values()];
  const ids = [...new Set(lines.map((l) => l.itemId))];

  // দ্রুত সেভ: রিকুইজিশন, শাখার অনুমতি, বারকোড আর বইয়ের তথ্য — সব একসাথে খোঁজা
  const [reqRows, fromOk, toOk, bcs, found, closedMsg] = await Promise.all([
    reqId ? db.select().from(requisitions).where(eq(requisitions.id, reqId)) : Promise.resolve([] as (typeof requisitions.$inferSelect)[]),
    canUseWarehouse(user, from),
    canUseWarehouse(user, to),
    normBarcodes(lines),
    db
      .select({ id: items.id, name: items.name, cost: items.purchasePrice, price: items.salePrice })
      .from(items)
      .where(and(inArray(items.id, ids), eq(items.active, true))),
    closedBarcodeMsg(lines),
  ]);
  if (closedMsg) return { error: closedMsg };
  const req = reqRows[0];
  if (reqId && (!req || req.status !== "open")) return { error: bn ? "রিকুইজিশনটি আর খোলা নেই" : "Requisition is not open" };
  if (!user.perms.has("transfers.manage") && !(req && user.perms.has("requisitions.approve"))) return { error: docMsg("whAccess", lang) };
  if (req) {
    if (req.supplyWarehouseId !== from || req.reqWarehouseId !== to) return { error: bn ? "রিকুইজিশনের শাখা মিলছে না" : "Warehouses don't match the requisition" };
    if (!fromOk) return { error: docMsg("whAccess", lang) };
  } else if (!fromOk || !toOk) return { error: docMsg("whAccess", lang) };

  // বারকোড আইটেমের নিজের না হলে মূল বারকোড
  lines.forEach((l, i) => (l.barcode = bcs[i]));
  if (found.length !== ids.length) return { error: docMsg("item", lang) };
  const byId = new Map(found.map((f) => [f.id, f]));

  // স্টক যাচাই (প্যাকেজ হলে উপাদানগুলো; বারকোড ধরে আলাদা) — দুটো একসাথে
  const [moved, short] = await Promise.all([
    expandStock(lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: String(byId.get(l.itemId)!.cost), barcode: l.barcode }))),
    stockShortages(lines, from),
  ]);
  if (short.length) {
    const r = short[0];
    return {
      error: bn
        ? `"${r.name}" — পাঠানোর ওয়্যারহাউসে আছে ${Number(r.have)}, পাঠাতে চাইছেন ${Number(r.need)}`
        : `"${r.name}" — only ${Number(r.have)} in stock at the source, tried ${Number(r.need)}`,
    };
  }

  const docDate = p.docDate as string;
  const note = String(p.note ?? "").trim().slice(0, 2000) || null;
  const [id, toFair] = await Promise.all([nextIds("transfers").then((x) => x[0]), fairOfWarehouse(to)]);
  // বইমেলায় শুধু চূড়ান্ত করা পাঠানোর তালিকা থেকেই বই যায় (খসড়া → চূড়ান্ত → পাঠানো)।
  // তালিকাটা আগে "পাঠানো" করে নেওয়া, যাতে দুবার চাপলেও দুবার না যায়
  const listId = toFair ? Number(fd.get("fairListId")) || 0 : 0;
  if (toFair) {
    if (!listId) return { error: bn ? "মেলায় বই পাঠাতে মেলার পাতা থেকে পাঠানোর তালিকা বানিয়ে চূড়ান্ত করুন" : "Send books to a fair from a finalised list on the fair page" };
    const claim = await db.execute(sql`update fair_lists set status = 'sent', sent_by = ${user.id}, sent_at = now(), transfer_id = null
      where id = ${listId} and fair_id = ${toFair} and status = 'final' returning id`);
    if (!claim.rows.length) return { error: bn ? "তালিকাটা আর চূড়ান্ত অবস্থায় নেই (হয়তো আগেই পাঠানো হয়েছে)" : "List is no longer final" };
  }
  // পাঠানোর সাথে সাথে শুধু উৎস থেকে স্টক কমে; গন্তব্যে যোগ হবে গ্রহণ (Receive) করলে।
  // বইমেলার গুদামে পাঠালে সাথে সাথেই গ্রহণ (মেলায় আলাদা করে গ্রহণ করার কেউ থাকে না)
  const tRows = [...movementRows(moved, from, -1, "transfer", id, docDate), ...(toFair ? movementRows(moved, to, 1, "transfer", id, docDate) : [])];
  const tStock: BatchItem<"pg">[] = tRows.length ? [db.insert(stockMovements).values(tRows)] : [];
  const batch = db.batch(
    asBatch([
      db.insert(transfers).values({
        id,
        docDate,
        fromWarehouseId: from,
        toWarehouseId: to,
        note,
        status: toFair ? "received" : "pending",
        ...(toFair ? { receivedDate: docDate, receivedAt: new Date(), receivedBy: user.id } : {}),
        requisitionId: req ? req.id : null,
        createdBy: user.id,
      }),
      db.insert(transferLines).values(
        lines.map((l) => ({
          transferId: id,
          itemId: l.itemId,
          qty: qtyStr(l.qtyMilli),
          ...(toFair ? { receivedQty: qtyStr(l.qtyMilli) } : {}),
          condition: l.condition,
          salePrice: String(byId.get(l.itemId)!.price),
          unitCost: String(byId.get(l.itemId)!.cost),
          barcode: l.barcode,
        })),
      ),
      ...tStock,
      ...(listId ? [db.execute(sql`update fair_lists set transfer_id = ${id} where id = ${listId}`)] : []),
    ]),
  );
  // পাঠানো ব্যর্থ হলে তালিকা আবার চূড়ান্ত অবস্থায়
  await batch.catch(async (e) => {
    if (listId) await db.execute(sql`update fair_lists set status = 'final', sent_by = null, sent_at = null where id = ${listId} and transfer_id is null`);
    throw e;
  });
  revalidatePath("/transfers");
  revalidatePath("/transfers/receive");
  revalidatePath("/inventory");
  if (req) revalidatePath("/requisitions");
  if (toFair) {
    revalidatePath(`/fairs/${toFair}`);
    redirect(`/fairs/${toFair}?ok=sent`);
  }
  redirect(`/transfers/${id}?ok=saved`);
}

/** ওপেনিং স্টক / গণনার পর সমন্বয় — পরিমাণ + বা − */
export async function createAdjustment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("inventory.adjust");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "adjust", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  if (!(await canUseWarehouse(user, d.warehouseId))) return { error: docMsg("whAccess", lang) };

  const [id] = await nextIds("stock_adjustments");
  // সমন্বয়ে পরিমাণ + বা − হতে পারে, তাই চিহ্নসহ রাখা হয় (sign = 1)
  const aRows = movementRows(
    await expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.unitPrice, barcode: l.barcode }))),
    d.warehouseId,
    1,
    "adjust",
    id,
    d.docDate,
  );
  const aStock: BatchItem<"pg">[] = aRows.length ? [db.insert(stockMovements).values(aRows)] : [];
  await db.batch(
    asBatch([
      db.insert(stockAdjustments).values({ id, docDate: d.docDate, warehouseId: d.warehouseId, kind: d.adjustKind, note: d.note, createdBy: user.id }),
      db.insert(stockAdjustmentLines).values(d.lines.map((l) => ({ adjustmentId: id, itemId: l.itemId, qty: l.qty, unitCost: l.unitPrice, barcode: l.barcode }))),
      ...aStock,
    ]),
  );
  revalidatePath("/inventory");
  redirect(`/inventory/adjustments/${id}?ok=saved`);
}
