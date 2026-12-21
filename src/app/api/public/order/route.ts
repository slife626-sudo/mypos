import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, saleDrafts } from "@/db/schema";
import { getSite } from "@/lib/shop";
import { WEB_STOCK, pkgStockSql } from "@/lib/web-catalog";

export const dynamic = "force-dynamic";

/**
 * ওয়েবসাইট থেকে অর্ডার: POST /api/public/order
 * দাম সবসময় সার্ভারে নতুন করে হিসাব হয় (কার্টের দাম বিশ্বাস করা হয় না)।
 * অর্ডারটা ERP-র "অর্ডার ও ড্রাফট" বক্সে 🛒 ইকমার্স হিসেবে জমা হয় — সেখান থেকে খুলে বিক্রয় সেভ করলেই স্টক/হিসাব হয়।
 */
const no = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });
const s = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** বাংলা অঙ্কও ইংরেজিতে; 8801… / +8801… → 01… */
function normPhone(v: unknown) {
  const d = String(v ?? "")
    .replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)))
    .replace(/\D/g, "")
    .replace(/^88(?=01)/, "");
  return /^01[3-9]\d{8}$/.test(d) ? d : "";
}

/** কোন ল্যান্ডিং পেইজ থেকে অর্ডার (না থাকলে null — অর্ডার আটকায় না) */
async function landingOf(slug: unknown): Promise<{ id: number; title: string } | null> {
  const x = String(slug ?? "").slice(0, 120);
  if (!/^[a-z0-9-]+$/.test(x)) return null;
  try {
    const r = await db.execute(sql`select id, title from web_landing_pages where slug = ${x} limit 1`);
    const p = r.rows[0] as { id: number; title: string } | undefined;
    return p ? { id: Number(p.id), title: p.title } : null;
  } catch {
    return null;
  }
}

type InLine = { id: number; variantId: number | null; qty: number };
type ItemRow = { id: number; sku: string; name: string; unit: string; mrp: number; disc: number; camp: number; freeship: boolean; orderable: boolean };
type VarRow = { id: number; item_id: number; barcode: string; label: string; mrp: number | null; disc: number | null; orderable: boolean };

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return no("তথ্য পড়া যায়নি");
  }
  // স্প্যাম-বট: লুকানো ঘর পূরণ করলে চুপচাপ বাতিল
  if (s(b.website, 50)) return no("অর্ডার নেওয়া যায়নি");

  // quote = শুধু দাম/ডেলিভারি হিসাব (চেকআউট পাতা খোলার সময়), অর্ডার জমা হয় না
  const quote = b.quote === true;
  const name = s(b.name, 100);
  const phone = normPhone(b.phone);
  const address = s(b.address, 500);
  const note = s(b.note, 500);
  const pay = b.pay === "bkash" ? "bkash" : "cod";
  const trx = s(b.trx, 40).toUpperCase();
  const site = await getSite();
  const zone = site.shipZones[Number(b.zone)];
  if (!quote) {
    if (name.length < 2) return no("আপনার নাম লিখুন");
    if (!phone) return no("সঠিক মোবাইল নম্বর লিখুন (01XXXXXXXXX)");
    if (address.length < 6) return no("পূর্ণ ঠিকানা লিখুন");
    if (!zone) return no("ডেলিভারি এলাকা বেছে নিন");
    if (pay === "bkash" && !site.bkash) return no("এখন শুধু ক্যাশ অন ডেলিভারি চালু আছে");
    if (pay === "bkash" && trx.length < 6) return no("বিকাশের TrxID লিখুন");
  }

  // কার্টের লাইন — একই বই/কপি দুইবার থাকলে যোগ করে এক লাইন
  const raw = Array.isArray(b.lines) ? (b.lines as Record<string, unknown>[]).slice(0, 60) : [];
  const lines: InLine[] = [];
  for (const x of raw) {
    const id = Number(x?.id);
    const variantId = Number(x?.variantId) || null;
    const qty = Math.floor(Number(x?.qty));
    if (!Number.isInteger(id) || id <= 0 || !(qty > 0)) continue;
    const ex = lines.find((l) => l.id === id && l.variantId === variantId);
    if (ex) ex.qty = Math.min(99, ex.qty + qty);
    else lines.push({ id, variantId, qty: Math.min(99, qty) });
  }
  if (!lines.length) return no("কার্ট খালি");

  const ids = [...new Set(lines.map((l) => l.id))];
  const vids = lines.map((l) => l.variantId).filter((v): v is number => v !== null);
  const pct = (col: string) =>
    sql.raw(`least(90, greatest(0, case when (${col} ->> 'ecomm') ~ '^[0-9]+(\\.[0-9]+)?$' then (${col} ->> 'ecomm')::numeric end))`);
  const [ir, vr, recent, cust] = await Promise.all([
    db.execute(sql`
      select i.id, i.sku, coalesce(nullif(i.name_bn, ''), i.name) as name, i.unit, i.sale_price::float as mrp, coalesce(${pct("i.price_tiers")}, 0)::float as disc,
             web_camp_disc(i.id)::float as camp, exists (select 1 from web_item_camps(i.id) x where x.kind = 'freeship') as freeship,
             -- অর্ডার করা যাবে: বারকোড থাকলে অন্তত একটা প্রি-অর্ডার, বা STOCK-OUT/CLOSED নয় আর স্টক আছে; বারকোড না থাকলে স্টক আছে
             case when exists (select 1 from item_variants v where v.item_id = i.id)
               then exists (select 1 from item_variants v where v.item_id = i.id and (v.status = 'PRE-ORDER'
                      or (v.status not in ('STOCK-OUT', 'CLOSED') and (case when i.is_package then ${pkgStockSql(sql`i.id`)}
                            else coalesce((select sum(m.qty) from stock_movements m where m.warehouse_id not in (select fw.id from warehouses fw where fw.code like 'FAIR-%') and m.item_id = i.id and m.barcode = v.barcode), 0) end) > 0)))
               else ${WEB_STOCK} > 0 end as orderable
      from items i where i.id in ${sql`(${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`} and i.active and i.is_ecommerce`),
    vids.length
      ? db.execute(sql`
          select v.id, v.item_id, v.barcode, coalesce(nullif(v.description, ''), v.barcode) as label, v.price::float as mrp, ${pct("v.tiers")}::float as disc,
                 (v.status = 'PRE-ORDER' or (v.status not in ('STOCK-OUT', 'CLOSED')
                   and (case when (select it.is_package from items it where it.id = v.item_id) then ${pkgStockSql(sql`v.item_id`)}
                        else coalesce((select sum(m.qty) from stock_movements m where m.warehouse_id not in (select fw.id from warehouses fw where fw.code like 'FAIR-%') and m.item_id = v.item_id and m.barcode = v.barcode), 0) end) > 0)) as orderable
          from item_variants v where v.id in ${sql`(${sql.join(vids.map((x) => sql`${x}`), sql`, `)})`} and v.status <> 'CLOSED'`)
      : Promise.resolve({ rows: [] as unknown[] }),
    // একই নম্বর থেকে ঘণ্টায় ৫টার বেশি অর্ডার নয়
    quote
      ? Promise.resolve({ rows: [{ n: 0 }] as unknown[] })
      : db.execute(sql`select count(*)::int as n from sale_drafts where source = 'ecommerce' and contact like ${"%" + phone + "%"} and created_at > now() - interval '1 hour'`),
    quote
      ? Promise.resolve({ rows: [] as unknown[] })
      : db.execute(sql`select id, address from customers where right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 11) = ${phone} order by id limit 1`),
  ]);
  if (Number((recent.rows[0] as { n: number }).n) >= 5) return no("এই নম্বর থেকে অনেকগুলো অর্ডার হয়েছে — একটু পরে চেষ্টা করুন বা ফোন করুন", 429);

  const items = new Map((ir.rows as ItemRow[]).map((r) => [Number(r.id), r]));
  const vars = new Map((vr.rows as VarRow[]).map((r) => [Number(r.id), r]));
  const out: Record<string, unknown>[] = [];
  const prices: { id: number; variantId: number | null; price: number; mrp: number }[] = [];
  let subtotal = 0;
  let mrpTotal = 0;
  for (const l of lines) {
    const it = items.get(l.id);
    const v = l.variantId ? vars.get(l.variantId) : undefined;
    if (!it || (l.variantId && (!v || Number(v.item_id) !== l.id))) return no("কার্টের একটা বই এখন আর পাওয়া যাচ্ছে না — কার্ট থেকে মুছে আবার চেষ্টা করুন", 409);
    // স্টক আউট হলে অর্ডার নয় (প্রি-অর্ডার চলবে)
    if (!(v ? v.orderable : it.orderable)) return no(`"${it.name}" এখন স্টকে নেই — কার্ট থেকে মুছে আবার চেষ্টা করুন`, 409);
    const mrp = Number(v?.mrp) || Number(it.mrp) || 0;
    // বইয়ের/সংস্করণের অনলাইন ছাড় আর চলতি ক্যাম্পেইনের ছাড় — যেটা বেশি
    const d = Math.max(v && v.disc !== null ? Number(v.disc) : Number(it.disc) || 0, Number(it.camp) || 0);
    const price = Math.round(mrp - (mrp * d) / 100);
    subtotal += price * l.qty;
    prices.push({ id: l.id, variantId: l.variantId, price, mrp });
    mrpTotal += mrp * l.qty;
    out.push({
      itemId: it.id,
      sku: it.sku,
      name: it.name,
      unit: it.unit || "pcs",
      qty: String(l.qty),
      price: mrp.toFixed(2),
      // ছাড় = (MRP − অনলাইন দাম) × পরিমাণ; rate থাকায় এডিটরে পয়সার গরমিল হয় না
      discount: ((mrp - price) * l.qty).toFixed(2),
      rate: price.toFixed(2),
      pct: d ? String(Math.round(d * 100) / 100) : "",
      stock: null,
      barcode: v?.barcode ?? null,
      mrp,
      meta: v ? v.label : "",
    });
  }
  // ফ্রি শিপিং ক্যাম্পেইনের যেকোনো একটা বই থাকলেই পুরো অর্ডারে ডেলিভারি ফ্রি
  const campFree = lines.some((l) => items.get(l.id)?.freeship);
  const freeAll = campFree || (site.freeShipOver > 0 && subtotal >= site.freeShipOver);
  if (quote) return NextResponse.json({ ok: true, subtotal, freeship: freeAll, campFree, prices }, { headers: { "Cache-Control": "no-store" } });
  const charge = freeAll ? 0 : zone!.charge;
  const total = subtotal + charge;
  const payText = pay === "bkash" ? `বিকাশ/নগদ — TrxID: ${trx}` : "ক্যাশ অন ডেলিভারি";
  // ল্যান্ডিং পেইজের ফর্ম থেকে এলে কোন পেইজ, তা নোটে থাকে
  const lp = await landingOf(b.lp);
  const fullNote = [`🌐 ওয়েবসাইট অর্ডার · ${zone!.name} · ডেলিভারি ৳${charge}${campFree ? " (ফ্রি শিপিং অফার)" : ""} · ${payText}`, lp && `🚀 ল্যান্ডিং পেইজ: ${lp.title}`, note && `কাস্টমারের নোট: ${note}`].filter(Boolean).join("\n");
  const contact = `${name}, ${phone}, ${address}`.slice(0, 200);
  // কাস্টমার: একই মোবাইলে আগে থেকে থাকলে সেটা (ঠিকানা খালি থাকলে ভরে দিই); না থাকলে নতুন কাস্টমার
  const found = cust.rows[0] as { id: number; address: string | null } | undefined;
  let partyId = Number(found?.id) || null;
  let sameAddr = false;
  if (found) {
    if (!found.address?.trim()) {
      await db.execute(sql`update customers set address = ${address}, updated_at = now() where id = ${found.id}`);
      sameAddr = true;
    } else sameAddr = found.address.trim() === address;
  } else {
    const [nc] = await db.insert(customers).values({ name, phone, address }).returning({ id: customers.id });
    partyId = nc.id;
    sameAddr = true;
  }

  const data = {
    partyId,
    discount: "0",
    serviceCharge: charge.toFixed(2),
    paid: "0",
    paymentMethod: "cash",
    note: fullNote,
    priceTier: "",
    // কাস্টমারের ঠিকানাতেই পাঠাতে হলে শিপিং আলাদা লাগে না; পুরনো কাস্টমার অন্য ঠিকানা দিলে শিপিংয়ে
    ship: { on: !sameAddr, courier: true, name, phone, address, date: "", note: zone!.name, fromName: "", fromPhone: "", fromAddress: "" },
    lines: out,
    total,
    source: "ecommerce",
    contact,
  };
  const [r] = await db
    .insert(saleDrafts)
    .values({
      warehouseId: null,
      customerId: partyId,
      data,
      itemCount: out.length,
      total: total.toFixed(2),
      note: fullNote,
      source: "ecommerce",
      contact,
      createdBy: null,
    })
    .returning({ id: saleDrafts.id });
  if (lp) await db.execute(sql`update web_landing_pages set orders = orders + 1 where id = ${lp.id}`).catch(() => {});
  revalidatePath("/sales/drafts");
  return NextResponse.json(
    { ok: true, id: r.id, subtotal, charge, total, saved: Math.max(0, Math.round(mrpTotal - subtotal)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
