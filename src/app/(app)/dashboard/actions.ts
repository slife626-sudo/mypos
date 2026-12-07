"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { canUseWarehouse } from "@/lib/docs";

/** মাসিক বিক্রির টার্গেট ঠিক করা (শাখা-ভিত্তিক বা সব শাখা মিলিয়ে) */
export async function setTarget(_: unknown, fd: FormData): Promise<{ ok?: string; err?: string }> {
  const user = await requirePerm("reports.view");
  const month = String(fd.get("month") ?? "");
  const whRaw = String(fd.get("warehouse_id") ?? "");
  const amount = Number(String(fd.get("amount") ?? "").replace(/[,\s]/g, ""));
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { err: "মাস সঠিক নয়" };
  if (!Number.isFinite(amount) || amount < 0 || amount > 1e12) return { err: "সঠিক টাকার অংক দিন" };
  const wh = whRaw ? Number(whRaw) : null;
  if (wh != null && !(await canUseWarehouse(user, wh))) return { err: "এই শাখার অনুমতি নেই" };
  if (wh == null && !user.isSuperadmin) return { err: "সব শাখার টার্গেট শুধু সুপার অ্যাডমিন দিতে পারবেন" };

  if (amount === 0) {
    await db.execute(sql`delete from sales_targets where month = ${month} and warehouse_id is not distinct from ${wh}`);
  } else {
    await db.execute(sql`
      insert into sales_targets (month, warehouse_id, amount) values (${month}, ${wh}, ${amount.toFixed(2)})
      on conflict (month, warehouse_id) do update set amount = excluded.amount, updated_at = now()`);
  }
  revalidatePath("/dashboard");
  return { ok: "টার্গেট সংরক্ষণ হয়েছে" };
}
