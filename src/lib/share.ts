import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, purchaseLines, purchases, saleDrafts, saleLines, sales, suppliers, transfers, vouchers, warehouses } from "@/db/schema";
import { docNo, fmtDate, itemInfo } from "./docs";
import { isVoucherKind, partyBalances, VOUCHER_KINDS, type VoucherKind } from "./accounting";
import { tr } from "./i18n-core";
import { normShip } from "./shipping";
import { REQ_STATES, reqLines, reqNo, reqSummarySql } from "./requisition";
import { phoneList, waQty, waTk, type ShareData, type ShareImage } from "./wa";

/**
 * WhatsApp-এ পাঠানোর মেসেজ (প্রতিটা প্রিন্টযোগ্য লেনদেনের জন্য)।
 * সার্ভারে তৈরি হয়, বাটনে শুধু লেখা আর নম্বর যায়।
 */
type Lang = "bn" | "en";
const MAX_LINES = 40;

async function firstCompany() {
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  return co ?? null;
}
const coName = (co: { name: string; nameBn: string | null } | null, lang: Lang) => (co ? (lang === "bn" && co.nameBn ? co.nameBn : co.name) : "MY ERP");

function more(n: number, lang: Lang) {
  return n > MAX_LINES ? [lang === "bn" ? `… আরও ${n - MAX_LINES}টি বই` : `… ${n - MAX_LINES} more`] : [];
}

/* ───────── বিক্রয়: ইনভয়েস / ডেলিভারি চালান ───────── */
export async function saleShare(id: number, lang: Lang, kind: "invoice" | "challan" = "invoice"): Promise<ShareData | null> {
  const bn = lang === "bn";
  const [row] = await db
    .select({
      s: sales,
      customer: customers.name,
      cPhone: customers.phone,
      cAddr: customers.address,
      company: companies.name,
      companyBn: companies.nameBn,
      companyPhone: companies.phone,
      companyAddress: companies.address,
      whAddress: warehouses.address,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .where(eq(sales.id, id));
  if (!row) return null;
  const s = row.s;
  const lines = await db.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(asc(saleLines.id));
  const info = await itemInfo(lines.map((l) => l.itemId));
  const company = bn && row.companyBn ? row.companyBn : row.company;
  const no = docNo("S", s.id, s.legacyNo);
  const cust = row.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in customer");
  const shipOn = Boolean(s.shipName || s.shipPhone || s.shipAddress);
  const shipLine = [s.shipName, s.shipPhone, s.shipAddress].filter(Boolean).join(", ");
  const phones = phoneList([
    { label: bn ? "কাস্টমার" : "Customer", phone: row.cPhone },
    { label: bn ? "প্রাপক" : "Recipient", phone: s.shipPhone },
  ]);
  if (kind === "challan") phones.reverse();

  const out: string[] = [`*${company}*`];
  if (kind === "challan") {
    const qtySum = lines.reduce((a, l) => a + Number(l.qty), 0);
    const from = [s.fromName || company, s.fromPhone || row.companyPhone, s.fromAddress || row.whAddress || row.companyAddress].filter(Boolean).join(", ");
    out.push(
      bn ? `🚚 ডেলিভারি চালান: ${no}` : `🚚 Delivery challan: ${no}`,
      `${bn ? "তারিখ" : "Date"}: ${fmtDate(s.shipDate || s.docDate, "en")}`,
      "",
      `${bn ? "প্রাপক" : "To"}: ${shipOn ? shipLine : [cust, row.cPhone, row.cAddr].filter(Boolean).join(", ")}`,
      `${bn ? "প্রেরক" : "From"}: ${from}`,
      "",
      ...lines.slice(0, MAX_LINES).map((l, i) => `${i + 1}. ${info.get(l.itemId)?.name ?? ""} — ${waQty(Number(l.qty))} ${bn ? "কপি" : "pcs"}`),
      ...more(lines.length, lang),
      "",
      `*${bn ? "মোট" : "Total"}: ${waQty(qtySum)} ${bn ? "কপি" : "pcs"}*`,
    );
    if (s.shipNote) out.push(`${bn ? "নোট" : "Note"}: ${s.shipNote}`);
    out.push("", bn ? "পার্সেল পেয়ে মিলিয়ে নেবেন। ধন্যবাদ।" : "Please check the parcel on arrival. Thank you.");
    return { text: out.join("\n"), phones, fileName: `${no}-challan`, images: saleImages(id, lang, true, true) };
  }

  const total = Number(s.total), paid = Number(s.paid);
  out.push(
    `${bn ? "ইনভয়েস" : "Invoice"}: ${no}`,
    `${bn ? "তারিখ" : "Date"}: ${fmtDate(s.docDate, "en")}`,
    `${bn ? "কাস্টমার" : "Customer"}: ${cust}`,
    "",
    ...lines.slice(0, MAX_LINES).map((l, i) => {
      const it = info.get(l.itemId);
      return `${i + 1}. ${it?.name ?? ""} — ${waQty(Number(l.qty))} × ${waTk(Number(l.unitPrice))}${Number(l.discount) ? ` − ${waTk(Number(l.discount))}` : ""} = ${waTk(Number(l.lineTotal))}`;
    }),
    ...more(lines.length, lang),
    "",
    `${bn ? "সাবটোটাল" : "Subtotal"}: ${waTk(Number(s.subtotal))}`,
  );
  if (Number(s.discount) > 0) out.push(`${bn ? "ছাড়" : "Discount"}: − ${waTk(Number(s.discount))}`);
  if (Number(s.serviceCharge) > 0) out.push(`${bn ? "ডেলিভারি/সার্ভিস চার্জ" : "Charge"}: + ${waTk(Number(s.serviceCharge))}`);
  out.push(`*${bn ? "নীট প্রদেয়" : "Net payable"}: ৳ ${waTk(total)}*`, `${bn ? "পরিশোধ" : "Paid"}: ${waTk(paid)}`);
  if (total - paid > 0.004) out.push(`${bn ? "এই ইনভয়েসে বাকি" : "Due on this invoice"}: ${waTk(total - paid)}`);
  if (s.customerId && s.status === "posted") {
    const bal = (await partyBalances("customer", [s.customerId])).get(s.customerId) ?? 0;
    if (Math.abs(bal) > 0.004) out.push(`*${bal > 0 ? (bn ? "আপনার মোট বাকি" : "Your total due") : bn ? "আপনার অগ্রিম জমা" : "Your advance"}: ৳ ${waTk(Math.abs(bal))}*`);
  }
  if (shipOn) out.push("", `🚚 ${bn ? "পাঠানো হবে" : "Ship to"}: ${shipLine}`);
  if (s.status !== "posted") out.push("", bn ? "⚠ এই ইনভয়েস বাতিল করা হয়েছে" : "⚠ This invoice has been voided");
  out.push("", bn ? "আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ।" : "Thank you for shopping with us.");
  return { text: out.join("\n"), phones, fileName: no, images: saleImages(id, lang, shipOn, false) };
}

/* ───────── ক্রয় ───────── */
export async function purchaseShare(id: number, lang: Lang): Promise<ShareData | null> {
  const bn = lang === "bn";
  const [row] = await db
    .select({ p: purchases, supplier: suppliers.name, sPhone: suppliers.phone, company: companies.name, companyBn: companies.nameBn })
    .from(purchases)
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .innerJoin(warehouses, eq(warehouses.id, purchases.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .where(eq(purchases.id, id));
  if (!row) return null;
  const p = row.p;
  const lines = await db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id)).orderBy(asc(purchaseLines.id));
  const info = await itemInfo(lines.map((l) => l.itemId));
  const total = Number(p.total), paid = Number(p.paid);
  const out = [
    `*${bn && row.companyBn ? row.companyBn : row.company}*`,
    `${bn ? "ক্রয়" : "Purchase"}: ${docNo("P", p.id, p.legacyNo)}${p.supplierRef ? ` (${bn ? "আপনার চালান" : "your ref"}: ${p.supplierRef})` : ""}`,
    `${bn ? "তারিখ" : "Date"}: ${fmtDate(p.docDate, "en")}`,
    `${bn ? "সাপ্লায়ার" : "Supplier"}: ${row.supplier ?? "—"}`,
    "",
    ...lines.slice(0, MAX_LINES).map((l, i) => `${i + 1}. ${info.get(l.itemId)?.name ?? ""} — ${waQty(Number(l.qty))} × ${waTk(Number(l.unitPrice))}${Number(l.discount) ? ` − ${waTk(Number(l.discount))}` : ""} = ${waTk(Number(l.lineTotal))}`),
    ...more(lines.length, lang),
    "",
  ];
  if (Number(p.discount) > 0) out.push(`${bn ? "ছাড়" : "Discount"}: − ${waTk(Number(p.discount))}`);
  if (Number(p.serviceCharge) > 0) out.push(`${bn ? "পরিবহন/সার্ভিস চার্জ" : "Charge"}: + ${waTk(Number(p.serviceCharge))}`);
  out.push(`*${bn ? "মোট" : "Total"}: ৳ ${waTk(total)}*`, `${bn ? "পরিশোধ" : "Paid"}: ${waTk(paid)}`);
  if (total - paid > 0.004) out.push(`${bn ? "বাকি (দেনা)" : "Balance payable"}: ${waTk(total - paid)}`);
  if (p.supplierId && p.status === "posted") {
    const bal = (await partyBalances("supplier", [p.supplierId])).get(p.supplierId) ?? 0;
    if (Math.abs(bal) > 0.004) out.push(`*${bal > 0 ? (bn ? "আপনার মোট পাওনা" : "Total payable to you") : bn ? "আপনার কাছে আমাদের অগ্রিম" : "Our advance with you"}: ৳ ${waTk(Math.abs(bal))}*`);
  }
  if (p.status !== "posted") out.push("", bn ? "⚠ এই ক্রয় বাতিল করা হয়েছে" : "⚠ This purchase has been voided");
  return {
    text: out.join("\n"),
    phones: phoneList([{ label: bn ? "সাপ্লায়ার" : "Supplier", phone: row.sPhone }]),
    fileName: docNo("P", p.id, p.legacyNo),
    images: docImages("purchase", id, lang),
  };
}

/* ───────── আদায় / পরিশোধ / খরচ … ভাউচার ───────── */
const V_TITLE: Partial<Record<VoucherKind, { bn: string; en: string }>> = {
  receive: { bn: "মানি রিসিট (আদায়)", en: "Money receipt" },
  payment: { bn: "পেমেন্ট ভাউচার (পরিশোধ)", en: "Payment voucher" },
  commission: { bn: "সাপ্লায়ার কমিশন / ছাড়", en: "Supplier commission" },
  collect_discount: { bn: "আদায়ে ছাড়", en: "Collection discount" },
  writeoff: { bn: "বাকি মওকুফ (রাইট-অফ)", en: "Write-off" },
};

export async function voucherShare(id: number, lang: Lang): Promise<ShareData | null> {
  const bn = lang === "bn";
  const [row] = await db
    .select({ v: vouchers, cName: customers.name, cPhone: customers.phone, sName: suppliers.name, sPhone: suppliers.phone })
    .from(vouchers)
    .leftJoin(customers, and(eq(vouchers.partyType, "customer"), eq(customers.id, vouchers.partyId)))
    .leftJoin(suppliers, and(eq(vouchers.partyType, "supplier"), eq(suppliers.id, vouchers.partyId)))
    .where(eq(vouchers.id, id));
  if (!row || !isVoucherKind(row.v.kind)) return null;
  const v = row.v;
  const kind = v.kind as VoucherKind;
  const meta = VOUCHER_KINDS[kind];
  const co = await firstCompany();
  const party = row.cName ?? row.sName;
  const [lc] = await db
    .select({ amount: vouchers.amount, kind: vouchers.kind })
    .from(vouchers)
    .where(and(eq(vouchers.linkedId, id), eq(vouchers.status, "posted")));
  const out = [
    `*${coName(co, lang)}*`,
    `${tr(V_TITLE[kind] ?? meta.label, lang)}: ${docNo(meta.prefix, id)}`,
    `${bn ? "তারিখ" : "Date"}: ${fmtDate(v.docDate, "en")}`,
  ];
  if (party) out.push(`${bn ? "নাম" : "Name"}: ${party}`);
  out.push(`*${bn ? "টাকা" : "Amount"}: ৳ ${waTk(Number(v.amount))}*`);
  if (lc && isVoucherKind(lc.kind)) out.push(`${tr(V_TITLE[lc.kind as VoucherKind] ?? VOUCHER_KINDS[lc.kind as VoucherKind].label, lang)}: ৳ ${waTk(Number(lc.amount))}`);
  if (v.note) out.push(`${bn ? "বিবরণ" : "Note"}: ${v.note}`);
  if (v.partyType && v.partyId && v.status === "posted" && (v.partyType === "customer" || v.partyType === "supplier")) {
    const bal = (await partyBalances(v.partyType, [v.partyId])).get(v.partyId) ?? 0;
    const isCust = v.partyType === "customer";
    const word =
      Math.abs(bal) < 0.005
        ? bn ? "কোনো বাকি নেই" : "No balance"
        : bal > 0
          ? isCust ? (bn ? "বর্তমান বাকি" : "Current due") : bn ? "বর্তমান পাওনা (আপনার)" : "Current payable"
          : bn ? "অগ্রিম জমা" : "Advance";
    out.push(Math.abs(bal) < 0.005 ? `*${word}*` : `*${word}: ৳ ${waTk(Math.abs(bal))}*`);
  }
  if (v.status !== "posted") out.push("", bn ? "⚠ এই ভাউচার বাতিল করা হয়েছে" : "⚠ This voucher has been voided");
  out.push("", bn ? "ধন্যবাদ।" : "Thank you.");
  return {
    text: out.join("\n"),
    phones: phoneList([{ label: party ?? (bn ? "পার্টি" : "Party"), phone: row.cPhone ?? row.sPhone }]),
    fileName: docNo(meta.prefix, id),
    images: docImages("voucher", id, lang),
  };
}

/* ───────── ওয়্যারহাউস ট্রান্সফার ───────── */
export async function transferShare(id: number, lang: Lang): Promise<ShareData | null> {
  const bn = lang === "bn";
  const res = await db.execute(sql`
    select t.doc_date::text as doc_date, t.status, t.note, fw.name as from_wh, tw.name as to_wh
    from ${transfers} t join warehouses fw on fw.id = t.from_warehouse_id join warehouses tw on tw.id = t.to_warehouse_id
    where t.id = ${id}`);
  const t = res.rows[0] as { doc_date: string; status: string; note: string | null; from_wh: string; to_wh: string } | undefined;
  if (!t) return null;
  const lr = await db.execute(sql`
    select tl.qty::text as qty, tl.condition, i.name from transfer_lines tl join items i on i.id = tl.item_id
    where tl.transfer_id = ${id} order by tl.id`);
  const lines = lr.rows as { qty: string; condition: string; name: string }[];
  const co = await firstCompany();
  const ST: Record<string, [string, string]> = { pending: ["পথে আছে (গ্রহণের অপেক্ষায়)", "In transit"], received: ["গৃহীত", "Received"], cancelled: ["বাতিল", "Cancelled"] };
  const qtySum = lines.reduce((a, l) => a + Number(l.qty), 0);
  const out = [
    `*${coName(co, lang)}*`,
    `${bn ? "ট্রান্সফার চালান" : "Transfer"}: ${docNo("T", id)}`,
    `${bn ? "তারিখ" : "Date"}: ${fmtDate(t.doc_date, "en")}`,
    `${t.from_wh} → ${t.to_wh}`,
    `${bn ? "অবস্থা" : "Status"}: ${(ST[t.status] ?? [t.status, t.status])[bn ? 0 : 1]}`,
    "",
    ...lines.slice(0, MAX_LINES).map((l, i) => `${i + 1}. ${l.name} — ${waQty(Number(l.qty))}${l.condition === "damaged" ? (bn ? " (নষ্ট)" : " (damaged)") : ""}`),
    ...more(lines.length, lang),
    "",
    `*${bn ? "মোট" : "Total"}: ${waQty(qtySum)} ${bn ? "কপি" : "pcs"}*`,
  ];
  if (t.note) out.push(`${bn ? "নোট" : "Note"}: ${t.note}`);
  return { text: out.join("\n"), phones: [], fileName: docNo("T", id), images: docImages("transfer", id, lang) };
}

/* ───────── অর্ডার / ড্রাফট ───────── */
type DLine = { name?: string; qty?: string; price?: string; discount?: string };
export async function draftShare(id: number, lang: Lang): Promise<ShareData | null> {
  const bn = lang === "bn";
  const [row] = await db
    .select({ d: saleDrafts, customer: customers.name, phone: customers.phone })
    .from(saleDrafts)
    .leftJoin(customers, eq(customers.id, saleDrafts.customerId))
    .where(eq(saleDrafts.id, id));
  if (!row) return null;
  const co = await firstCompany();
  const data = (row.d.data ?? {}) as { lines?: DLine[]; discount?: string; serviceCharge?: string; paid?: string; ship?: unknown };
  const lines = (Array.isArray(data.lines) ? data.lines : []).map((l) => {
    const q = Number(l.qty) || 0, p = Number(l.price) || 0, d = Number(l.discount) || 0;
    return { name: l.name ?? "", q, p, d, t: q * p - d };
  });
  const sub = lines.reduce((a, l) => a + l.t, 0);
  const disc = Number(data.discount) || 0, chg = Number(data.serviceCharge) || 0, paid = Number(data.paid) || 0;
  const total = Math.max(0, sub - disc + chg);
  const ship = normShip(data.ship);
  const shipLine = ship.on ? [ship.name, ship.phone, ship.address].filter(Boolean).join(", ") : "";
  const out = [
    `*${coName(co, lang)}*`,
    `${bn ? "অর্ডার" : "Order"}: D-${id}`,
    `${bn ? "নাম" : "Name"}: ${row.customer ?? row.d.contact ?? "—"}`,
    "",
    ...lines.slice(0, MAX_LINES).map((l, i) => `${i + 1}. ${l.name} — ${waQty(l.q)} × ${waTk(l.p)}${l.d ? ` − ${waTk(l.d)}` : ""} = ${waTk(l.t)}`),
    ...more(lines.length, lang),
    "",
  ];
  if (disc > 0) out.push(`${bn ? "ছাড়" : "Discount"}: − ${waTk(disc)}`);
  if (chg > 0) out.push(`${bn ? "ডেলিভারি/সার্ভিস চার্জ" : "Charge"}: + ${waTk(chg)}`);
  out.push(`*${bn ? "মোট" : "Total"}: ৳ ${waTk(total)}*`);
  if (paid > 0) out.push(`${bn ? "অগ্রিম" : "Advance"}: ${waTk(paid)}`, `${bn ? "বাকি" : "Balance"}: ${waTk(total - paid)}`);
  if (shipLine) out.push("", `🚚 ${bn ? "পাঠানো হবে" : "Ship to"}: ${shipLine}`);
  out.push("", bn ? "অর্ডারটি নিশ্চিত করতে এই মেসেজের উত্তর দিন। ধন্যবাদ।" : "Please reply to confirm this order. Thank you.");
  const contactDigits = (row.d.contact ?? "").match(/[+\d][\d\s-]{9,}/)?.[0] ?? null;
  return {
    text: out.join("\n"),
    fileName: `D-${id}`,
    images: docImages("draft", id, lang),
    phones: phoneList([
      { label: bn ? "কাস্টমার" : "Customer", phone: row.phone },
      { label: bn ? "প্রাপক" : "Recipient", phone: ship.on ? ship.phone : null },
      { label: bn ? "যোগাযোগ" : "Contact", phone: contactDigits },
    ]),
  };
}

/** তালিকার সারি থেকে ছোট সারাংশ (আইটেম ছাড়া) */
export function shortDocText(o: { company?: string; title: string; no: string; date: string; party?: string | null; total: number; paid: number; dueWord: string; ship?: string | null }, lang: Lang) {
  const bn = lang === "bn";
  const out = [o.company ? `*${o.company}*` : "", `${o.title}: ${o.no}`, `${bn ? "তারিখ" : "Date"}: ${fmtDate(o.date, "en")}`].filter(Boolean);
  if (o.party) out.push(`${bn ? "নাম" : "Name"}: ${o.party}`);
  out.push(`*${bn ? "মোট" : "Total"}: ৳ ${waTk(o.total)}*`, `${bn ? "পরিশোধ" : "Paid"}: ${waTk(o.paid)}`);
  if (o.total - o.paid > 0.004) out.push(`${o.dueWord}: ${waTk(o.total - o.paid)}`);
  if (o.ship) out.push(`🚚 ${bn ? "পাঠানো হবে" : "Ship to"}: ${o.ship}`);
  out.push("", bn ? "ধন্যবাদ।" : "Thank you.");
  return out.join("\n");
}

/** তালিকা থেকে যেকোনো ছোট মেসেজ: শিরোনাম + লাইনগুলো */
export function shortText(head: { company?: string; title: string; no: string; date?: string }, rows: (string | null | undefined | false)[], lang: Lang) {
  const out = [head.company ? `*${head.company}*` : "", `${head.title}: ${head.no}`, head.date ? `${lang === "bn" ? "তারিখ" : "Date"}: ${fmtDate(head.date, "en")}` : ""];
  return [...out.filter(Boolean), ...rows.filter((x): x is string => typeof x === "string" && x !== ""), "", lang === "bn" ? "ধন্যবাদ।" : "Thank you."].join("\n");
}

/** "রহিম, 01712-345678" → "01712-345678" */
export const phoneIn = (s: string | null | undefined) => (s ?? "").match(/[+\d][\d\s-]{9,}/)?.[0] ?? null;

/** তালিকার মেসেজের জন্য কোম্পানির নাম */
export async function companyName(lang: Lang): Promise<string> {
  return coName(await firstCompany(), lang);
}

/* ───────── WhatsApp-এ পাঠানোর ছবি (প্রিন্ট পাতা লুকিয়ে খুলে) ───────── */
export function saleImages(id: number, lang: Lang, ship: boolean, challanFirst: boolean): ShareImage[] {
  const bn = lang === "bn";
  const inv = { label: bn ? "A4 ইনভয়েস" : "A4 invoice", url: `/print/sale/${id}?size=a4` };
  const pos = { label: bn ? "৮০ মিমি রিসিট" : "80mm receipt", url: `/print/sale/${id}?size=pos` };
  const ch = { label: bn ? "ডেলিভারি চালান" : "Delivery challan", url: `/print/sale/${id}?size=challan` };
  return challanFirst ? [ch, inv] : ship ? [inv, pos, ch] : [inv, pos];
}

export function docImages(kind: "purchase" | "voucher" | "transfer" | "draft" | "requisition", id: number, lang: Lang): ShareImage[] {
  const bn = lang === "bn";
  const a4 = { label: "A4", url: `/print/${kind}/${id}?size=a4` };
  const pos = { label: bn ? "৮০ মিমি" : "80mm", url: `/print/${kind}/${id}?size=pos` };
  if (kind === "draft") return [a4, pos, { label: bn ? "দাম ছাড়া" : "No price", url: `/print/draft/${id}?size=a4&price=0` }];
  return [a4, pos];
}

/* ───────── রিকুইজিশন (চাহিদাপত্র) ───────── */
export async function requisitionShare(id: number, lang: Lang): Promise<ShareData | null> {
  const bn = lang === "bn";
  const res = await db.execute(reqSummarySql(sql`r.id = ${id}`));
  const r = res.rows[0] as { req_warehouse_id: number; supply_warehouse_id: number; req_wh: string; sup_wh: string; doc_date: string; needed_by: string | null; priority: string; note: string | null; state: keyof typeof REQ_STATES } | undefined;
  if (!r) return null;
  const lines = await reqLines(id, r.req_warehouse_id, r.supply_warehouse_id);
  const co = await firstCompany();
  const st = REQ_STATES[r.state];
  const out = [
    `*${coName(co, lang)}*`,
    `${bn ? "রিকুইজিশন" : "Requisition"}: ${reqNo(id)}${r.priority === "urgent" ? (bn ? " ⚠ জরুরি" : " ⚠ URGENT") : ""}`,
    `${bn ? "তারিখ" : "Date"}: ${fmtDate(r.doc_date, "en")}${r.needed_by ? ` · ${bn ? "লাগবে" : "Needed by"}: ${fmtDate(r.needed_by, "en")}` : ""}`,
    `${r.sup_wh} → ${r.req_wh}`,
    `${bn ? "অবস্থা" : "Status"}: ${bn ? st.bn : st.en}`,
    "",
    ...lines.slice(0, MAX_LINES).map((l, i) => {
      const rem = Math.max(0, l.qty - l.sent);
      return `${i + 1}. ${l.name} — ${waQty(l.qty)}${l.sent ? ` (${bn ? "পাঠানো" : "sent"} ${waQty(l.sent)}${rem ? `, ${bn ? "বাকি" : "left"} ${waQty(rem)}` : ""})` : ""}${l.note ? ` · ${l.note}` : ""}`;
    }),
    ...more(lines.length, lang),
    "",
    `*${bn ? "মোট" : "Total"}: ${waQty(lines.reduce((a, l) => a + l.qty, 0))} ${bn ? "কপি" : "pcs"}*`,
  ];
  if (r.note) out.push(`${bn ? "বিবরণ" : "Note"}: ${r.note}`);
  return { text: out.join("\n"), phones: [], fileName: reqNo(id), images: docImages("requisition", id, lang) };
}
