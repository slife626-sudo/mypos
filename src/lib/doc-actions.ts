import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { customers, suppliers } from "@/db/schema";
import { moneyStr, parseMoney, parseQty, qtyStr, ratio } from "./amount";
import { isDate } from "./docs";
import type { Lang } from "./i18n-core";

export type Batch = [BatchItem<"pg">, ...BatchItem<"pg">[]];
export const asBatch = (ops: BatchItem<"pg">[]) => ops as Batch;

export async function partyExists(kind: "customer" | "supplier", id: number | null): Promise<boolean> {
  if (!id) return true;
  const t = kind === "customer" ? customers : suppliers;
  const [r] = await db.select({ id: t.id }).from(t).where(and(eq(t.id, id), eq(t.active, true)));
  return Boolean(r);
}

const RMSG = {
  bad: { bn: "ফর্মের তথ্য পড়া যায়নি", en: "Could not read the form" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  none: { bn: "অন্তত একটা আইটেমের ফেরত পরিমাণ দিন", en: "Enter a return quantity for at least one item" },
  qty: { bn: "লাইন {n}: ফেরতের পরিমাণ বিক্রিত/কেনা বাকি পরিমাণের বেশি", en: "Line {n}: return quantity exceeds what remains" },
  refund: { bn: "নগদ ফেরত ০ থেকে ফেরতের মোটের মধ্যে হতে হবে", en: "Cash refund must be between 0 and the return total" },
};
export const retMsg = (k: keyof typeof RMSG, lang: Lang, n?: number) => RMSG[k][lang].replace("{n}", String(n ?? ""));

export type SourceLine = { id: number; itemId: number; qty: string; lineTotal: string; unitCost?: string; barcode?: string | null };

export type ParsedReturn = {
  docDate: string;
  note: string | null;
  refunded: string;
  total: string;
  chargeRefund: string;
  lines: { sourceLineId: number; itemId: number; qtyMilli: bigint; qty: string; amount: string; unitCost: string; barcode: string | null }[];
};

/**
 * ফেরতের payload যাচাই: প্রতিটা লাইনের পরিমাণ ≤ (মূল পরিমাণ − আগে ফেরত),
 * টাকা = লাইনের মোট থেকে আনুপাতিক, তারপর ইনভয়েসের ছাড় অনুপাতে কমানো।
 */
export function parseReturnPayload(
  fd: FormData,
  lang: Lang,
  source: { lines: SourceLine[]; subtotal: string; total: string },
  alreadyReturned: Map<number, bigint>,
  /** বিক্রয়: ফেরতযোগ্য ডেলিভারি/সার্ভিস চার্জ (payload-এ refundCharge থাকলে যোগ হয়) */
  chargeLeft = 0n,
): { error: string } | { ret: ParsedReturn } {
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: retMsg("bad", lang) };
  }
  if (!isDate(p.docDate)) return { error: retMsg("date", lang) };

  const wanted = new Map<number, unknown>(
    (Array.isArray(p.lines) ? (p.lines as { lineId: unknown; qty: unknown }[]) : []).map((l) => [Number(l.lineId), l.qty]),
  );
  const subtotal = parseMoney(source.subtotal)!;
  const total = parseMoney(source.total)!;

  const lines: ParsedReturn["lines"] = [];
  for (let i = 0; i < source.lines.length; i++) {
    const s = source.lines[i];
    const raw = wanted.get(s.id);
    if (raw === undefined || String(raw).trim() === "" || String(raw).trim() === "0") continue;
    const q = parseQty(raw);
    const sold = parseQty(s.qty)!;
    const remaining = sold - (alreadyReturned.get(s.id) ?? 0n);
    if (q === null || q <= 0n || q > remaining) return { error: retMsg("qty", lang, i + 1) };
    const lineAmt = ratio(parseMoney(s.lineTotal)!, q, sold);
    const amount = subtotal > 0n ? ratio(lineAmt, total, subtotal) : 0n;
    lines.push({ sourceLineId: s.id, itemId: s.itemId, qtyMilli: q, qty: qtyStr(q), amount: moneyStr(amount), unitCost: s.unitCost ?? "0", barcode: s.barcode ?? null });
  }
  if (!lines.length) return { error: retMsg("none", lang) };

  const charge = p.refundCharge === true && chargeLeft > 0n ? chargeLeft : 0n;
  const retTotal = lines.reduce((a, l) => a + parseMoney(l.amount)!, 0n) + charge;
  let refunded = parseMoney(p.refunded);
  // স্ক্রিনের হিসাবের সাথে পয়সার রাউন্ডিং পার্থক্য (≤ ৫ পয়সা) মেনে নেওয়া
  if (refunded !== null && refunded > retTotal && refunded - retTotal <= 5n) refunded = retTotal;
  if (refunded === null || refunded < 0n || refunded > retTotal) return { error: retMsg("refund", lang) };

  const note = String(p.note ?? "").trim().slice(0, 2000) || null;
  return { ret: { docDate: p.docDate as string, note, refunded: moneyStr(refunded), total: moneyStr(retTotal), chargeRefund: moneyStr(charge), lines } };
}

/** লাইন আইডি → আগে মোট কত ফেরত হয়েছে (মিলি-একক) */
export async function returnedSoFar(
  table: "sale_return_lines" | "purchase_return_lines",
  lineIds: number[],
): Promise<Map<number, bigint>> {
  if (!lineIds.length) return new Map();
  const col = table === "sale_return_lines" ? sql.raw("sale_line_id") : sql.raw("purchase_line_id");
  const idList = sql.join(
    lineIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const res = await db.execute(
    sql`select ${col} as line_id, sum(qty)::text as q from ${sql.raw(table)} where ${col} in (${idList}) group by ${col}`,
  );
  return new Map((res.rows as { line_id: number; q: string }[]).map((r) => [Number(r.line_id), parseQty(r.q) ?? 0n]));
}

