"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { costMismatches } from "@/lib/cost-check";
import { asBatch } from "@/lib/doc-actions";
import { allowedWarehouses } from "@/lib/docs";

/**
 * একটা বইয়ের ভুল ক্রয়মূল্যে বসা বিক্রিগুলো আসল দরে আনা।
 * বিক্রির দাম, বাকি, নগদ, স্টকের সংখ্যা বদলায় না — শুধু খরচ, লাভ ও স্টকের মূল্য। জার্নাল ট্রিগার নিজেই আবার লেখে।
 */
export async function fixSaleCost(fd: FormData) {
  const user = await requirePerm("transactions.manage");
  const itemId = Number(fd.get("itemId"));
  const from = String(fd.get("from") ?? "");
  const to = String(fd.get("to") ?? "");
  const wh = (await allowedWarehouses(user)).map((w) => w.id);
  // এখনকার অবস্থা থেকে আবার যাচাই: গরমিলটা সত্যিই আছে, আর নতুন দরটা আসল কোনো ক্রয়ের
  const bad = (await costMismatches(wh)).find((x) => x.itemId === itemId && x.cost === from);
  if (!bad) redirect("/purchases/cost-check?err=gone");
  if (!bad!.options.some((o) => o.cost === to)) redirect("/purchases/cost-check?err=bad");

  const whs = sql.join(wh.map((x) => sql`${x}`), sql`, `);
  const r = await db.execute(sql`select distinct ref_type, ref_id from stock_movements
    where item_id = ${itemId} and unit_cost = ${from}::numeric and ref_type in ('sale', 'sale_return') and warehouse_id in (${whs})`);
  const ids = (t: string) => (r.rows as { ref_type: string; ref_id: number }[]).filter((x) => x.ref_type === t).map((x) => Number(x.ref_id));
  const list = (l: number[]) => sql.join(l.map((x) => sql`${x}`), sql`, `);
  const s = ids("sale");
  const ret = ids("sale_return");
  await db.batch(
    asBatch([
      ...(s.length ? [db.execute(sql`update sale_lines set unit_cost = ${to}::numeric where item_id = ${itemId} and unit_cost = ${from}::numeric and sale_id in (${list(s)})`)] : []),
      db.execute(sql`update stock_movements set unit_cost = ${to}::numeric
        where item_id = ${itemId} and unit_cost = ${from}::numeric and ref_type in ('sale', 'sale_return') and warehouse_id in (${whs})`),
      ...(s.length ? [db.execute(sql`update sales set updated_at = now() where id in (${list(s)})`)] : []),
      ...(ret.length ? [db.execute(sql`update sale_returns set updated_at = now() where id in (${list(ret)})`)] : []),
    ]),
  );
  for (const p of ["/purchases", "/purchases/cost-check", "/transactions", "/reports/summary", "/dashboard"]) revalidatePath(p);
  redirect("/purchases/cost-check?ok=fixed");
}
