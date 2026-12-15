"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { authors, itemCategories, items, publications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";

/** ইমপোর্টের এক সারি: পুরনো কোড, নাম, লেখক, প্রকাশনী, ক্যাটাগরি, দাম, ইকমার্স, কি-ওয়ার্ড */
export type ImportRow = { code: string; name: string; author: string; publisher: string; category: string; price: number; ecom: boolean; keywords: string };

export type ChunkResult = { ok: true; inserted: number; skipped: number; firstCode: string | null; lastCode: string | null; newAuthors: number; newPubs: number; newCats: number } | { ok: false; error: string };

const clean = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** নামের তালিকা থেকে id; না থাকলে নতুন তৈরি */
async function ensureNames(kind: "author" | "publication" | "category", names: string[]): Promise<{ map: Map<string, number>; created: number }> {
  const map = new Map<string, number>();
  const uniq = [...new Set(names.filter(Boolean))];
  if (!uniq.length) return { map, created: 0 };
  const table = sql.raw(kind === "author" ? "authors" : kind === "publication" ? "publications" : "item_categories");
  const list = sql.join(uniq.map((n) => sql`${n}`), sql`, `);
  const res = await db.execute(sql`select id, name, name_bn from ${table} where name in (${list}) or name_bn in (${list}) order by id`);
  for (const r of res.rows as { id: number; name: string; name_bn: string | null }[]) {
    if (!map.has(r.name)) map.set(r.name, Number(r.id));
    if (r.name_bn && !map.has(r.name_bn)) map.set(r.name_bn, Number(r.id));
  }
  const missing = uniq.filter((n) => !map.has(n));
  if (missing.length) {
    const rows =
      kind === "author"
        ? await db.insert(authors).values(missing.map((name) => ({ name }))).returning({ id: authors.id, name: authors.name })
        : kind === "publication"
          ? await db.insert(publications).values(missing.map((name) => ({ name }))).returning({ id: publications.id, name: publications.name })
          : await db.insert(itemCategories).values(missing.map((name) => ({ name }))).returning({ id: itemCategories.id, name: itemCategories.name });
    for (const r of rows) map.set(r.name, r.id);
  }
  return { map, created: missing.length };
}

/**
 * এক অংশ (সর্বোচ্চ ৫০০ সারি) ইমপোর্ট।
 * - নতুন আইটেম কোড: PREFIX + পরের নম্বর (যেমন MYB0002, MYB0003 …)
 * - পুরনো কোড legacy_code-এ থাকে; চাইলে বারকোড হিসেবেও (পুরনো স্টিকার স্ক্যান করা যাবে)
 * - আগে ইমপোর্ট হওয়া (একই পুরনো কোড + একই নাম) সারি বাদ — তাই আবার চালালেও ডুপ্লিকেট হয় না
 */
export async function importItemsChunk(input: { prefix: string; keepBarcode: boolean; rows: ImportRow[] }): Promise<ChunkResult> {
  await requirePerm("items.create");
  const prefix = clean(input.prefix, 10).replace(/[^A-Za-z0-9-]/g, "").toUpperCase();
  if (!prefix) return { ok: false, error: "কোডের প্রিফিক্স দিন (যেমন MYB)" };
  const raw = Array.isArray(input.rows) ? input.rows.slice(0, 500) : [];
  const rows = raw
    .map((r) => ({
      code: clean(r.code, 64),
      name: clean(r.name, 300),
      author: clean(r.author, 200),
      publisher: clean(r.publisher, 200),
      category: clean(r.category, 200),
      price: Math.max(0, Math.round((Number(r.price) || 0) * 100) / 100),
      ecom: !!r.ecom,
      keywords: String(r.keywords ?? "").trim().slice(0, 5000),
    }))
    .filter((r) => r.name);
  if (!rows.length) return { ok: true, inserted: 0, skipped: raw.length, firstCode: null, lastCode: null, newAuthors: 0, newPubs: 0, newCats: 0 };

  try {
    // আগে ইমপোর্ট হয়েছে কিনা
    const codes = [...new Set(rows.map((r) => r.code).filter(Boolean))];
    const names = [...new Set(rows.map((r) => r.name))];
    const exist = await db.execute(sql`
      select coalesce(legacy_code, '') as c, name from items
      where ${codes.length ? sql`legacy_code in (${sql.join(codes.map((c) => sql`${c}`), sql`, `)}) or` : sql``}
            (legacy_code is null and name in (${sql.join(names.map((n) => sql`${n}`), sql`, `)}) and sku like ${prefix + "%"})`);
    const seen = new Set((exist.rows as { c: string; name: string }[]).map((r) => `${r.c}\u0001${r.name}`));
    const fresh: typeof rows = [];
    for (const r of rows) {
      const k = `${r.code}\u0001${r.name}`;
      if (seen.has(k)) continue;
      seen.add(k);
      fresh.push(r);
    }
    const skipped = raw.length - fresh.length;
    if (!fresh.length) return { ok: true, inserted: 0, skipped, firstCode: null, lastCode: null, newAuthors: 0, newPubs: 0, newCats: 0 };

    const [a, p, c] = await Promise.all([
      ensureNames("author", fresh.map((r) => r.author)),
      ensureNames("publication", fresh.map((r) => r.publisher)),
      ensureNames("category", fresh.map((r) => r.category)),
    ]);

    // পরের কোড নম্বর — এই প্রিফিক্সের সব কোড দেখে (ছোট/বড় হাতের অক্ষর, ফাঁকা জায়গা নির্বিশেষে) যেটা খালি সেটা
    const taken = await db.execute(sql`
      select upper(trim(sku)) as s from items where upper(trim(sku)) like ${prefix + "%"}`);
    const used = new Set((taken.rows as { s: string }[]).map((r) => r.s));
    let n = 0n;
    for (const s of used) {
      const m = s.slice(prefix.length);
      if (/^[0-9]{1,15}$/.test(m)) {
        const v = BigInt(m);
        if (v > n) n = v;
      }
    }
    const code = () => {
      let c: string;
      do {
        n += 1n;
        c = prefix + n.toString().padStart(4, "0");
      } while (used.has(c));
      used.add(c);
      return c;
    };

    const values = fresh.map((r) => {
      const isService = /^others?$/i.test(r.code) || (!r.category && r.price === 0 && /খরচ|চার্জ/.test(r.name));
      return {
        sku: code(),
        legacyCode: r.code || null,
        barcode: input.keepBarcode && r.code && !/^others?$/i.test(r.code) ? r.code : null,
        name: r.name,
        authorId: r.author ? (a.map.get(r.author) ?? null) : null,
        publicationId: r.publisher ? (p.map.get(r.publisher) ?? null) : null,
        categoryId: r.category ? (c.map.get(r.category) ?? null) : null,
        salePrice: r.price.toFixed(2),
        isEcommerce: r.ecom,
        keywords: r.keywords || null,
        itemType: isService ? "service" : "product",
      };
    });
    // বড় অংশ ছোট ছোট করে লেখা (Neon HTTP অনুরোধ ছোট রাখতে)
    for (let i = 0; i < values.length; i += 100) {
      await db.insert(items).values(values.slice(i, i + 100));
    }
    revalidatePath("/items");
    return {
      ok: true,
      inserted: values.length,
      skipped,
      firstCode: values[0].sku,
      lastCode: values[values.length - 1].sku,
      newAuthors: a.created,
      newPubs: p.created,
      newCats: c.created,
    };
  } catch (e) {
    // drizzle "Failed query: …" দেয়; আসল কারণ থাকে cause-এ
    const ce = e instanceof Error && e.cause instanceof Error ? (e.cause as Error & { detail?: string }) : null;
    const cause = ce ? [ce.message, ce.detail].filter(Boolean).join(" — ") : "";
    const msg = cause || (e instanceof Error ? e.message : String(e));
    if (/legacy_code/.test(msg) && /does not exist/.test(msg)) return { ok: false, error: "আগে Neon SQL Editor-এ items-import.sql চালান — legacy_code কলাম এখনো তৈরি হয়নি" };
    if (/column .* does not exist/.test(msg)) return { ok: false, error: `ডাটাবেসে একটা কলাম নেই: ${msg} — আগের SQL ফাইলগুলো চালানো হয়েছে কিনা দেখুন` };
    return { ok: false, error: (cause ? msg : msg.replace(/^Failed query:[\s\S]*?params:.*$/m, "").trim() || msg).slice(0, 400) };
  }
}
