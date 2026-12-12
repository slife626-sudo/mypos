import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Review = { id: number; name: string; rating: number; body: string; reply: string | null; date: string };
export type ReviewSummary = { avg: number; count: number; dist: number[]; list: Review[] };

/** বইয়ের অনুমোদিত রিভিউ — নতুনগুলো আগে (টেবিল না থাকলে খালি) */
export async function productReviews(itemId: number): Promise<ReviewSummary> {
  try {
    const r = await db.execute(sql`select id, name, rating, body, reply, to_char(created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as d
      from product_reviews where item_id = ${itemId} and status = 'approved' order by created_at desc limit 200`);
    const list = (r.rows as { id: number; name: string; rating: number; body: string; reply: string | null; d: string }[]).map((x) => ({
      id: Number(x.id),
      name: x.name,
      rating: Number(x.rating),
      body: x.body,
      reply: x.reply,
      date: x.d,
    }));
    const dist = [5, 4, 3, 2, 1].map((s) => list.filter((x) => x.rating === s).length);
    const avg = list.length ? list.reduce((a, x) => a + x.rating, 0) / list.length : 0;
    return { avg, count: list.length, dist, list };
  } catch {
    return { avg: 0, count: 0, dist: [0, 0, 0, 0, 0], list: [] };
  }
}
