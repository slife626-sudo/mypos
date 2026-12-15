import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/** ল্যান্ডিং পেইজ কতবার দেখা হলো (এক ব্রাউজার থেকে এক বসায় একবার — গোনে ব্রাউজার) */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { slug?: unknown } | null;
  const slug = String(b?.slug ?? "").slice(0, 120);
  if (/^[a-z0-9-]+$/.test(slug)) {
    try {
      await db.execute(sql`update web_landing_pages set views = views + 1 where slug = ${slug} and active and live is not null`);
    } catch {
      /* টেবিল নেই — গোনা বাদ */
    }
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
