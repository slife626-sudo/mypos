"use server";

import { driveFileId, youtubeId } from "@/lib/look-inside";
import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import type { BatchItem } from "drizzle-orm/batch";
import type { PgTableWithColumns } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  authors,
  companies,
  itemCategories,
  itemCompanies,
  itemExtraCategories,
  itemPeople,
  itemReorderLevels,
  items,
  itemTags,
  itemVariants,
  packageComponents,
  publications,
  warehouses,
  stockMovements,
} from "@/db/schema";
import { requirePerm, requireUser } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { cleanAttributes, loadFieldConfigs } from "@/lib/category-fields";
import { moneyStr, parseMoney } from "@/lib/amount";
import { asBatch } from "@/lib/doc-actions";
import { isDate, nextIds } from "@/lib/docs";
import { TIER_KEYS } from "@/lib/tiers";
import { nextItemCode } from "@/lib/item-code";
import { BINDINGS, COUNTRIES, LANGUAGES, STATUSES, UNITS, type ItemFormData, type SaveResult } from "./types";

const str = (v: unknown, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
};
const intOrNull = (v: unknown, min: number, max: number) => {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined; // undefined = ভুল
};
const url = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^https:\/\/[^\s"'<>]+$/.test(s) ? s.slice(0, 1000) : null;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(String(v) as T) ? (String(v) as T) : null);

function cleanTiers(t: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const src = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
  for (const k of TIER_KEYS) {
    const n = Number(src[k]);
    out[k] = Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 10000) / 10000)) : 0;
  }
  return out;
}

/** ডেসক্রিপশনের HTML থেকে স্ক্রিপ্ট/ইভেন্ট হ্যান্ডলার বাদ দেওয়া (মৌলিক সুরক্ষা) */
function cleanHtml(h: unknown): string | null {
  let s = String(h ?? "");
  s = s
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*\/?>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["']?)\s*(javascript|vbscript|data):[^"'>\s]*\2/gi, '$1="#"');
  const text = s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return text || /<img/i.test(s) ? s : null;
}

/** নাম দিয়ে খুঁজে আইডি; না থাকলে নতুন তৈরি */
async function findOrCreate(kind: "author" | "publication" | "category", name: string | null): Promise<number | null> {
  if (!name) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = (kind === "author" ? authors : kind === "publication" ? publications : itemCategories) as PgTableWithColumns<any>;
  const [hit] = await db
    .select({ id: t.id })
    .from(t)
    .where(sql`lower(trim(${t.name})) = lower(${name})`)
    .limit(1);
  if (hit) return Number(hit.id);
  const [row] = await db.insert(t).values({ name }).returning({ id: t.id });
  return Number(row.id);
}

/** ক্যাটাগরি খোঁজা: পূর্ণ পথ ("বই › ইসলামী বই") → বাংলা নাম → ইংরেজি নাম; না পেলে নতুন (শেষ অংশটা নাম, আগের অংশ প্যারেন্ট হলে তার ভেতরে) */
async function findCategory(tree: Awaited<ReturnType<typeof loadCategoryTree>>, text: string | null): Promise<number | null> {
  if (!text) return null;
  const k = (x: string | null | undefined) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const t = k(text);
  const all = tree.list;
  const hit = all.find((c) => k(c.path) === t) ?? all.find((c) => k(c.nameBn) === t) ?? all.find((c) => k(c.name) === t);
  if (hit) return hit.id;
  const parts = text.split("›").map((x) => x.trim()).filter(Boolean);
  const leaf = parts.pop() ?? text.trim();
  const parentPath = k(parts.join(" › "));
  const parent = parentPath ? all.find((c) => k(c.path) === parentPath) : undefined;
  const [row] = await db.insert(itemCategories).values({ name: leaf.slice(0, 200), nameBn: leaf.slice(0, 200), parentId: parent?.id ?? null }).returning({ id: itemCategories.id });
  return Number(row.id);
}

export async function saveItem(_prev: SaveResult, fd: FormData): Promise<SaveResult> {
  await requireUser();

  let p: ItemFormData;
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: "ফর্ম পড়া যায়নি — পেইজ রিফ্রেশ করে আবার চেষ্টা করুন" };
  }
  const id = Number.isInteger(p.id) && (p.id as number) > 0 ? (p.id as number) : null;
  // নতুন আইটেম = "নতুন যোগ", পুরনোটা বদলানো = "এডিট" — দুটো আলাদা পারমিশন
  await requirePerm(id ? "items.edit" : "items.create");

  /* ───── যাচাই ───── */
  const name = str(p.name, 300);
  // নতুন আইটেমের কোড সার্ভারে অটোমেটিক তৈরি হয়; পুরনো আইটেমের কোড এডিট করা যায়
  let sku = id ? str(p.sku, 64) : await nextItemCode();
  if (!name) return { error: "Item name দিন" };
  const driveRaw = String(p.sampleDriveUrl ?? "").trim();
  const videoRaw = String(p.videoUrl ?? "").trim();
  if (videoRaw && !youtubeId(videoRaw)) return { error: "ভিডিও: YouTube-এর ভিডিও লিংক দিন — যেমন https://youtu.be/… বা https://www.youtube.com/watch?v=…" };
  const gallery = (Array.isArray(p.gallery) ? p.gallery : []).map((x) => url(x)).filter((x): x is string => Boolean(x)).slice(0, 5);
  if (driveRaw && !driveFileId(driveRaw)) return { error: "Look inside: Google Drive-এর একটা PDF ফাইলের লিংক দিন (ফোল্ডারের লিংক নয়) — যেমন https://drive.google.com/file/d/…/view" };
  if (!sku) return { error: "Item code দিন" };
  const salePrice = parseMoney(p.salePrice || "0");
  if (salePrice === null || salePrice < 0n) return { error: "Sale price সঠিক নয়" };
  if (String(p.description ?? "").length > 500_000) return { error: "Description অনেক বড় — ভেতরে বড় ছবি থাকলে সরিয়ে দিন" };
  const pageCount = intOrNull(p.pageCount, 1, 100000);
  const pubYear = intOrNull(p.pubYear, 1900, 2100);
  const weightGm = intOrNull(p.weightGm, 0, 10_000_000);
  if (pageCount === undefined) return { error: "Page Number শুধু সংখ্যা হবে" };
  if (pubYear === undefined) return { error: "year ১৯০০–২১০০ এর মধ্যে দিন" };
  if (weightGm === undefined) return { error: "Weight শুধু সংখ্যা হবে" };
  const reorderDefault = intOrNull(p.reorderDefault || "0", 0, 1_000_000);
  if (reorderDefault == null) return { error: "Reorder level সঠিক নয়" };
  const pinUntil = p.pinNew && isDate(p.pinUntil) ? p.pinUntil : null;
  const ebook = oneOf(p.ebook, ["YES", "NO"] as const);

  // ভেরিয়েন্ট / বারকোড
  const seen = new Set<string>();
  const variants: { barcode: string; description: string | null; price: string; tiers: Record<string, number>; launchDate: string | null; status: string }[] = [];
  for (const v of Array.isArray(p.variants) ? p.variants.slice(0, 200) : []) {
    const barcode = str(v.barcode, 64);
    if (!barcode) return { error: "প্রতিটা ভেরিয়েন্টে বারকোড দিন" };
    if (seen.has(barcode)) return { error: `বারকোড ${barcode} দুবার দেওয়া হয়েছে` };
    seen.add(barcode);
    const price = parseMoney(v.price);
    if (price === null || price < 0n) return { error: `বারকোড ${barcode}: দাম সঠিক নয়` };
    variants.push({
      barcode,
      description: str(v.description, 200),
      price: moneyStr(price),
      tiers: cleanTiers(v.tiers),
      launchDate: isDate(v.launchDate) ? v.launchDate : null,
      status: oneOf(v.status, STATUSES) ?? "LIVE",
    });
  }
  const primaryBarcode = (variants.find((v) => v.status === "LIVE") ?? variants[0])?.barcode ?? null;

  // প্যাকেজের উপাদান
  const pkg = new Map<number, number>();
  if (p.isPackage) {
    for (const l of Array.isArray(p.packageItems) ? p.packageItems.slice(0, 300) : []) {
      const cid = Number(l.id);
      const q = Math.floor(Number(l.qty));
      if (!Number.isInteger(cid) || cid <= 0 || cid === id || !(q >= 1)) continue;
      pkg.set(cid, (pkg.get(cid) ?? 0) + q);
    }
  }

  /* ───── নাম → আইডি (লেখক, প্রকাশনী, ক্যাটাগরি) ───── */
  const cfgAll = await loadFieldConfigs();
  const catTree = cfgAll.tree;
  const [categoryId, authorId, translatorId, editorId, publicationId] = await Promise.all([
    findCategory(catTree, str(p.mainCategory, 400)),
    findOrCreate("author", str(p.author, 200)),
    findOrCreate("author", str(p.translator, 200)),
    findOrCreate("author", str(p.editor, 200)),
    findOrCreate("publication", str(p.publisher, 200)),
  ]);
  // বাকি লেখক/অনুবাদক/সম্পাদক/প্রকাশনী — নাম থেকে আইডি (না থাকলে নতুন), প্রথমজনের সাথে মিললে বাদ
  const moreList = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 200)).filter(Boolean) as string[])].slice(0, 8);
  const roleIds = async (names: string[], kind: "author" | "publication", first: number | null) =>
    [...new Set((await Promise.all(names.map((n) => findOrCreate(kind, n)))).filter((x): x is number => !!x && x !== first))];
  const [moreA, moreT, moreE, moreP] = await Promise.all([
    roleIds(moreList(p.moreAuthors), "author", authorId),
    roleIds(moreList(p.moreTranslators), "author", translatorId),
    roleIds(moreList(p.moreEditors), "author", editorId),
    roleIds(moreList(p.morePublishers), "publication", publicationId),
  ]);
  const peopleRows = (
    [
      ["author", moreA],
      ["translator", moreT],
      ["editor", moreE],
      ["publisher", moreP],
    ] as const
  ).flatMap(([role, ids]) => ids.map((personId, k) => ({ role, personId, sortOrder: (k + 1) * 10 })));
  const extraNames = [...new Set((Array.isArray(p.extraCategories) ? p.extraCategories : []).map((c) => str(c, 400)).filter(Boolean) as string[])].slice(0, 30);
  const extraIds = [...new Set((await Promise.all(extraNames.map((n) => findCategory(catTree, n)))).filter((x): x is number => !!x && x !== categoryId))];
  const tags = [...new Set((Array.isArray(p.tags) ? p.tags : []).map((t) => str(t, 150)).filter(Boolean) as string[])].slice(0, 60);

  // বিদ্যমান কোম্পানি/ওয়্যারহাউস/উপাদান আইটেম
  const wantCos = (Array.isArray(p.companyIds) ? p.companyIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const [cos, whs, comps] = await Promise.all([
    wantCos.length ? db.select({ id: companies.id }).from(companies).where(inArray(companies.id, wantCos)) : [],
    db.select({ id: warehouses.id }).from(warehouses),
    pkg.size ? db.select({ id: items.id }).from(items).where(inArray(items.id, [...pkg.keys()])) : [],
  ]);
  const validComp = new Set(comps.map((c) => c.id));
  const reorderRows: { warehouseId: number; level: number }[] = [];
  for (const w of whs) {
    const raw = (p.reorderWh ?? {})[String(w.id)];
    const lv = intOrNull(raw, 0, 1_000_000);
    if (lv === undefined) return { error: "ওয়্যারহাউসের Reorder level সঠিক নয়" };
    if (lv !== null) reorderRows.push({ warehouseId: w.id, level: lv });
  }

  // ক্যাটাগরির বাড়তি ফিল্ড (সাইজ, রং …) — সংজ্ঞায়িত ঘরগুলো যাচাই; অন্য ক্যাটাগরির পুরনো মান মুছে যায় না
  const catFields = categoryId ? (cfgAll.byId.get(categoryId)?.fields ?? []) : [];
  const attr = cleanAttributes(p.attributes, catFields);
  if (attr.missing.length) return { error: `এই ঘরগুলো পূরণ করুন: ${attr.missing.join(", ")}` };
  let attributes: Record<string, unknown> = attr.values;
  if (id) {
    const [cur] = await db.select({ a: items.attributes }).from(items).where(eq(items.id, id));
    const old = (cur?.a ?? {}) as Record<string, unknown>;
    const defined = new Set(catFields.map((f) => f.key));
    attributes = { ...Object.fromEntries(Object.entries(old).filter(([k]) => !defined.has(k))), ...attr.values };
  }

  // আগের পিন সময় রাখা
  let pinnedAt: Date | null = null;
  if (p.pinNew) {
    if (id) {
      const [cur] = await db.select({ pinnedAt: items.pinnedAt }).from(items).where(eq(items.id, id));
      pinnedAt = cur?.pinnedAt ?? new Date();
    } else pinnedAt = new Date();
  }

  const values = {
    name,
    sku,
    barcode: primaryBarcode,
    categoryId,
    authorId,
    translatorId,
    editorId,
    publicationId,
    itemType: p.itemType === "service" ? "service" : "product",
    unit: oneOf(p.unit, UNITS) ?? "pcs",
    salePrice: moneyStr(salePrice),
    priceTiers: cleanTiers(p.tiers),
    language: oneOf(p.language, LANGUAGES),
    binding: oneOf(p.binding, BINDINGS),
    country: oneOf(p.country, COUNTRIES),
    pageCount,
    pubYear,
    weightGm,
    description: cleanHtml(p.description),
    samplePdfUrl: url(p.samplePdfUrl),
    sampleDriveUrl: driveRaw ? driveRaw.slice(0, 1000) : null,
    gallery,
    videoUrl: videoRaw ? videoRaw.slice(0, 300) : null,
    ebook,
    freeEbook: ebook === "YES" ? oneOf(p.freeEbook, ["YES", "NO"] as const) : null,
    ebookFormat: ebook === "YES" ? oneOf(p.ebookFormat, ["PDF", "EPUB"] as const) : null,
    ebookUrl: ebook === "YES" ? url(p.ebookUrl) : null,
    imageUrl: url(p.imageUrl),
    isEcommerce: Boolean(p.isEcommerce),
    pinNew: Boolean(p.pinNew),
    pinnedAt,
    pinUntil,
    isFeatured: Boolean(p.isFeatured),
    isBestseller: Boolean(p.isBestseller),
    isPackage: Boolean(p.isPackage),
    attributes,
    reorderLevel: reorderDefault,
    updatedAt: new Date(),
  };

  /* ───── লেখা (একটা ট্রানজেকশনে) ───── */
  const itemId = id ?? (await nextIds("items"))[0];
  const makeOps = (): BatchItem<"pg">[] => {
    const ops: BatchItem<"pg">[] = [
      id ? db.update(items).set(values).where(eq(items.id, id)) : db.insert(items).values({ id: itemId, ...values }),
      db.delete(itemExtraCategories).where(eq(itemExtraCategories.itemId, itemId)),
      db.delete(itemPeople).where(eq(itemPeople.itemId, itemId)),
      db.delete(itemTags).where(eq(itemTags.itemId, itemId)),
      db.delete(itemCompanies).where(eq(itemCompanies.itemId, itemId)),
      db.delete(itemReorderLevels).where(eq(itemReorderLevels.itemId, itemId)),
      db.delete(itemVariants).where(eq(itemVariants.itemId, itemId)),
      db.delete(packageComponents).where(eq(packageComponents.packageId, itemId)),
    ];
    if (extraIds.length) ops.push(db.insert(itemExtraCategories).values(extraIds.map((categoryId) => ({ itemId, categoryId }))));
    if (peopleRows.length) ops.push(db.insert(itemPeople).values(peopleRows.map((r) => ({ itemId, ...r }))));
    if (tags.length) ops.push(db.insert(itemTags).values(tags.map((tag) => ({ itemId, tag }))));
    if (cos.length) ops.push(db.insert(itemCompanies).values(cos.map((c) => ({ itemId, companyId: c.id }))));
    if (reorderRows.length) ops.push(db.insert(itemReorderLevels).values(reorderRows.map((r) => ({ itemId, ...r }))));
    if (variants.length) ops.push(db.insert(itemVariants).values(variants.map((v) => ({ itemId, ...v }))));
    // বারকোড বদলালে/মুছলে তার স্টক যেন হারিয়ে না যায়: যে বারকোড আর নেই তার মুভমেন্ট মূল বারকোডে
    if (id) {
      const keep = variants.map((v) => v.barcode);
      ops.push(
        db
          .update(stockMovements)
          .set({ barcode: primaryBarcode })
          .where(
            and(
              eq(stockMovements.itemId, itemId),
              keep.length ? or(isNull(stockMovements.barcode), notInArray(stockMovements.barcode, keep)) : isNotNull(stockMovements.barcode),
            ),
          ),
      );
    }
    const pkgRows = [...pkg.entries()].filter(([cid]) => validComp.has(cid));
    if (pkgRows.length) {
      ops.push(db.insert(packageComponents).values(pkgRows.map(([componentId, q]) => ({ packageId: itemId, componentId, qty: `${q}.000` }))));
    }

    return ops;
  };

  // একই সময়ে দুজন নতুন আইটেম সেভ করলে কোড মিলে যেতে পারে — তখন পরের কোড নিয়ে আবার চেষ্টা
  for (let attempt = 0; ; attempt++) {
    try {
      await db.batch(asBatch(makeOps()));
      break;
    } catch (e) {
      const err = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
      const code = err.code ?? err.cause?.code;
      const constraint = err.constraint ?? err.cause?.constraint ?? "";
      if (code === "23505") {
        if (constraint.includes("barcode")) return { error: "এই বারকোডগুলোর কোনোটি অন্য আইটেমে আগে থেকেই আছে" };
        if (!id && attempt < 4) {
          sku = await nextItemCode();
          values.sku = sku;
          continue;
        }
        return { error: `Item code "${sku}" আগে থেকেই আছে` };
      }
      throw e;
    }
  }

  revalidatePath("/items");
  // ওয়েবসাইট সাথে সাথে নতুন তথ্য দেখাবে (হোমের সারি, ক্যাটাগরি — নইলে ৫ মিনিট পুরনো থাকত)
  revalidateTag("shop-home");
  revalidateTag("shop-catalog");
  revalidatePath(`/shop/product/${itemId}`);
  return { ok: true, id: itemId, sku, created: !id };
}

/** আইটেম মুছে ফেলা — লেনদেন থাকলে মুছে না ফেলে বন্ধ (Closed) করা হয় */
export async function deleteItem(id: number): Promise<{ deleted: boolean; archived: boolean }> {
  await requirePerm("items.delete");
  try {
    await db.delete(items).where(eq(items.id, id));
    revalidatePath("/items");
    return { deleted: true, archived: false };
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    if ((err.code ?? err.cause?.code) !== "23503") throw e;
    await db.update(items).set({ active: false, isEcommerce: false, updatedAt: new Date() }).where(eq(items.id, id));
    revalidatePath("/items");
    return { deleted: false, archived: true };
  }
}
