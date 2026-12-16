import { sql } from "drizzle-orm";
import { db } from "@/db";
import { RATE_STEPS, type QBasis, type QPlace, type QRate, type QStep } from "./quote-calc";

const s = (v: unknown) => (Number(v) ? String(Number(v)) : "");

/** দরের আইটেমগুলো। sql/production-4.sql চালানো না থাকলে null (বাকি সব আগের মতোই চলে) */
export async function rateItems(): Promise<QRate[] | null> {
  const t = await db.execute(sql`select to_regclass('production_rates') is not null as ok`);
  if (!(t.rows[0] as { ok: boolean }).ok) return null;
  const r = await db.execute(sql`select id, name, step, place, basis, rate, per, waste from production_rates order by id`);
  const list = (r.rows as Record<string, unknown>[]).map((x) => ({
    id: Number(x.id), name: String(x.name), step: x.step as QStep, place: x.place as QPlace, basis: x.basis as QBasis, rate: s(x.rate), per: s(x.per), waste: s(x.waste),
  }));
  // ৭০ গ্রাম আগে, ১০০ গ্রাম পরে: বাংলা সংখ্যার মান ধরে সাজানো
  const n = new Intl.Collator("bn", { numeric: true });
  const en = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 2534));
  const at = (s: QStep) => RATE_STEPS.findIndex((x) => x.step === s);
  return list.sort((a, b) => at(a.step) - at(b.step) || n.compare(en(a.name), en(b.name)));
}
