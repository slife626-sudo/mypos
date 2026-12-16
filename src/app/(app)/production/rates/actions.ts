"use server";

import { inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { productionRates } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { asBatch } from "@/lib/doc-actions";
import { rateItems } from "@/lib/rate-items";
import { cleanRate, type QRate } from "@/lib/quote-calc";

type Out = { ok: true; rates: QRate[] } | { ok: false; error: string };
const NO_SQL = "Neon-এ production-4.sql চালানো হয়নি";

/** পুরো তালিকা একবারে সেভ: নতুন, বদলানো ও বাদ দেওয়া */
export async function saveRates(p: { rows: (Omit<QRate, "id"> & { id: number | null })[]; removed: number[] }): Promise<Out> {
  await requirePerm("production.quote");
  const old = await rateItems();
  if (!old) return { ok: false, error: NO_SQL };
  const ids = new Set(old.map((r) => r.id));
  const ops: BatchItem<"pg">[] = [];
  const seen = new Set<string>();
  const removed = (Array.isArray(p.removed) ? p.removed : []).map(Number).filter((x) => ids.has(x));
  if (removed.length) ops.push(db.delete(productionRates).where(inArray(productionRates.id, removed)));
  for (const x of (Array.isArray(p.rows) ? p.rows : []).slice(0, 500)) {
    const c = cleanRate(x);
    if ("error" in c) return { ok: false, error: c.error };
    const key = `${c.step}|${c.place}|${c.name.toLowerCase()}`;
    if (seen.has(key)) return { ok: false, error: `"${c.name}" একই ধরনে দুবার আছে। একটা বাদ দিন বা নাম বদলান।` };
    seen.add(key);
    const row = { name: c.name, step: c.step, place: c.place, basis: c.basis, rate: c.rate || "0", per: c.per || "0", waste: c.waste || "0", updatedAt: new Date() };
    if (x.id && !ids.has(Number(x.id))) continue; // অন্য কেউ এর মধ্যে মুছে ফেলেছে
    if (!x.id) ops.push(db.insert(productionRates).values(row));
    else {
      const was = old.find((o) => o.id === Number(x.id))!;
      if (was.name !== c.name || was.step !== c.step || was.place !== c.place || was.basis !== c.basis || was.rate !== c.rate || was.per !== c.per || was.waste !== c.waste) ops.push(db.update(productionRates).set(row).where(sql`${productionRates.id} = ${Number(x.id)}`));
    }
  }
  if (ops.length) await db.batch(asBatch(ops));
  revalidatePath("/production/rates");
  return { ok: true, rates: (await rateItems()) ?? [] };
}

/** খরচের হিসাব থেকেই একটা নাম তালিকায় রাখা */
export async function addRate(p: Omit<QRate, "id">): Promise<{ ok: true; rate: QRate } | { ok: false; error: string }> {
  await requirePerm("production.quote");
  const old = await rateItems();
  if (!old) return { ok: false, error: NO_SQL };
  const c = cleanRate(p);
  if ("error" in c) return { ok: false, error: c.error };
  if (old.some((r) => r.step === c.step && r.place === c.place && r.name.toLowerCase() === c.name.toLowerCase())) return { ok: false, error: `"${c.name}" আগেই তালিকায় আছে` };
  const [r] = await db.insert(productionRates).values({ ...c, rate: c.rate || "0", per: c.per || "0", waste: c.waste || "0" }).returning({ id: productionRates.id });
  revalidatePath("/production/rates");
  return { ok: true, rate: { ...c, id: r.id } };
}
