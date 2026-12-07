import { sql } from "drizzle-orm";
import { db } from "@/db";
export { scheduleDates } from "./installments-dates";

/** মোট টাকা সমান ভাগ (পয়সায়), বাড়তি পয়সা শেষ কিস্তিতে */
export function splitAmount(totalPaisa: bigint, count: number): bigint[] {
  const each = totalPaisa / BigInt(count);
  const arr = Array.from({ length: count }, () => each);
  arr[count - 1] += totalPaisa - each * BigInt(count);
  return arr;
}

export type DueRow = { id: number; seq: number; due_date: string; amount: number; paid: number; status: "paid" | "partial" | "overdue" | "upcoming" };

/** একটা প্ল্যানের কিস্তি — আদায় হওয়া টাকা আগের কিস্তি থেকে পরপর বসানো (FIFO) */
export async function planSchedule(planId: number, today: string): Promise<{ dues: DueRow[]; paid: number }> {
  const [d, p] = await Promise.all([
    db.execute(sql`select id, seq, due_date::text, amount::float from installment_dues where plan_id = ${planId} order by seq`),
    db.execute(sql`
      select coalesce(sum(v.amount), 0)::float as paid from vouchers v
      join installment_dues d on d.id = v.installment_due_id
      where d.plan_id = ${planId} and v.status = 'posted'`),
  ]);
  let left = Number((p.rows[0] as { paid: number }).paid);
  const paidTotal = left;
  const dues = (d.rows as { id: number; seq: number; due_date: string; amount: number }[]).map((r) => {
    const amt = Number(r.amount);
    const got = Math.min(amt, Math.max(left, 0));
    left -= got;
    const status: DueRow["status"] = got >= amt - 0.005 ? "paid" : r.due_date < today ? "overdue" : got > 0 ? "partial" : "upcoming";
    return { ...r, amount: amt, paid: got, status };
  });
  return { dues, paid: paidTotal };
}

/** সব প্ল্যানের সারাংশ (তালিকা ও ড্যাশবোর্ডের জন্য) */
export async function planSummaries(today: string, status: "active" | "closed" | "all" = "active") {
  const res = await db.execute(sql`
    with paid as (
      select d.plan_id, sum(v.amount) as paid from vouchers v join installment_dues d on d.id = v.installment_due_id
      where v.status = 'posted' group by d.plan_id
    ), due as (
      select plan_id, sum(amount) filter (where due_date <= ${today}) as due_till_today, min(due_date) as first_due, max(due_date) as last_due
      from installment_dues group by plan_id
    )
    select p.id, p.customer_id, c.name as customer, c.phone, p.total::float, p.count, p.interval, p.status, p.sale_id,
           coalesce(paid.paid, 0)::float as paid, coalesce(due.due_till_today, 0)::float as due_till_today,
           due.first_due::text, due.last_due::text,
           (select min(x.due_date)::text from installment_dues x
              where x.plan_id = p.id and (select coalesce(sum(y.amount), 0) from installment_dues y where y.plan_id = p.id and y.seq <= x.seq) > coalesce(paid.paid, 0) + 0.004) as next_due
    from installment_plans p join customers c on c.id = p.customer_id
    left join paid on paid.plan_id = p.id left join due on due.plan_id = p.id
    ${status === "all" ? sql`` : sql`where p.status = ${status}`}
    order by next_due nulls last, p.id`);
  return (res.rows as {
    id: number;
    customer_id: number;
    customer: string;
    phone: string | null;
    total: number;
    count: number;
    interval: string;
    status: string;
    sale_id: number | null;
    paid: number;
    due_till_today: number;
    first_due: string;
    last_due: string;
    next_due: string | null;
  }[]).map((r) => ({ ...r, overdue: Math.max(0, Number(r.due_till_today) - Number(r.paid)), remaining: Math.max(0, Number(r.total) - Number(r.paid)) }));
}
