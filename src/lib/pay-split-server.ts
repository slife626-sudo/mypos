import { sql } from "drizzle-orm";
import { db } from "@/db";
import { moneyStr, parseMoney } from "./amount";
import { MAX_PARTS, type SplitPart } from "./pay-split";

let ready: boolean | null = null;
/** split-pay.sql চালানো হয়েছে কি না (একবার হ্যাঁ হলে মনে রাখে) */
export async function splitReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select count(*)::int as n from information_schema.columns where column_name = 'pay_split' and table_name in ('sales', 'purchases', 'vouchers')`);
  ready = Number((r.rows[0] as { n: number }).n) === 3;
  return ready;
}

export const SPLIT_MSG = {
  sql: { bn: "একাধিক মাধ্যমে টাকা নিতে আগে Neon-এ split-pay.sql চালাতে হবে", en: "Run split-pay.sql in Neon first" },
  bad: { bn: "মাধ্যমের ভাগে টাকার পরিমাণ সঠিক নয়", en: "Invalid amount in payment split" },
  method: { bn: "একটা মাধ্যম (নগদ/ব্যাংক খাত) আর সক্রিয় নেই, অন্যটা বাছুন", en: "A payment account is no longer active" },
  many: { bn: `একসাথে সর্বোচ্চ ${MAX_PARTS}টা মাধ্যম`, en: `At most ${MAX_PARTS} methods` },
};

/**
 * ফর্মের ভাগ যাচাই: মাধ্যম ঠিক কি না, টাকা ০-এর বেশি কি না; একই মাধ্যম দুবার থাকলে যোগ হয়।
 * দুটোর কম ভাগ থাকলে split = null, শুধু ওই মাধ্যমটা ফেরত দেয়।
 * cap দিলে (বিক্রয়ে মোটের বেশি দিলে ফেরত) বাড়তিটা নগদ থেকে, না থাকলে শেষ ভাগ থেকে কমে।
 */
export async function parseSplit(
  raw: unknown,
  check: (m: string) => Promise<string | null>,
  cap?: bigint,
  cashKey = "cash",
): Promise<{ error: keyof typeof SPLIT_MSG } | { parts: { m: string; p: bigint }[] } | null> {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  if (raw.length > MAX_PARTS) return { error: "many" };
  const got = new Map<string, bigint>();
  for (const x of raw as { m?: unknown; a?: unknown }[]) {
    const a = parseMoney(String(x?.a ?? "").trim() || "0");
    if (a === null || a < 0n) return { error: "bad" };
    if (a === 0n) continue;
    const m = await check(String(x?.m ?? ""));
    if (!m) return { error: "method" };
    got.set(m, (got.get(m) ?? 0n) + a);
  }
  let parts = [...got].map(([m, p]) => ({ m, p }));
  if (!parts.length) return { error: "bad" };
  if (cap !== undefined) {
    let over = parts.reduce((s, x) => s + x.p, 0n) - cap;
    const order = [...parts.filter((x) => x.m === cashKey), ...parts.filter((x) => x.m !== cashKey).reverse()];
    for (const x of order) {
      if (over <= 0n) break;
      const cut = x.p < over ? x.p : over;
      x.p -= cut;
      over -= cut;
    }
    parts = parts.filter((x) => x.p > 0n);
  }
  return { parts };
}

/** সবচেয়ে বড় ভাগ আগে; ডাটাবেসে লেখার JSON (একটা ভাগ হলে null) */
export function splitOut(parts: { m: string; p: bigint }[]): { main: string; total: bigint; json: string | null; list: SplitPart[] } {
  const s = [...parts].sort((a, b) => (b.p > a.p ? 1 : b.p < a.p ? -1 : 0));
  const list = s.map((x) => ({ m: x.m, a: moneyStr(x.p) }));
  return { main: s[0]?.m ?? "cash", total: s.reduce((a, x) => a + x.p, 0n), json: list.length >= 2 ? JSON.stringify(list) : null, list };
}

/** বিল/ভাউচার সেভের batch-এ যোগ করার লেখা (SQL না চালানো থাকলে কিছুই না, তখন ভাগও থাকে না) */
export async function splitOps(table: "sales" | "purchases" | "vouchers", id: number, json: string | null) {
  if (!(await splitReady())) return [];
  return [db.execute(sql`update ${sql.raw(table)} set pay_split = ${json}::jsonb where id = ${id}`)];
}

/** এডিট/দেখার পাতার জন্য ডাটাবেস থেকে ভাগ পড়া */
export async function loadSplit(table: "sales" | "purchases" | "vouchers", id: number): Promise<unknown> {
  if (!(await splitReady())) return null;
  const r = await db.execute(sql`select pay_split from ${sql.raw(table)} where id = ${id}`);
  return (r.rows[0] as { pay_split?: unknown } | undefined)?.pay_split ?? null;
}
