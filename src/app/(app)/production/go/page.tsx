import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";

/** জার্নাল ও স্টক লেজার থেকে প্রোডাকশন অর্ডারে যাওয়া (c = খরচ, d = গুদামে পাঠানো, m = নষ্ট/অবশিষ্ট) */
export default async function Go({ searchParams }: { searchParams: Promise<{ c?: string; d?: string; m?: string }> }) {
  await requirePerm("production.view");
  const sp = await searchParams;
  const [t, id] = sp.c ? ["production_costs", sp.c] : sp.d ? ["production_deliveries", sp.d] : ["production_moves", sp.m ?? ""];
  if (!/^\d{1,9}$/.test(id)) redirect("/production");
  const r = await db.execute(sql`select order_id from ${sql.raw(t)} where id = ${Number(id)}`);
  const o = (r.rows[0] as { order_id: number } | undefined)?.order_id;
  redirect(o ? `/production/${o}#log` : "/production");
}
