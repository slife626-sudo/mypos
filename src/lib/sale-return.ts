import { sql } from "drizzle-orm";
import { db } from "@/db";
import { parseMoney } from "./amount";

/** ইনভয়েসের ডেলিভারি/সার্ভিস চার্জের কত এখনো ফেরত দেওয়া হয়নি (পয়সা) */
export async function saleChargeLeft(saleId: number, serviceCharge: string): Promise<bigint> {
  const charge = parseMoney(serviceCharge) ?? 0n;
  if (charge <= 0n) return 0n;
  const res = await db.execute(sql`select coalesce(sum(charge_refund), 0)::text as v from sale_returns where sale_id = ${saleId}`);
  const used = parseMoney((res.rows[0] as { v: string }).v) ?? 0n;
  return charge > used ? charge - used : 0n;
}
