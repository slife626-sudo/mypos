"use server";

import { checkPayMethod } from "@/lib/pay-methods";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { saleLines, saleReturnLines, saleReturns, sales, stockMovements } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney, parseQty, qtyStr, ratio } from "@/lib/amount";
import { asBatch, returnedSoFar } from "@/lib/doc-actions";
import { canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { saleChargeLeft } from "@/lib/sale-return";
import { expandStock, movementRows } from "@/lib/stock-expand";
import type { ActionState } from "@/components/DocEditor";

const M = {
  bad: { bn: "ফর্মের তথ্য পড়া যায়নি", en: "Could not read the form" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  none: { bn: "অন্তত একটা বইয়ের ফেরত পরিমাণ দিন", en: "Enter a return quantity for at least one item" },
  line: { bn: "একটা লাইন এই কাস্টমারের নয় বা ইনভয়েস বাতিল", en: "A line does not belong to this customer or the invoice is void" },
  qty: { bn: "{x}: ফেরতের পরিমাণ কেনা বাকি পরিমাণের বেশি", en: "{x}: return quantity exceeds what remains" },
  wh: { bn: "এই ওয়্যারহাউসের ইনভয়েসে ফেরত নেওয়ার অনুমতি নেই", en: "Not allowed for this warehouse" },
  refund: { bn: "নগদ ফেরত ০ থেকে ফেরতের মোটের মধ্যে হতে হবে", en: "Cash refund must be between 0 and the return total" },
};

/**
 * কাস্টমার ধরে ফেরত: কয়েকটা ইনভয়েসের লাইন থেকে একসাথে।
 * প্রতিটা ইনভয়েসের জন্য আলাদা ফেরত রেকর্ড (একই batch_id), দাম সেই ইনভয়েসের ছাড়-বাদ দামে।
 */
export async function createCustomerReturn(customerId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("sales.return");
  const { lang } = await getT();
  let p: { docDate?: unknown; note?: unknown; method?: unknown; refunded?: unknown; lines?: { lineId: unknown; qty: unknown }[]; charges?: unknown[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: M.bad[lang] };
  }
  if (!isDate(p.docDate)) return { error: M.date[lang] };
  const docDate = p.docDate as string;

  const want = new Map<number, bigint>();
  for (const l of Array.isArray(p.lines) ? p.lines : []) {
    const q = parseQty(l.qty);
    const id = Number(l.lineId);
    if (q && q > 0n && Number.isInteger(id) && id > 0) want.set(id, q);
  }
  if (!want.size) return { error: M.none[lang] };
  const chargeIds = new Set((Array.isArray(p.charges) ? p.charges : []).map(Number));

  const rows = await db
    .select({ l: saleLines, s: sales })
    .from(saleLines)
    .innerJoin(sales, eq(sales.id, saleLines.saleId))
    .where(and(inArray(saleLines.id, [...want.keys()]), eq(sales.customerId, customerId), eq(sales.status, "posted")));
  if (rows.length !== want.size) return { error: M.line[lang] };
  const returned = await returnedSoFar("sale_return_lines", rows.map((r) => r.l.id));

  // ইনভয়েস ধরে ভাগ (পুরনো আগে)
  const groups = new Map<number, { s: (typeof rows)[number]["s"]; lines: { l: (typeof rows)[number]["l"]; q: bigint; amount: bigint }[] }>();
  for (const { l, s } of rows.sort((a, b) => a.s.docDate.localeCompare(b.s.docDate) || a.s.id - b.s.id || a.l.id - b.l.id)) {
    const q = want.get(l.id)!;
    const sold = parseQty(l.qty)!;
    if (q > sold - (returned.get(l.id) ?? 0n)) return { error: M.qty[lang].replace("{x}", `S-${String(s.id).padStart(6, "0")}`) };
    const subtotal = parseMoney(s.subtotal)!;
    const goods = parseMoney(s.total)! - parseMoney(s.serviceCharge)!;
    const lineAmt = ratio(parseMoney(l.lineTotal)!, q, sold);
    const amount = subtotal > 0n ? ratio(lineAmt, goods, subtotal) : lineAmt;
    const g = groups.get(s.id) ?? { s, lines: [] };
    g.lines.push({ l, q, amount });
    groups.set(s.id, g);
  }
  for (const g of groups.values()) if (!(await canUseWarehouse(user, g.s.warehouseId))) return { error: M.wh[lang] };

  // প্রতিটা ইনভয়েসের মোট (চার্জ ফেরতসহ)
  const plan: { saleId: number; s: (typeof rows)[number]["s"]; lines: { l: (typeof rows)[number]["l"]; q: bigint; amount: bigint }[]; charge: bigint; total: bigint; refunded: bigint }[] = [];
  for (const [saleId, g] of groups) {
    const charge = chargeIds.has(saleId) ? await saleChargeLeft(saleId, g.s.serviceCharge) : 0n;
    const total = g.lines.reduce((a, x) => a + x.amount, 0n) + charge;
    plan.push({ saleId, s: g.s, lines: g.lines, charge, total, refunded: 0n });
  }
  const grand = plan.reduce((a, x) => a + x.total, 0n);
  let refund = parseMoney(p.refunded ?? "0");
  if (refund !== null && refund > grand && refund - grand <= 5n) refund = grand;
  if (refund === null || refund < 0n || refund > grand) return { error: M.refund[lang] };
  // নগদ ফেরত ইনভয়েসগুলোতে ক্রমানুসারে ভাগ
  let left = refund;
  for (const x of plan) {
    x.refunded = left > x.total ? x.total : left;
    left -= x.refunded;
  }
  const method = await checkPayMethod(p.method ?? "cash");
  if (!method) return { error: lang === "bn" ? "পেমেন্ট মাধ্যমটি (নগদ/ব্যাংক খাত) আর সক্রিয় নেই — অন্যটা বাছুন" : "Payment account is no longer active" };
  const note = String(p.note ?? "").trim().slice(0, 2000) || null;

  const ids = await nextIds("sale_returns", plan.length);
  const batchId = ids[0];
  const ops: BatchItem<"pg">[] = [];
  for (let i = 0; i < plan.length; i++) {
    const x = plan[i];
    const rid = ids[i];
    ops.push(
      db.insert(saleReturns).values({
        id: rid,
        saleId: x.saleId,
        docDate,
        warehouseId: x.s.warehouseId,
        note,
        total: moneyStr(x.total),
        refunded: moneyStr(x.refunded),
        chargeRefund: moneyStr(x.charge),
        refundMethod: method,
        batchId,
        createdBy: user.id,
      }),
      db.insert(saleReturnLines).values(x.lines.map((y) => ({ returnId: rid, saleLineId: y.l.id, itemId: y.l.itemId, qty: qtyStr(y.q), amount: moneyStr(y.amount) }))),
    );
    const mv = movementRows(
      await expandStock(x.lines.map((y) => ({ itemId: y.l.itemId, qtyMilli: y.q, unitCost: y.l.unitCost, barcode: y.l.barcode }))),
      x.s.warehouseId,
      1,
      "sale_return",
      rid,
      docDate,
    );
    if (mv.length) ops.push(db.insert(stockMovements).values(mv));
  }
  await db.batch(asBatch(ops));
  for (const r of ["/sales", "/sales/returns", "/transactions", "/dashboard"]) revalidatePath(r);
  redirect(`/sales/returns?batch=${batchId}&ok=returned`);
}
