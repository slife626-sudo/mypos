"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { stockMovements, transferLines, transfers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { parseQty, qtyStr } from "@/lib/amount";
import { asBatch } from "@/lib/doc-actions";
import { canUseWarehouse, isDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { attachReady } from "@/lib/attachments";
import { expandStock, movementRows, type StockLine } from "@/lib/stock-expand";
import type { ActionState } from "@/components/DocEditor";
import type { BatchItem } from "drizzle-orm/batch";

const refresh = (id: number) => {
  revalidatePath("/transfers");
  revalidatePath("/transfers/receive");
  revalidatePath(`/transfers/${id}`);
  revalidatePath("/inventory");
};

/**
 * ট্রান্সফার গ্রহণ (Receive)
 * - প্রতিটা লাইনে কত পাওয়া গেছে (পাঠানোর চেয়ে বেশি নয়)
 * - যা পাওয়া গেছে তা গন্তব্যের স্টকে যোগ
 * - ঘাটতি থাকলে সেটা প্রেরকের (উৎস) স্টকে ফেরত যায়
 */
export async function receiveTransfer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { lang } = await getT();
  const bn = lang === "bn";
  if (!user.perms.has("transfers.receive") && !user.perms.has("transfers.manage"))
    return { error: bn ? "ট্রান্সফার গ্রহণের অনুমতি আপনার নেই" : "You are not allowed to receive transfers" };

  let p: { id?: unknown; date?: unknown; note?: unknown; lines?: { lineId: unknown; qty: unknown }[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: bn ? "ফর্মের তথ্য পড়া যায়নি, পেইজ রিফ্রেশ করুন" : "Could not read the form; refresh" };
  }
  const id = Number(p.id);
  if (!Number.isInteger(id) || id <= 0) return { error: "?" };
  if (!isDate(p.date)) return { error: bn ? "গ্রহণের তারিখ দিন" : "Enter the receive date" };
  const date = p.date;

  const [t] = await db.select().from(transfers).where(eq(transfers.id, id));
  if (!t) return { error: bn ? "ট্রান্সফার পাওয়া যায়নি" : "Transfer not found" };
  if (t.status !== "pending") return { error: bn ? "এই ট্রান্সফার আগেই গ্রহণ বা বাতিল হয়েছে" : "This transfer is already received or cancelled" };
  if (!(await canUseWarehouse(user, t.toWarehouseId)))
    return { error: bn ? "গন্তব্য ওয়্যারহাউসে কাজ করার অনুমতি আপনার নেই" : "You are not assigned to the destination warehouse" };
  if (date < t.docDate) return { error: bn ? "গ্রহণের তারিখ পাঠানোর তারিখের আগে হতে পারে না" : "Receive date cannot be before the transfer date" };

  const lines = await db.select().from(transferLines).where(eq(transferLines.transferId, id));
  const given = new Map<number, bigint>();
  for (const l of Array.isArray(p.lines) ? p.lines : []) {
    const q = parseQty(l.qty);
    if (q === null || q < 0n) return { error: bn ? "পাওয়া পরিমাণ ঠিক নেই" : "Invalid received quantity" };
    given.set(Number(l.lineId), q);
  }

  const got: StockLine[] = [];
  const short: StockLine[] = [];
  const updates: { id: number; rec: bigint }[] = [];
  for (const l of lines) {
    const sent = parseQty(l.qty) ?? 0n;
    const rec = given.has(l.id) ? given.get(l.id)! : sent;
    if (rec > sent) return { error: bn ? "পাঠানোর চেয়ে বেশি গ্রহণ করা যায় না" : "Cannot receive more than was sent" };
    updates.push({ id: l.id, rec });
    if (rec > 0n) got.push({ itemId: l.itemId, qtyMilli: rec, unitCost: String(l.unitCost), barcode: l.barcode });
    if (sent - rec > 0n) short.push({ itemId: l.itemId, qtyMilli: sent - rec, unitCost: String(l.unitCost), barcode: l.barcode });
  }

  // একসাথে দুজন গ্রহণ করলে যেন দুবার স্টক না ঢোকে: আগে স্ট্যাটাস বদলানো (শুধু pending থাকলে)
  const claimed = await db
    .update(transfers)
    .set({
      status: "received",
      receivedDate: date,
      receivedAt: new Date(),
      receivedBy: user.id,
      receiveNote: String(p.note ?? "").trim().slice(0, 2000) || null,
      updatedAt: new Date(),
    })
    .where(and(eq(transfers.id, id), eq(transfers.status, "pending")))
    .returning({ id: transfers.id });
  if (!claimed.length) return { error: bn ? "এই ট্রান্সফার এইমাত্র অন্য কেউ গ্রহণ করেছে" : "Someone else just received this transfer" };

  try {
    const [inRows, backRows] = await Promise.all([expandStock(got), expandStock(short)]);
    const mv = [...movementRows(inRows, t.toWarehouseId, 1, "transfer", id, date), ...movementRows(backRows, t.fromWarehouseId, 1, "transfer", id, date)];
    const ops: BatchItem<"pg">[] = updates.map((u) => db.update(transferLines).set({ receivedQty: qtyStr(u.rec) }).where(eq(transferLines.id, u.id)));
    if (mv.length) ops.push(db.insert(stockMovements).values(mv));
    if (ops.length) await db.batch(asBatch(ops));
  } catch (e) {
    // স্টক লেখা ব্যর্থ হলে আবার "পথে আছে" অবস্থায় ফেরানো
    await db
      .update(transfers)
      .set({ status: "pending", receivedDate: null, receivedAt: null, receivedBy: null, receiveNote: null })
      .where(eq(transfers.id, id));
    throw e;
  }

  refresh(id);
  redirect(`/transfers/${id}?ok=received`);
}

/** পথে থাকা ট্রান্সফার বাতিল: উৎস থেকে কমানো স্টক ফেরত যায় */
export async function cancelTransfer(fd: FormData) {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) redirect("/transfers");
  if (!user.perms.has("transfers.manage")) redirect(`/transfers/${id}?err=perm`);
  const [t] = await db.select().from(transfers).where(eq(transfers.id, id));
  if (!t || t.status !== "pending") redirect(`/transfers/${id}?err=state`);
  if (!(await canUseWarehouse(user, t.fromWarehouseId))) redirect(`/transfers/${id}?err=perm`);
  const done = await db
    .update(transfers)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(transfers.id, id), eq(transfers.status, "pending")))
    .returning({ id: transfers.id });
  if (done.length) {
    await db.execute(sql`delete from stock_movements where ref_type = 'transfer' and ref_id = ${id}`);
  }
  refresh(id);
  redirect(`/transfers/${id}?ok=cancelled`);
}

/**
 * ট্রান্সফার মুছে ফেলা (শুধু সুপার অ্যাডমিন): দুই দিকের স্টকের হিসাব উঠে যায়, যেন ট্রান্সফারটা হয়ইনি।
 * গন্তব্যে বই আগেই বিক্রি বা অন্যত্র চলে গেলে (স্টক ঋণাত্মক হয়ে যাবে) অথবা বন্ধ হওয়া মেলার হিসাবের অংশ হলে মোছা যায় না।
 */
export async function deleteTransfer(fd: FormData) {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) redirect("/transfers");
  if (!user.isSuperadmin) redirect(`/transfers/${id}?err=perm`);
  const [t] = await db.select().from(transfers).where(eq(transfers.id, id));
  if (!t) redirect("/transfers");
  const fairsOn = await db.execute(sql`select to_regclass('public.fairs') is not null as ok`);
  if ((fairsOn.rows[0] as { ok: boolean }).ok) {
    // বন্ধ মেলার ফেরত ট্রান্সফার, বা বন্ধ মেলা চলার সময়ের ট্রান্সফার: মেলার চূড়ান্ত হিসাব এর উপর দাঁড়িয়ে
    const r = await db.execute(sql`select 1 from fairs f where f.return_transfer_id = ${id}
      or (f.status = 'closed' and f.warehouse_id in (${t.fromWarehouseId}, ${t.toWarehouseId})
          and ${t.createdAt}::timestamptz >= f.created_at and ${t.createdAt}::timestamptz <= f.closed_at + interval '1 minute') limit 1`);
    if (r.rows.length) redirect(`/transfers/${id}?err=fair`);
  }
  // গন্তব্যে যোগ হওয়া বই এখনো সেখানে আছে কিনা
  const short = await db.execute(sql`
    with m as (select item_id, coalesce(barcode, '') as bc, sum(qty) as q from stock_movements
      where ref_type = 'transfer' and ref_id = ${id} and warehouse_id = ${t.toWarehouseId} and qty > 0 group by 1, 2)
    select coalesce(nullif(i.name_bn, ''), i.name) as name from m join items i on i.id = m.item_id
    where (select coalesce(sum(s.qty), 0) from stock_movements s where s.warehouse_id = ${t.toWarehouseId} and s.item_id = m.item_id and coalesce(s.barcode, '') = m.bc) < m.q - 0.0005
    limit 3`);
  if (short.rows.length) redirect(`/transfers/${id}?err=used&book=${encodeURIComponent((short.rows as { name: string }[]).map((x) => x.name).join(", "))}`);
  const lists = await db.execute(sql`select to_regclass('public.fair_lists') is not null as ok`);
  await db.batch([
    db.execute(sql`delete from stock_movements where ref_type = 'transfer' and ref_id = ${id}`),
    ...((lists.rows[0] as { ok: boolean }).ok ? [db.execute(sql`update fair_lists set transfer_id = null, status = 'cancelled', updated_at = now() where transfer_id = ${id}`)] : []),
    ...((await attachReady()) ? [db.execute(sql`delete from doc_attachments where ref_type = 'transfer' and ref_id = ${id}`)] : []),
    db.delete(transfers).where(eq(transfers.id, id)),
  ]);
  refresh(id);
  revalidatePath("/fairs");
  redirect(`/transfers?ok=deleted`);
}
