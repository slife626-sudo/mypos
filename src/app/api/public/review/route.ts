import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/** ওয়েবসাইট থেকে রিভিউ জমা: POST /api/public/review — ERP-তে অনুমোদনের অপেক্ষায় থাকে */
const no = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const s = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, max);

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return no("তথ্য পড়া যায়নি");
  }
  if (s(b.website, 50)) return no("রিভিউ নেওয়া যায়নি"); // স্প্যাম-বট
  const itemId = Number(b.itemId);
  const name = s(b.name, 100).replace(/\s+/g, " ");
  const phone = s(b.phone, 20).replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c))).replace(/\D/g, "").slice(-11);
  const rating = Math.round(Number(b.rating));
  const body = s(b.body, 2000);
  if (!Number.isInteger(itemId) || itemId <= 0) return no("বই পাওয়া যায়নি");
  if (name.length < 2) return no("আপনার নাম লিখুন");
  if (!(rating >= 1 && rating <= 5)) return no("তারকা দিয়ে রেটিং দিন");
  if (body.length < 5) return no("কয়েকটা শব্দে আপনার মতামত লিখুন");
  const [it, recent] = await Promise.all([
    db.execute(sql`select 1 from items where id = ${itemId} and active and is_ecommerce`),
    db.execute(sql`select count(*)::int as n from product_reviews where created_at > now() - interval '1 hour'
      and (item_id = ${itemId} and (name = ${name} or (${phone} <> '' and phone = ${phone})))`),
  ]);
  if (!it.rows.length) return no("বই পাওয়া যায়নি");
  if (Number((recent.rows[0] as { n: number }).n) >= 2) return no("আপনার রিভিউ আগেই জমা হয়েছে — অনুমোদনের পর দেখাবে", 429);
  await db.execute(sql`insert into product_reviews (item_id, name, phone, rating, body) values (${itemId}, ${name}, ${phone || null}, ${rating}, ${body})`);
  return NextResponse.json({ ok: true });
}
