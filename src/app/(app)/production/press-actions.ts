"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { isDate } from "@/lib/docs";
import { pressReady, pressSettings, type PressSet } from "@/lib/press";
import { cleanCaps, type Caps, type PaperUse } from "@/lib/press-calc";
import { qn } from "@/lib/quote-calc";
import { rateItems } from "@/lib/rate-items";

type Res = { ok: true } | { ok: false; error: string };
const NO_SQL = { ok: false as const, error: "Neon-এ production-6.sql চালানো হয়নি" };
const idOf = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2e9 ? Number(v) : 0);
const done = (id?: number): Res => {
  for (const p of ["/production", "/production/today", "/production/schedule", "/production/paper", ...(id ? [`/production/${id}`] : [])]) revalidatePath(p);
  return { ok: true };
};

/** কবে দিতে হবে ও জরুরি */
export async function setDue(id: number, p: { due?: string; rush?: boolean }): Promise<Res> {
  await requirePerm("production.work");
  if (!(await pressReady())) return NO_SQL;
  if (p.due && !isDate(p.due)) return { ok: false, error: "সঠিক তারিখ দিন" };
  if (p.due !== undefined) await db.execute(sql`update production_orders set due_date = ${p.due || null}::date where id = ${idOf(id)} and status = 'running'`);
  if (p.rush !== undefined) await db.execute(sql`update production_orders set rush = ${p.rush === true} where id = ${idOf(id)} and status = 'running'`);
  return done(id);
}

async function saveSettings(patch: Partial<PressSet>) {
  const v = { ...(await pressSettings()), ...patch };
  await db.execute(sql`insert into site_settings (key, value, updated_at) values ('production', ${JSON.stringify(v)}::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`);
}
export async function saveCaps(c: Caps): Promise<Res> {
  await requirePerm("production.work");
  await saveSettings({ caps: cleanCaps(c) });
  return done();
}
export async function saveReprint(p: { lead: string; months: string }): Promise<Res> {
  await requirePerm("production.quote");
  const [lead, months] = [qn(p.lead), qn(p.months)];
  if (!(lead >= 1 && lead <= 365) || !(months >= 1 && months <= 36)) return { ok: false, error: "ছাপার দিন ১ থেকে ৩৬৫, আর মাস ১ থেকে ৩৬-এর মধ্যে লিখুন" };
  await saveSettings({ lead: Math.round(lead), months: Math.round(months) });
  revalidatePath("/production/reprint");
  return done();
}

/* ───────── কাগজ ───────── */
export type ItemHit = { id: number; name: string; sku: string; unit: string; have: number };
export async function findPaperItems(q0: string): Promise<ItemHit[]> {
  await requirePerm("production.work");
  const q = String(q0 ?? "").trim().slice(0, 100);
  const like = `%${likeEscape(q)}%`;
  const r = await db.execute(sql`
    select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.sku, i.unit, coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id), 0)::float as have
    from items i left join item_categories c on c.id = i.category_id
    where i.active and not i.is_package and i.item_type = 'product'
      and ${q ? sql`(i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q})` : sql`(i.unit in ('ream', 'sheet') or concat_ws(' ', i.name, i.name_bn, c.name, c.name_bn) ~* '(কাগজ|পেপার|রিম|paper|ream)')`}
    order by (i.unit in ('ream', 'sheet')) desc, name limit 20`);
  return (r.rows as ItemHit[]).map((x) => ({ ...x, id: Number(x.id), have: Number(x.have) }));
}
/** দরের তালিকার কাগজ = স্টকের কোন আইটেম */
export async function linkPaper(rateId: number, itemId: number | null): Promise<Res> {
  await requirePerm("production.work");
  if (!(await pressReady())) return NO_SQL;
  const id = idOf(itemId);
  if (id) {
    const it = await db.execute(sql`select 1 from items where id = ${id} and active and item_type = 'product' and not is_package`);
    if (!it.rows.length) return { ok: false, error: "আইটেমটি পাওয়া যায়নি" };
  }
  await db.execute(sql`update production_rates set stock_item_id = ${id || null} where id = ${idOf(rateId)} and step = 'paper'`);
  return done();
}
/** কোটেশন ছাড়া অর্ডারে কোন কাগজ কত রিম লাগবে */
export async function setPapers(orderId: number, l: { lane: "inner" | "cover"; rid: number; reams: string }[]): Promise<Res> {
  await requirePerm("production.work");
  if (!(await pressReady())) return NO_SQL;
  const rates = ((await rateItems()) ?? []).filter((r) => r.step === "paper");
  const out: PaperUse[] = [];
  for (const x of (Array.isArray(l) ? l : []).slice(0, 4)) {
    const n = qn(x.reams), r = rates.find((y) => y.id === Number(x.rid));
    if (Number.isNaN(n)) return { ok: false, error: "কত রিম, সংখ্যায় লিখুন" };
    if (!n && !x.rid) continue;
    if (!r) return { ok: false, error: "তালিকা থেকে কাগজ বাছুন" };
    if (!n) return { ok: false, error: `${r.name}: কত রিম লাগবে, লিখুন` };
    out.push({ lane: x.lane === "cover" ? "cover" : "inner", rid: r.id, name: r.name, sheet: r.sheet, reams: n });
  }
  await db.execute(sql`update production_orders set papers = ${out.length ? JSON.stringify(out) : null}::jsonb where id = ${idOf(orderId)} and status = 'running'`);
  return done(orderId);
}
