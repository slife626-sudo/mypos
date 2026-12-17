import { sql } from "drizzle-orm";
import { db } from "@/db";
import { partyOptions } from "@/lib/docs";
import { rateItems } from "@/lib/rate-items";
import { cleanLines, freshLines, type QShape } from "@/lib/quote-calc";
import { companyName } from "@/lib/share";

/** এডিটরের তালিকাগুলো: সেভ করা দর, আগের হিসাব, আগের কাজ, কাস্টমার */
export async function quoteLists() {
  const [sets, qs, os, cust, company, rates] = await Promise.all([
    db.execute(sql`select id, name, shape, forma_pages as "formaPages", lines from production_rate_sets order by name`),
    db.execute(sql`select id, title, qty from production_quotes order by id desc limit 60`),
    db.execute(sql`select o.id, coalesce(nullif(o.title, ''), nullif(i.name_bn, ''), i.name) as title, o.inner_qty as qty from production_orders o join items i on i.id = o.item_id
      where o.status <> 'cancelled' and exists (select 1 from production_costs c where c.order_id = o.id) order by o.id desc limit 60`),
    partyOptions("customer"),
    companyName("bn"),
    rateItems(),
  ]);
  type T = { id: number; title: string; qty: number };
  return {
    /** প্যাকেজ: নাম দিয়ে রাখা বাছাই; দর তালিকার এখনকারটা */
    sets: (sets.rows as { id: number; name: string; shape: QShape; formaPages: number; lines: unknown }[]).map((s) => ({ ...s, lines: freshLines(cleanLines(s.lines).lines, rates ?? []).lines })),
    quotes: qs.rows as T[],
    orders: os.rows as T[],
    customers: cust.map((c) => ({ id: c.id, name: c.phone ? `${c.name} (${c.phone})` : c.name })),
    phones: Object.fromEntries(cust.map((c) => [String(c.id), c.phone ?? ""])),
    company,
    /** দরের আইটেম; production-4.sql না চালালে null */
    rates,
  };
}
