"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { webSectionItems, webSections } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { catSlug } from "@/lib/categories";
import { asBatch } from "@/lib/doc-actions";
import { SECTION_LAYOUTS, SECTION_PLACEMENTS, SECTION_SORTS, SECTION_SOURCES, textToTrust } from "@/lib/web-sections-shared";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
const pick = <T extends { v: string }>(list: readonly T[], v: unknown, d: string) => (list.some((x) => x.v === v) ? String(v) : d);
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

export async function saveSection(id: number | null, _prev: State, fd: FormData): Promise<State> {
  await requirePerm(`item-categories.${id ? "edit" : "create"}`);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const titleBn = s(p.titleBn, 150);
  if (!titleBn) return { error: "সেকশনের শিরোনাম লিখুন" };
  const source = pick(SECTION_SOURCES, p.source, "category");
  const categoryId = Number(p.categoryId) || null;
  if (source === "category" && !categoryId) return { error: "কোন ক্যাটাগরির বই দেখাবে, বাছুন" };
  const campaignId = Number(p.campaignId) || null;
  if (source === "campaign" && !campaignId) return { error: "কোন ক্যাম্পেইনের বই দেখাবে, বাছুন (আগে ক্যাম্পেইন ট্যাবে বানিয়ে নিন)" };
  const slug = catSlug(String(p.slug || p.titleEn || "")) || `section-${Date.now().toString(36)}`;
  const dup = await db.execute(sql`select 1 from web_sections where slug = ${slug} ${id ? sql`and id <> ${id}` : sql``} limit 1`);
  if (dup.rows.length) return { error: `"${slug}" স্লাগটা অন্য সেকশনে আছে` };

  // হাতে বাছাই: আইটেম কোড / বারকোড, প্রতি লাইনে একটা (ক্রম অনুযায়ী)
  const codes = String(p.manualCodes ?? "")
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 200);
  let manual: number[] = [];
  if (source === "manual" && codes.length) {
    const r = await db.execute(sql`
      select distinct on (c.code) c.code, i.id from (values ${sql.join(codes.map((c) => sql`(${c}::text)`), sql`, `)}) as c(code)
      join items i on i.sku = c.code or i.barcode = c.code or i.legacy_code = c.code
         or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = c.code)`);
    const by = new Map((r.rows as { code: string; id: number }[]).map((x) => [x.code, Number(x.id)]));
    const miss = codes.filter((c) => !by.has(c));
    if (miss.length) return { error: `এই কোডগুলো পাওয়া যায়নি: ${miss.slice(0, 10).join(", ")}` };
    manual = [...new Set(codes.map((c) => by.get(c)!))];
  }
  const v = {
    titleBn,
    titleEn: s(p.titleEn, 150),
    slug,
    placement: pick(SECTION_PLACEMENTS, p.placement, "home"),
    source,
    categoryId: ["category", "catgrid", "catrank", "catbox"].includes(source) ? categoryId : null,
    includeSub: p.includeSub !== false,
    sortBy: pick(SECTION_SORTS, p.sortBy, "newest"),
    itemLimit: Math.max(1, Math.min(60, Math.round(Number(p.itemLimit) || 12))),
    settings:
      source === "trust"
        ? { items: textToTrust(String(p.trustText ?? "")) }
        : source === "catgrid"
          ? { children: Math.max(0, Math.min(12, Math.round(Number(p.gridChildren ?? 4)))) }
          : source === "campaign"
            ? { campaignId }
            : source === "catrank" || source === "catbox"
              ? { perCat: Math.max(2, Math.min(8, Math.round(Number(p.gridChildren ?? 4)) || 4)) }
              : null,
    layout: pick(SECTION_LAYOUTS, p.layout, "carousel"),
    inStockOnly: Boolean(p.inStockOnly),
    bannerUrl: s(p.bannerUrl, 1000),
    linkUrl: s(p.linkUrl, 500),
    startsOn: date(p.startsOn),
    endsOn: date(p.endsOn),
    active: p.active !== false,
    updatedAt: new Date(),
  };
  let sid = id;
  if (id) await db.update(webSections).set(v).where(eq(webSections.id, id));
  else {
    const r = await db.execute(sql`select coalesce(max(sort_order), 0) + 10 as n from web_sections`);
    [{ id: sid }] = await db
      .insert(webSections)
      .values({ ...v, sortOrder: Number((r.rows[0] as { n: number }).n) })
      .returning({ id: webSections.id });
  }
  if (source === "manual") {
    await db.batch(
      asBatch([
        db.delete(webSectionItems).where(eq(webSectionItems.sectionId, sid!)),
        ...manual.map((itemId, k) => db.insert(webSectionItems).values({ sectionId: sid!, itemId, sortOrder: (k + 1) * 10 })),
      ]),
    );
  }
  revalidatePath("/categories/sections");
  revalidateTag("shop-home");
  redirect(`/categories/sections?ok=saved`);
}

export async function deleteSection(id: number) {
  await requirePerm("item-categories.delete");
  await db.delete(webSections).where(eq(webSections.id, id));
  revalidatePath("/categories/sections");
  revalidateTag("shop-home");
  redirect("/categories/sections?ok=deleted");
}

export async function moveSection(id: number, dir: "up" | "down") {
  await requirePerm("item-categories.edit");
  const all = await db.select({ id: webSections.id, placement: webSections.placement }).from(webSections).orderBy(webSections.sortOrder, webSections.id);
  const me = all.find((x) => x.id === id);
  if (!me) return;
  const sibs = all.filter((x) => x.placement === me.placement);
  const i = sibs.findIndex((x) => x.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  await db.batch(asBatch(sibs.map((x, k) => db.update(webSections).set({ sortOrder: (k + 1) * 10 }).where(eq(webSections.id, x.id)))));
  revalidatePath("/categories/sections");
  revalidateTag("shop-home");
}

export async function toggleSection(id: number, active: boolean) {
  await requirePerm("item-categories.edit");
  await db.update(webSections).set({ active, updatedAt: new Date() }).where(eq(webSections.id, id));
  revalidatePath("/categories/sections");
  revalidateTag("shop-home");
}
