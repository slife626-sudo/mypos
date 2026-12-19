import { sql } from "drizzle-orm";
import { db } from "@/db";
import { courierReady } from "./courier";
import { FINAL, statusGroup } from "./courier-shared";
import { todayDhaka } from "./docs";

/** অর্ডার থেকে ডেলিভারি পর্যন্ত প্রতিটা ধাপে কয়টা: অর্ডার ও কুরিয়ার দুই পাতার উপরে একই সারি */
export type Flow = {
  orders: number | null; // null = এই ইউজার অর্ডার পাতা দেখতে পারেন না
  ordersToday: number;
  pending: number;
  days: number;
  moving: number;
  bookedToday: number;
  problem: number;
  done: number;
  doneToday: number;
  back: number;
  backToday: number;
};

export async function flowCounts(perms: Set<string>, days = 30): Promise<Flow> {
  const today = todayDhaka();
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const month = `${today.slice(0, 7)}-01`;
  const ready = await courierReady();
  const [o, p, ps] = await Promise.all([
    perms.has("sales.create")
      ? db
          .execute(sql`select count(*)::int as n, count(*) filter (where (created_at at time zone 'Asia/Dhaka')::date = ${today}::date)::int as t from sale_drafts`)
          .then((r) => r.rows[0] as { n: number; t: number })
      : Promise.resolve(null),
    // কুরিয়ার পাতার "পাঠানো বাকি"-র একই শর্ত
    db
      .execute(sql`select count(*)::int as n from sales s left join customers c on c.id = s.customer_id
        where s.status = 'posted' and s.doc_date >= ${from}
          and (coalesce(s.ship_address, '') <> '' or coalesce(s.ship_name, '') <> '' or coalesce(c.address, '') <> '')
          ${ready ? sql`and not exists (select 1 from courier_parcels p where p.sale_id = s.id and p.status not in ('failed', 'cancelled', 'cancelled_return_received', 'cancelled_return_proccessing', 'cancelled_return_rider_assigned'))` : sql``}`)
      .then((r) => Number((r.rows[0] as { n: number }).n)),
    ready
      ? db
          .execute(sql`select status, to_char(created_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as cd,
              to_char(coalesce(status_at, created_at) at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as sd
            from courier_parcels
            where status <> all(${`{${FINAL.join(",")}}`}::text[]) or coalesce(status_at, created_at) >= (${month}::date::timestamp at time zone 'Asia/Dhaka')
              or created_at >= (${today}::date::timestamp at time zone 'Asia/Dhaka')`)
          .then((r) => r.rows as { status: string; cd: string; sd: string }[])
      : Promise.resolve([]),
  ]);
  const f: Flow = { orders: o ? Number(o.n) : null, ordersToday: o ? Number(o.t) : 0, pending: p, days, moving: 0, bookedToday: 0, problem: 0, done: 0, doneToday: 0, back: 0, backToday: 0 };
  for (const x of ps) {
    if (x.cd === today && x.status !== "failed") f.bookedToday++;
    const g = statusGroup(x.status);
    if (g === "moving" || g === "booking") f.moving++;
    else if (g === "problem") { if (x.status !== "failed" || x.sd >= month) f.problem++; }
    else if (x.sd >= month) {
      if (g === "done") { f.done++; if (x.sd === today) f.doneToday++; }
      else { f.back++; if (x.sd === today) f.backToday++; }
    }
  }
  return f;
}
