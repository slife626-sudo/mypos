"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { saleDrafts, saleLines, saleReturnLines, saleReturns, sales, stockMovements } from "@/db/schema";
import { stockShortages, type Shortage } from "@/lib/stock-check";
import { DRAFT_SOURCES } from "@/lib/draft-sources";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney } from "@/lib/amount";
import { saleChargeLeft } from "@/lib/sale-return";
import { expandStock, movementRows } from "@/lib/stock-expand";
import { canUseWarehouse, nextIds } from "@/lib/docs";
import { docMsg, parseDocPayload, type ParsedDoc } from "@/lib/doc-input";
import { asBatch, parseReturnPayload, partyExists, returnedSoFar } from "@/lib/doc-actions";
import { getT } from "@/lib/i18n";
import { splitOps } from "@/lib/pay-split-server";
import { courierFromForm, normShip, readShipForm } from "@/lib/shipping";
import { courierFlagOps } from "@/lib/courier";
import type { ActionState } from "@/components/DocEditor";

const M = {
  customer: { bn: "কাস্টমার পাওয়া যায়নি বা নিষ্ক্রিয়", en: "Customer not found or inactive" },
  notFound: { bn: "ইনভয়েস পাওয়া যায়নি", en: "Invoice not found" },
  voided: { bn: "বাতিল ইনভয়েস পরিবর্তন করা যায় না", en: "A voided invoice cannot be changed" },
  hasReturns: {
    bn: "এই ইনভয়েসে ফেরত আছে — পরিবর্তন বা বাতিল করা যাবে না",
    en: "This invoice has returns — it cannot be modified or voided",
  },
};

/** বিক্রির স্টক লাইন (প্যাকেজ হলে উপাদান) — যাচাইয়ের সাথে একসাথে আগেই বের করে রাখা যায় */
const saleStock = (d: ParsedDoc) => expandStock(d.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.itemCost, barcode: l.barcode })));

async function lineAndStockOps(saleId: number, d: ParsedDoc, pre?: Awaited<ReturnType<typeof saleStock>>): Promise<BatchItem<"pg">[]> {
  const ops: BatchItem<"pg">[] = [
    db.insert(saleLines).values(
      d.lines.map((l) => ({
        saleId,
        itemId: l.itemId,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discount: l.discount,
        lineTotal: l.lineTotal,
        unitCost: l.itemCost,
        priceTier: l.priceTier,
        remarks: l.remarks,
        barcode: l.barcode,
      })),
    ),
  ];
  // প্যাকেজ হলে উপাদানগুলোর স্টক কমে, সার্ভিসের স্টক নেই
  const stock = pre ?? (await saleStock(d));
  const rows = movementRows(stock, d.warehouseId, -1, "sale", saleId, d.docDate);
  if (rows.length) ops.push(db.insert(stockMovements).values(rows));
  return ops;
}

export async function createSale(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.create");
  const { lang } = await getT();
  const parsed = await parseDocPayload(fd, "sale", lang);
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  // যাচাই আর স্টকের হিসাব একসাথে — একটার পর একটা করলে সেভ ধীর হয়
  const [whOk, partyOk, short, stock] = await Promise.all([
    canUseWarehouse(user, d.warehouseId),
    partyExists("customer", d.partyId),
    stockShortages(d.lines, d.warehouseId),
    saleStock(d),
  ]);
  if (!whOk) return { error: docMsg("whAccess", lang) };
  if (!partyOk) return { error: M.customer[lang] };
  if (short.length) return { error: shortMsg(short, lang) };

  const [id] = await nextIds("sales");
  const draftId = Number(fd.get("draftId")) || 0;
  const fairId = Number(fd.get("fairId")) || 0;
  await db.batch(
    asBatch([
      db.insert(sales).values({
        id,
        docDate: d.docDate,
        warehouseId: d.warehouseId,
        customerId: d.partyId,
        subtotal: d.subtotal,
        discount: d.discount,
        serviceCharge: d.serviceCharge,
        total: d.total,
        roundOff: d.roundOff,
        paid: d.paid,
        paymentMethod: d.paymentMethod,
        note: d.note,
        ...readShipForm(fd),
        createdBy: user.id,
      }),
      ...(await lineAndStockOps(id, d, stock)),
      ...(await splitOps("sales", id, d.paySplit)),
      ...(await courierFlagOps(id, courierFromForm(fd))),
      // ড্রাফট থেকে এলে ড্রাফটটা মুছে যায়
      ...(draftId ? [db.delete(saleDrafts).where(eq(saleDrafts.id, draftId))] : []),
      // বইমেলা বন্ধের বিল: মেলাটাও বন্ধ (শুধু ওই মেলার গুদামের বিল হলে)
      ...(fairId
        ? [
            db.execute(sql`update fairs set sale_id = ${id}, status = 'closed', closed_at = now(), closed_by = ${user.id},
                expected = ${String(fd.get("fairExpected") ?? "0")}::numeric, received = ${String(fd.get("fairReceived") ?? "0")}::numeric
              where id = ${fairId} and status = 'open' and sale_id is null and warehouse_id = ${d.warehouseId}`),
            db.execute(sql`update warehouses set active = false where id = ${d.warehouseId} and code like 'FAIR-%'`),
          ]
        : []),
    ]),
  );
  revalidatePath("/sales");
  revalidatePath("/sales/drafts");
  if (fairId) {
    revalidatePath("/fairs");
    redirect(`/fairs/${fairId}?ok=closed`);
  }
  redirect(`/sales/${id}?ok=saved`);
}

/** স্টক কম থাকলে কোন বই কত আছে / কত লাগবে */
function shortMsg(short: Shortage[], lang: "bn" | "en") {
  const list = short
    .slice(0, 8)
    .map((x) => (lang === "bn" ? `"${x.name}" (আছে ${Number(x.have)}, লাগবে ${Number(x.need)})` : `"${x.name}" (have ${Number(x.have)}, need ${Number(x.need)})`))
    .join(", ");
  return lang === "bn"
    ? `স্টকে নেই/কম: ${list}${short.length > 8 ? ` … আরও ${short.length - 8}টি` : ""}। স্টক ঠিক করে আবার চেষ্টা করুন, অথবা ড্রাফট হিসেবে সেভ করুন।`
    : `Not enough stock: ${list}${short.length > 8 ? ` … ${short.length - 8} more` : ""}. Fix stock and retry, or save as draft.`;
}

/** ড্রাফট সেভ (নতুন বা আগেরটা আপডেট) — স্টক/হিসাবে কোনো প্রভাব নেই */
export async function saveSaleDraft(input: { draftId: number | null; data: unknown }): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const user = await requirePerm("sales.create");
  const d = (input.data ?? {}) as { partyId?: unknown; note?: unknown; lines?: unknown[]; total?: unknown; source?: unknown; contact?: unknown; ship?: unknown };
  const lines = Array.isArray(d.lines) ? d.lines : [];
  if (!lines.length) return { ok: false, error: "অন্তত একটা আইটেম যোগ করুন" };
  const json = JSON.stringify(input.data);
  if (json.length > 500_000) return { ok: false, error: "ড্রাফট অনেক বড়" };
  const source = DRAFT_SOURCES.some((x) => x.key === d.source) ? String(d.source) : "manual";
  // ড্রাফটে ওয়্যারহাউস থাকে না — যে ফাইনাল করবে তার ওয়্যারহাউস থেকে স্টক যাবে
  const values = {
    warehouseId: null,
    customerId: Number(d.partyId) || null,
    data: JSON.parse(json),
    itemCount: lines.length,
    total: (Math.round((Number(d.total) || 0) * 100) / 100).toFixed(2),
    note: String(d.note ?? "").slice(0, 500) || null,
    source,
    contact: String(d.contact ?? "").trim().slice(0, 200) || shipContact(d) || null,
    createdBy: user.id,
    updatedAt: new Date(),
  };
  let id = Number(input.draftId) || 0;
  if (id) {
    const r = await db.update(saleDrafts).set(values).where(eq(saleDrafts.id, id)).returning({ id: saleDrafts.id });
    if (!r.length) id = 0;
  }
  if (!id) {
    const [r] = await db.insert(saleDrafts).values(values).returning({ id: saleDrafts.id });
    id = r.id;
  }
  revalidatePath("/sales/drafts");
  return { ok: true, id };
}

/** ড্রাফটে যোগাযোগ খালি হলে শিপিংয়ের প্রাপক থেকে */
function shipContact(d: { ship?: unknown }) {
  const v = normShip(d.ship);
  if (!v.on) return "";
  return [v.name, v.phone, v.address].filter(Boolean).join(", ").slice(0, 200);
}

export async function deleteSaleDraft(fd: FormData) {
  await requirePerm("sales.create");
  const id = Number(fd.get("id"));
  if (Number.isInteger(id) && id > 0) await db.delete(saleDrafts).where(eq(saleDrafts.id, id));
  revalidatePath("/sales/drafts");
  redirect("/sales/drafts?ok=deleted");
}

async function loadEditable(id: number, lang: "bn" | "en") {
  const [s] = await db.select().from(sales).where(eq(sales.id, id));
  if (!s) return { error: M.notFound[lang] };
  if (s.status !== "posted") return { error: M.voided[lang] };
  const [r] = await db.select({ id: saleReturns.id }).from(saleReturns).where(eq(saleReturns.saleId, id)).limit(1);
  if (r) return { error: M.hasReturns[lang] };
  return { sale: s };
}

/** Sale Modify — পুরনো লাইন ও স্টক মুছে নতুন করে লেখা, সব এক ট্রানজেকশনে */
export async function updateSale(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.modify");
  const { lang } = await getT();
  const [cur, parsed] = await Promise.all([loadEditable(id, lang), parseDocPayload(fd, "sale", lang)]);
  if ("error" in cur) return { error: cur.error };
  if ("error" in parsed) return parsed;
  const d = parsed.doc;
  // এই ইনভয়েসের আগের স্টক-কমানো বাদ দিয়ে যাচাই — সব একসাথে
  const [whOld, whOk, partyOk, short, stock] = await Promise.all([
    canUseWarehouse(user, cur.sale.warehouseId),
    canUseWarehouse(user, d.warehouseId),
    partyExists("customer", d.partyId),
    stockShortages(d.lines, d.warehouseId, { refType: "sale", refId: id }),
    saleStock(d),
  ]);
  if (!whOld || !whOk) return { error: docMsg("whAccess", lang) };
  if (!partyOk) return { error: M.customer[lang] };
  if (short.length) return { error: shortMsg(short, lang) };

  await db.batch(
    asBatch([
      db
        .update(sales)
        .set({
          docDate: d.docDate,
          warehouseId: d.warehouseId,
          customerId: d.partyId,
          subtotal: d.subtotal,
          discount: d.discount,
          serviceCharge: d.serviceCharge,
          total: d.total,
          roundOff: d.roundOff,
          paid: d.paid,
          paymentMethod: d.paymentMethod,
          note: d.note,
          ...readShipForm(fd),
          updatedAt: new Date(),
        })
        .where(eq(sales.id, id)),
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "sale"), eq(stockMovements.refId, id))),
      db.delete(saleLines).where(eq(saleLines.saleId, id)),
      ...(await lineAndStockOps(id, d, stock)),
      ...(await splitOps("sales", id, d.paySplit)),
      ...(await courierFlagOps(id, courierFromForm(fd))),
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${id}?ok=saved`);
}

/** ইনভয়েস বাতিল — স্টক ফেরত আসে, রেকর্ড থেকে যায় */
export async function voidSale(id: number) {
  const user = await requirePerm("sales.modify");
  const { lang } = await getT();
  const cur = await loadEditable(id, lang);
  if ("error" in cur) redirect(`/sales/${id}?err=locked`);
  if (!(await canUseWarehouse(user, cur.sale.warehouseId))) redirect(`/sales/${id}?err=wh`);

  await db.batch(
    asBatch([
      db.update(sales).set({ status: "void", updatedAt: new Date() }).where(eq(sales.id, id)),
      db.delete(stockMovements).where(and(eq(stockMovements.refType, "sale"), eq(stockMovements.refId, id))),
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${id}?ok=voided`);
}

export async function createSaleReturn(saleId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.return");
  const { lang } = await getT();
  const [s] = await db.select().from(sales).where(eq(sales.id, saleId));
  if (!s) return { error: M.notFound[lang] };
  if (s.status !== "posted") return { error: M.voided[lang] };
  if (!(await canUseWarehouse(user, s.warehouseId))) return { error: docMsg("whAccess", lang) };

  const lines = await db.select().from(saleLines).where(eq(saleLines.saleId, saleId)).orderBy(saleLines.id);
  const returned = await returnedSoFar("sale_return_lines", lines.map((l) => l.id));
  // ফেরতের দাম বইয়ের অংশ থেকে (সার্ভিস চার্জ বাদে); চার্জ আলাদা করে ফেরত দেওয়া যায়
  const goods = moneyStr(parseMoney(s.total)! - parseMoney(s.serviceCharge)!);
  const chargeLeft = await saleChargeLeft(saleId, s.serviceCharge);
  const parsed = parseReturnPayload(fd, lang, { lines, subtotal: s.subtotal, total: goods }, returned, chargeLeft);
  if ("error" in parsed) return parsed;
  const r = parsed.ret;

  const [rid] = await nextIds("sale_returns");
  const retRows = movementRows(
    await expandStock(r.lines.map((l) => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitCost: l.unitCost, barcode: l.barcode }))),
    s.warehouseId,
    1,
    "sale_return",
    rid,
    r.docDate,
  );
  const retStock: BatchItem<"pg">[] = retRows.length ? [db.insert(stockMovements).values(retRows)] : [];
  await db.batch(
    asBatch([
      db.insert(saleReturns).values({
        id: rid,
        saleId,
        docDate: r.docDate,
        warehouseId: s.warehouseId,
        note: r.note,
        total: r.total,
        refunded: r.refunded,
        chargeRefund: r.chargeRefund,
        createdBy: user.id,
      }),
      db.insert(saleReturnLines).values(
        r.lines.map((l) => ({ returnId: rid, saleLineId: l.sourceLineId, itemId: l.itemId, qty: l.qty, amount: l.amount })),
      ),
      ...retStock,
    ]),
  );
  revalidatePath("/sales");
  redirect(`/sales/${saleId}?ok=returned`);
}
