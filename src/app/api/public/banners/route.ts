import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson, publicOptions } from "@/lib/public-api";
import { webBanners } from "@/lib/web-home";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/** ব্যানার: GET /api/public/banners (হোমপেইজ) · ?category=islamic-books (ওই ক্যাটাগরি পাতার উপরের ব্যানার) */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const catSlug = u.searchParams.get("category")?.toLowerCase() || null;
  if (!catSlug) return publicJson({ banners: await webBanners("home") });
  const r = await db.execute(sql`select id from item_categories where lower(slug) = ${catSlug} and active limit 1`);
  if (!r.rows.length) return publicJson({ error: "category not found" }, 404);
  return publicJson({ banners: await webBanners("category", Number((r.rows[0] as { id: number }).id)) });
}
