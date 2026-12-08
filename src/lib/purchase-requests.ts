import { sql } from "drizzle-orm";
import { db } from "@/db";

/** ক্রয় সেভ হলে চাহিদা তালিকার সারিগুলো "কেনা হয়েছে" */
export async function markRequestsPurchased(raw: unknown, purchaseId: number) {
  const list = String(raw ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 1000);
  if (!list.length) return;
  await db.execute(sql`
    update purchase_requests set status = 'purchased', purchase_id = ${purchaseId}, updated_at = now()
    where status = 'open' and id in (${sql.join(list.map((x) => sql`${x}`), sql`, `)})`);
}
