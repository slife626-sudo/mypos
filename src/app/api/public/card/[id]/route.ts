import { sql } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";

export const runtime = "nodejs";

/**
 * Messenger-এর কার্ডের ছবি (১২০০×৬২৮)। Messenger চওড়া ছবি চায়, লম্বা প্রচ্ছদ দিলে উপর-নিচ কেটে ফেলে।
 * তাই পুরো প্রচ্ছদ মাঝখানে, পেছনে তারই ঝাপসা ছায়া। শুধু নিজেদের বইয়ের ছবিই খোলে।
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return new Response("Not found", { status: 404 });
  const r = await db.execute(sql`select image_url from items where id = ${id} and active`);
  const url = (r.rows[0] as { image_url: string | null } | undefined)?.image_url;
  if (!url || !/^https:\/\//i.test(url)) return new Response("Not found", { status: 404 });
  try {
    const f = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!f.ok || Number(f.headers.get("content-length") ?? 0) > 12_000_000) throw new Error("image");
    const src = Buffer.from(await f.arrayBuffer());
    const [back, cover] = await Promise.all([
      sharp(src).rotate().resize(120, 63, { fit: "cover" }).flatten({ background: "#ffffff" }).blur(6).modulate({ brightness: 0.8 }).resize(1200, 628).toBuffer(),
      sharp(src).rotate().resize(1120, 580, { fit: "inside" }).flatten({ background: "#ffffff" }).toBuffer(),
    ]);
    const out = await sharp(back).composite([{ input: cover, gravity: "centre" }]).jpeg({ quality: 86 }).toBuffer();
    return new Response(new Uint8Array(out), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=2592000" } });
  } catch {
    return new Response("Not available", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
