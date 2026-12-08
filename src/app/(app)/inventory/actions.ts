"use server";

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
import { docMsg, parseDocPayload } from "@/lib/doc-input";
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
  const [req] = reqId ? await db.select().from(requisitions).where(eq(requisitions.id, reqId)) : [];
  if (reqId && (!req || req.status !== "open")) return { error: lang === "bn" ? "রিকুইজিশনটি আর খোলা নেই" : "Requisition is not open" };
  if (!user.perms.has("transfers.manage") && !(req && user.perms.has("requisitions.approve"))) return { error: docMsg("whAccess", lang) };
  const bn = lang === "bn";
  let p: { docDate?: unknown; from?: unknown; to?: unknown; note?: unknown; lines?: { itemId: unknown; qty: unknown; condition?: unknown }[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: docMsg("bad", lang) };
  }
  if (!isDate(p.docDate)) return { error: docMsg("date", lang) };
  const from = Number(p.from), to = Number(p.to);
  if (!Number.isInteger(from) || from <= 0) return { error: docMsg("wh", lang) };
  if (!Number.isInteger(to) || to <= 0 || to === from) return { error: docMsg("toWh", lang) };
  if (req) {
    if (req.supplyWarehouseId !== from || req.reqWarehouseId !== to) return { error: lang === "bn" ? "রিকুইজিশনের শাখা মিলছে না" : "Warehouses don't match the requisition" };
    if (!(await canUseWarehouse(user, from))) return { error: docMsg("whAccess", lang) };
  } else if (!(await canUseWarehouse(user, from)) || !(await canUseWarehouse(user, to))) return { error: docMsg("whAccess", lang) };

  // একই বই একাধিকবার থাকলে অবস্থা অনুযায়ী যোগ
  const merged = new Map<string, { itemId: number; qtyMilli: bigint; condition: "good" | "damaged" }>();
  const raw = Array.isArray(p.lines) ? p.lines : [];
  if (!raw.length) return { error: docMsg("noLines", lang) };
  if (raw.length > 500) return { error: docMsg("tooMany", lang) };
  for (let i = 0; i < raw.length; i++) {
    const itemId = Number(raw[i].itemId);
    const q = parseQty(raw[i].qty);
    if (!Number.isInteger(itemId) || itemId <= 0 || q === null || q <= 0n) return { error: docMsg("qty", lang, i + 1) };
    const condition = raw[i].condition === "damaged" ? "damaged" : "good";
    const k = `${itemId}:${condition}`;
    const cur = merged.get(k);
    merged.set(k, { itemId, qtyMilli: (cur?.qtyMilli ?? 0n) + q, condition });
  }
  const lines = [...merged.values()];
  const ids = [...new Set(lines.map((l) => l.itemId))];
  const found = await db
    .select({ id: items.id, name: items.name, cost: items.purchasePrice, price: items.salePrice })
    .from(items)
    .where(and(inArray(items.id, ids), eq(items.active, true)));
  if (found.length !== ids.length) return { error: docMsg("item", lang) };
  const byId = new Map(found.map((f) => [f.id, f]));

  // স্টক যাচাই (প্যাকেজ হলে উপাদানগুলো)
  const moved = await expandStock(lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: String(byId.get(l.itemId)!.cost) })));
  const need = new Map<number, bigint>();
  for (const m of moved) need.set(m.itemId, (need.get(m.itemId) ?? 0n) + m.qtyMilli);
  if (need.size) {
    const res = await db.execute(sql`
      select i.id, i.name,
             coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${from}), 0)::text as q
      from items i
      where i.id in (${sql.join([...need.keys()].map((x) => sql`${x}`), sql`, `)})`);
    for (const r of res.rows as { id: number; name: string; q: string }[]) {
      const st = parseQty(r.q) ?? 0n;
      const q = need.get(Number(r.id)) ?? 0n;
      if (st < q) {
        return {
          error: bn
            ? `"${r.name}" — পাঠানোর ওয়্যারহাউসে আছে ${qtyStr(st)}, পাঠাতে চাইছেন ${qtyStr(q)}`
            : `"${r.name}" — only ${qtyStr(st)} in stock at the source, tried ${qtyStr(q)}`,
        };
      }
    }
  }

  const docDate = p.docDate as string;
  const note = String(p.note ?? "").trim().slice(0, 2000) || null;
  const [id] = await nextIds("transfers");
  // পাঠানোর সাথে সাথে শুধু উৎস থেকে স্টক কমে; গন্তব্যে যোগ হবে গ্রহণ (Receive) করলে
  const tRows = movementRows(moved, from, -1, "transfer", id, docDate);
  const tStock: BatchItem<"pg">[] = tRows.length ? [db.insert(stockMovements).values(tRows)] : [];
  await db.batch(
    asBatch([
      db.insert(transfers).values({ id, docDate, fromWarehouseId: from, toWarehouseId: to, note, status: "pending", requisitionId: req ? req.id : null, createdBy: user.id }),
      db.insert(transferLines).values(
        lines.map((l) => ({
          transferId: id,
          itemId: l.itemId,
          qty: qtyStr(l.qtyMilli),
          condition: l.condition,
          salePrice: String(byId.get(l.itemId)!.price),
          unitCost: String(byId.get(l.itemId)!.cost),
        })),
      ),
      ...tStock,
    ]),
  );
  revalidatePath("/transfers");
  revalidatePath("/transfers/receive");
  revalidatePath("/inventory");
  if (req) revalidatePath("/requisitions");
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
    await expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.unitPrice }))),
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
      db.insert(stockAdjustmentLines).values(d.lines.map((l) => ({ adjustmentId: id, itemId: l.itemId, qty: l.qty, unitCost: l.unitPrice }))),
      ...aStock,
    ]),
  );
  revalidatePath("/inventory");
  redirect(`/inventory/adjustments/${id}?ok=saved`);
}
