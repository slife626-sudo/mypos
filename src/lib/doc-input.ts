import { checkPayMethod } from "./pay-methods";
import { SPLIT_MSG, parseSplit, splitOut, splitReady } from "./pay-split-server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { items } from "@/db/schema";
import { isDate } from "./docs";
import { moneyStr, mulQtyPrice, parseMoney, parseQty, qtyStr } from "./amount";
import type { Lang } from "./i18n-core";
import { TIER_KEYS } from "./tiers";
import { sql } from "drizzle-orm";

export type DocMode = "sale" | "purchase" | "transfer" | "adjust";

export type ParsedLine = {
  itemId: number;
  qtyMilli: bigint;
  qty: string;
  unitPrice: string;
  pricePaisa: bigint;
  discount: string;
  lineTotalPaisa: bigint;
  lineTotal: string;
  /** আইটেমের বর্তমান ক্রয়মূল্য (বিক্রির লাভ হিসাবের জন্য) */
  itemCost: string;
  /** বিক্রয়: ছাড়ের দামের ক্যাটাগরি */
  priceTier: string | null;
  remarks: string | null;
  /** কোন বারকোডের কপি (খালি = মূল বারকোড; স্টক লেখার সময় যাচাই হয়) */
  barcode: string | null;
};

export type ParsedDoc = {
  docDate: string;
  warehouseId: number;
  toWarehouseId: number | null;
  partyId: number | null;
  supplierRef: string | null;
  paymentMethod: string;
  note: string | null;
  adjustKind: "opening" | "adjust";
  lines: ParsedLine[];
  subtotal: string;
  discount: string;
  serviceCharge: string;
  total: string;
  /** বিক্রয়ে ভাংতি ছাড় (মোটের দশমিক অংশ) — discount-এর ভেতরেই ধরা, আলাদা দেখানোর জন্য রাখা */
  roundOff: string;
  paid: string;
  /** একাধিক মাধ্যম: JSON (ডাটাবেসের pay_split), না থাকলে null */
  paySplit: string | null;
};

const MSG = {
  bad: { bn: "ফর্মের তথ্য পড়া যায়নি, পেইজ রিফ্রেশ করে আবার চেষ্টা করুন", en: "Could not read the form; refresh and try again" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  wh: { bn: "ওয়্যারহাউস বাছুন", en: "Select a warehouse" },
  toWh: { bn: "আলাদা একটা গন্তব্য ওয়্যারহাউস বাছুন", en: "Select a different destination warehouse" },
  noLines: { bn: "অন্তত একটা আইটেম যোগ করুন", en: "Add at least one item" },
  tooMany: { bn: "একটা ডকুমেন্টে সর্বোচ্চ ৫০০ লাইন", en: "At most 500 lines per document" },
  qty: { bn: "লাইন {n}: সঠিক পরিমাণ দিন", en: "Line {n}: enter a valid quantity" },
  price: { bn: "লাইন {n}: সঠিক দাম দিন", en: "Line {n}: enter a valid price" },
  lineDisc: { bn: "লাইন {n}: ছাড় লাইনের মোটের চেয়ে বেশি হতে পারে না", en: "Line {n}: discount cannot exceed the line amount" },
  item: { bn: "একটা আইটেম পাওয়া যায়নি বা নিষ্ক্রিয়", en: "An item was not found or is inactive" },
  disc: { bn: "ছাড় সঠিক নয় বা সাবটোটালের চেয়ে বেশি", en: "Discount is invalid or larger than the subtotal" },
  paid: { bn: "পরিশোধের পরিমাণ সঠিক নয়", en: "Paid amount is invalid" },
  charge: { bn: "সার্ভিস চার্জ সঠিক নয়", en: "Service charge is invalid" },
  whAccess: { bn: "এই ওয়্যারহাউসে কাজ করার অনুমতি আপনার নেই", en: "You are not assigned to this warehouse" },
};
export type DocMsgKey = keyof typeof MSG;
export const docMsg = (k: DocMsgKey, lang: Lang, line?: number) => MSG[k][lang].replace("{n}", String(line ?? ""));

const posInt = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** DocEditor-এর payload যাচাই করে, সব টাকা সার্ভারে নতুন করে হিসাব করে */
export async function parseDocPayload(fd: FormData, mode: DocMode, lang: Lang): Promise<{ error: string } | { doc: ParsedDoc }> {
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: docMsg("bad", lang) };
  }

  if (!isDate(p.docDate)) return { error: docMsg("date", lang) };
  const warehouseId = posInt(p.warehouseId);
  if (!warehouseId) return { error: docMsg("wh", lang) };
  const toWarehouseId = mode === "transfer" ? posInt(p.toWarehouseId) : null;
  if (mode === "transfer" && (!toWarehouseId || toWarehouseId === warehouseId)) return { error: docMsg("toWh", lang) };

  const rawLines = Array.isArray(p.lines) ? (p.lines as Record<string, unknown>[]) : [];
  if (!rawLines.length) return { error: docMsg("noLines", lang) };
  if (rawLines.length > 500) return { error: docMsg("tooMany", lang) };

  const hasMoney = mode === "sale" || mode === "purchase";
  const hasPrice = mode !== "transfer";

  const lines: ParsedLine[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const r = rawLines[i];
    const itemId = posInt(r.itemId);
    const qtyMilli = parseQty(r.qty);
    if (!itemId || qtyMilli === null || qtyMilli === 0n || (mode !== "adjust" && qtyMilli < 0n)) {
      return { error: docMsg("qty", lang, i + 1) };
    }
    const pricePaisa = hasPrice ? parseMoney(r.price) : 0n;
    if (pricePaisa === null || pricePaisa < 0n) return { error: docMsg("price", lang, i + 1) };
    const discPaisa = hasMoney ? parseMoney(r.discount) : 0n;
    const gross = mulQtyPrice(qtyMilli, pricePaisa);
    if (discPaisa === null || discPaisa < 0n || discPaisa > gross) return { error: docMsg("lineDisc", lang, i + 1) };
    const lineTotalPaisa = hasMoney ? gross - discPaisa : gross;
    lines.push({
      itemId,
      qtyMilli,
      qty: qtyStr(qtyMilli),
      unitPrice: moneyStr(pricePaisa),
      pricePaisa,
      discount: moneyStr(discPaisa),
      lineTotalPaisa,
      lineTotal: moneyStr(lineTotalPaisa),
      itemCost: "0",
      priceTier: mode === "sale" && TIER_KEYS.includes(String(r.priceTier)) ? String(r.priceTier) : null,
      remarks: hasMoney ? String(r.remarks ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null : null,
      barcode: String(r.barcode ?? "").trim().slice(0, 64) || null,
    });
  }

  // আইটেম আছে ও সক্রিয় কিনা, আর বর্তমান ক্রয়মূল্য
  const ids = [...new Set(lines.map((l) => l.itemId))];
  // দ্রুত সেভের জন্য তিনটা খোঁজ একসাথে (একটার পর একটা নয়)
  const [found, bcOf, payMethod, closedMsg] = await Promise.all([
    db
      .select({ id: items.id, cost: items.purchasePrice })
      .from(items)
      .where(and(inArray(items.id, ids), eq(items.active, true))),
    normBarcodes(lines),
    hasMoney ? checkPayMethod(p.paymentMethod ?? "cash") : Promise.resolve("cash" as string | null),
    closedBarcodeMsg(lines),
  ]);
  if (found.length !== ids.length) return { error: docMsg("item", lang) };
  if (closedMsg) return { error: closedMsg };
  const cost = new Map(found.map((f) => [f.id, f.cost]));
  for (const l of lines) l.itemCost = String(cost.get(l.itemId) ?? "0");
  // বারকোড আইটেমের নিজের কিনা — না হলে মূল বারকোড
  lines.forEach((l, i) => (l.barcode = bcOf[i]));

  const subtotal = lines.reduce((s, l) => s + l.lineTotalPaisa, 0n);
  const discount = hasMoney ? parseMoney(p.discount) : 0n;
  if (discount === null || discount < 0n || discount > subtotal) return { error: docMsg("disc", lang) };
  const charge = hasMoney ? parseMoney(p.serviceCharge ?? "0") : 0n;
  if (charge === null || charge < 0n) return { error: docMsg("charge", lang) };
  let total = subtotal - discount + charge;
  // বিক্রয়ে সর্বমোট সবসময় পূর্ণ টাকা — দশমিক অংশ ভাংতি ছাড় (কমিয়ে)
  let roundOff = 0n;
  let discountAll = discount;
  if (mode === "sale" && total > 0n && total % 100n !== 0n) {
    roundOff = total % 100n;
    total -= roundOff;
    discountAll = discount + roundOff;
  }
  const paidIn = hasMoney ? parseMoney(p.paid) : 0n;
  if (paidIn === null || paidIn < 0n) return { error: docMsg("paid", lang) };
  // বেশি দিলে বাকিটা ফেরত (change) — রেকর্ডে মোটের বেশি পরিশোধ রাখা হয় না
  let paid = paidIn > total ? total : paidIn;
  // একাধিক মাধ্যম: পরিশোধ = ভাগের যোগফল, মূল মাধ্যম = সবচেয়ে বড় ভাগ
  let method = payMethod;
  let paySplit: string | null = null;
  if (hasMoney) {
    const sp = await parseSplit(p.paySplit, checkPayMethod, total);
    if (sp && "error" in sp) return { error: SPLIT_MSG[sp.error][lang] };
    if (sp) {
      const o = splitOut(sp.parts);
      if (o.json && !(await splitReady())) return { error: SPLIT_MSG.sql[lang] };
      paid = o.total;
      method = o.main;
      paySplit = o.json;
    }
  }

  const str = (v: unknown, max: number) => {
    const s = String(v ?? "").trim().slice(0, max);
    return s || null;
  };

  // মাধ্যম = Account list-এর সক্রিয় নগদ/ব্যাংক খাত (টাকা নেওয়া/দেওয়া থাকলে)
  if (!method) return { error: lang === "bn" ? "পেমেন্ট মাধ্যমটি (নগদ/ব্যাংক খাত) আর সক্রিয় নেই — অন্যটা বাছুন" : "Payment account is no longer active — choose another" };
  return {
    doc: {
      docDate: p.docDate as string,
      warehouseId,
      toWarehouseId,
      partyId: hasMoney ? posInt(p.partyId) : null,
      supplierRef: mode === "purchase" ? str(p.supplierRef, 64) : null,
      paymentMethod: method,
      note: str(p.note, 2000),
      adjustKind: p.adjustKind === "opening" ? "opening" : "adjust",
      lines,
      subtotal: moneyStr(subtotal),
      discount: moneyStr(discountAll),
      serviceCharge: moneyStr(charge),
      total: moneyStr(total),
      roundOff: moneyStr(roundOff),
      paid: moneyStr(paid),
      paySplit,
    },
  };
}

/** লাইনের বারকোড ঠিক করা (প্যাকেজ/সার্ভিস থাকলেও লাইন ধরে): নিজের বারকোড হলে সেটা, না হলে মূল বারকোড */
/**
 * CLOSED বারকোড আর কোথাও চলবে না (বিক্রয়, ক্রয়, ট্রান্সফার…)।
 * লাইনে বন্ধ বারকোড থাকলে, বা বইয়ের সব বারকোডই বন্ধ হলে — ত্রুটির বার্তা; না হলে null।
 */
export async function closedBarcodeMsg(lines: { itemId: number; barcode: string | null }[]): Promise<string | null> {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  if (!ids.length) return null;
  const r = await db.execute(sql`
    select i.id, i.name,
      coalesce(json_agg(v.barcode) filter (where v.status = 'CLOSED'), '[]'::json) as closed,
      count(v.id) > 0 and count(v.id) filter (where v.status <> 'CLOSED') = 0 as all_closed
    from items i left join item_variants v on v.item_id = i.id
    where i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) group by i.id, i.name`);
  const by = new Map((r.rows as { id: number; name: string; closed: string[]; all_closed: boolean }[]).map((x) => [Number(x.id), x]));
  for (const l of lines) {
    const x = by.get(l.itemId);
    if (!x) continue;
    if (x.all_closed) return `"${x.name}" — সব বারকোড বন্ধ (CLOSED); আইটেমে স্ট্যাটাস বদলালে তবেই চলবে`;
    if (l.barcode && x.closed.includes(l.barcode)) return `"${x.name}"-এর বারকোড ${l.barcode} বন্ধ (CLOSED) — অন্য বারকোড নিন`;
  }
  return null;
}

export async function normBarcodes(lines: { itemId: number; barcode: string | null }[]): Promise<(string | null)[]> {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  const res = await db.execute(sql`
    select i.id, nullif(i.barcode, '') as main, coalesce(json_agg(v.barcode) filter (where v.barcode is not null), '[]'::json) as vs
    from items i left join item_variants v on v.item_id = i.id
    where i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) group by i.id`);
  const by = new Map((res.rows as { id: number; main: string | null; vs: string[] }[]).map((r) => [Number(r.id), r]));
  return lines.map((l) => {
    const r = by.get(l.itemId);
    if (!r) return null;
    return l.barcode && (l.barcode === r.main || r.vs.includes(l.barcode)) ? l.barcode : r.main;
  });
}
