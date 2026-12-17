"use server";

import { inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { productionRates } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { asBatch } from "@/lib/doc-actions";
import { rateItems, sheetReady } from "@/lib/rate-items";
import { cleanLines, cleanRate, qn, type QLine, type QRate } from "@/lib/quote-calc";

type Out = { ok: true; rates: QRate[] } | { ok: false; error: string };
const NO_SQL = "Neon-এ production-4.sql ও production-5.sql চালানো হয়নি";

/** পুরো তালিকা একবারে সেভ: নতুন, বদলানো ও বাদ দেওয়া */
export async function saveRates(p: { rows: (Omit<QRate, "id"> & { id: number | null })[]; removed: number[] }): Promise<Out> {
  await requirePerm("production.quote");
  const old = await rateItems();
  if (!old || !(await sheetReady())) return { ok: false, error: NO_SQL };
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
    const row = { name: c.name, step: c.step, place: c.place, basis: c.basis, rate: c.rate || "0", per: c.per || "0", waste: c.waste || "0", sheet: c.sheet, updatedAt: new Date() };
    if (x.id && !ids.has(Number(x.id))) continue; // অন্য কেউ এর মধ্যে মুছে ফেলেছে
    if (!x.id) ops.push(db.insert(productionRates).values(row));
    else {
      const was = old.find((o) => o.id === Number(x.id))!;
      if (was.name !== c.name || was.step !== c.step || was.place !== c.place || was.basis !== c.basis || was.rate !== c.rate || was.per !== c.per || was.waste !== c.waste || was.sheet !== c.sheet) ops.push(db.update(productionRates).set(row).where(sql`${productionRates.id} = ${Number(x.id)}`));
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
  if (!old || !(await sheetReady())) return { ok: false, error: NO_SQL };
  const c = cleanRate(p);
  if ("error" in c) return { ok: false, error: c.error };
  if (old.some((r) => r.step === c.step && r.place === c.place && r.name.toLowerCase() === c.name.toLowerCase())) return { ok: false, error: `"${c.name}" আগেই তালিকায় আছে` };
  const [r] = await db.insert(productionRates).values({ ...c, rate: c.rate || "0", per: c.per || "0", waste: c.waste || "0" }).returning({ id: productionRates.id });
  revalidatePath("/production/rates");
  return { ok: true, rate: { ...c, id: r.id } };
}

/** খরচের হিসাবে লেখা সব দর একবারে তালিকায়: যেটা আছে তার দর বদলায়, যেটা নেই যোগ হয় */
export async function rememberRates(p: { lines: QLine[]; flat: boolean }): Promise<Out & { count?: number }> {
  await requirePerm("production.quote");
  const old = await rateItems();
  if (!old || !(await sheetReady())) return { ok: false, error: NO_SQL };
  const { lines, bad } = cleanLines(p.lines);
  if (bad) return { ok: false, error: `"${bad}" লাইনের দর সংখ্যায় লিখুন` };
  const ops: BatchItem<"pg">[] = [];
  const done = new Set<string>();
  for (const l of lines) {
    if (!l.on || !(qn(l.rate) > 0)) continue;
    const place = p.flat || l.lane === "final" ? "any" : l.lane;
    const was = old.find((r) => r.id === l.rid && r.step === l.step) ?? old.find((r) => r.step === l.step && r.name.toLowerCase() === l.name.toLowerCase() && (r.place === place || r.place === "any" || p.flat));
    const key = was ? `#${was.id}` : `${l.step}|${place}|${l.name.toLowerCase()}`;
    if (done.has(key)) continue;
    done.add(key);
    if (was) {
      if (qn(was.rate) !== qn(l.rate) || was.basis !== l.basis) ops.push(db.update(productionRates).set({ rate: l.rate, basis: l.basis, updatedAt: new Date() }).where(sql`${productionRates.id} = ${was.id}`));
    } else {
      const c = cleanRate({ name: l.name, step: l.step, place, basis: l.basis, rate: l.rate, waste: l.waste, sheet: l.sheet });
      if ("error" in c) return { ok: false, error: c.error };
      ops.push(db.insert(productionRates).values({ ...c, per: "0", waste: c.waste || "0" }));
    }
  }
  if (ops.length) await db.batch(asBatch(ops));
  revalidatePath("/production/rates");
  return { ok: true, rates: (await rateItems()) ?? [], count: ops.length };
}
