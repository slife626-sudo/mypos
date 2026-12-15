"use server";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { itemCategories, itemExtraCategories, items } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { catSlug, loadCategoryTree, subtreeIds } from "@/lib/categories";
import { pgErrorKind } from "@/lib/crud";
import { asBatch } from "@/lib/doc-actions";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

/** নতুন / এডিট — ফর্ম থেকে JSON payload */
export async function saveCategory(id: number | null, _prev: State, fd: FormData): Promise<State> {
  await requirePerm(`item-categories.${id ? "edit" : "create"}`);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const nameBn = s(p.nameBn, 200);
  const name = s(p.name, 200) ?? nameBn;
  if (!name) return { error: "ক্যাটাগরির নাম লিখুন" };
  const parentId = Number(p.parentId) || null;
  if (id && parentId) {
    const { byId } = await loadCategoryTree();
    if (subtreeIds(byId, id).includes(parentId)) return { error: "নিজের ভেতরের (সাব) ক্যাটাগরিকে প্যারেন্ট বানানো যায় না" };
  }
  const slug = catSlug(String(p.slug ?? "")) || catSlug(name) || null;
  if (slug) {
    const dup = await db
      .select({ id: itemCategories.id })
      .from(itemCategories)
      .where(and(sql`lower(${itemCategories.slug}) = ${slug}`, id ? ne(itemCategories.id, id) : sql`true`))
      .limit(1);
    if (dup.length) return { error: `"${slug}" স্লাগটা অন্য ক্যাটাগরিতে আছে — একটু বদলে দিন` };
  }
  const img = s(p.img, 1000);
  const v = {
    name,
    nameBn,
    slug,
    code: slug ? slug.slice(0, 32) : null,
    parentId,
    imageUrl: img && /^https?:\/\//i.test(img) ? img : null,
    description: s(p.description, 5000),
    sortOrder: Math.max(0, Math.min(100000, Math.round(Number(p.sortOrder) || 0))),
    isFeatured: Boolean(p.featured),
    active: p.active !== false,
    showOnWeb: p.showOnWeb !== false,
    showInMenu: Boolean(p.showInMenu),
    seoTitle: s(p.seoTitle, 200),
    seoDescription: s(p.seoDescription, 500),
    updatedAt: new Date(),
  };
  let newId = id;
  try {
    if (id) await db.update(itemCategories).set(v).where(eq(itemCategories.id, id));
    else {
      // নতুনটা ভাই-বোনদের শেষে
      if (!p.sortOrder) {
        const r = await db.execute(sql`select coalesce(max(sort_order), 0) + 10 as n from item_categories where parent_id is not distinct from ${parentId}`);
        v.sortOrder = Number((r.rows[0] as { n: number }).n) || 10;
      }
      [{ id: newId }] = await db.insert(itemCategories).values(v).returning({ id: itemCategories.id });
    }
  } catch (e) {
    const k = pgErrorKind(e);
    if (k === "duplicate") return { error: "একই স্লাগের ক্যাটাগরি আগেই আছে" };
    if (String((e as Error)?.message ?? "").includes("cycle") || String((e as { cause?: Error })?.cause?.message ?? "").includes("cycle"))
      return { error: "নিজের ভেতরের (সাব) ক্যাটাগরিকে প্যারেন্ট বানানো যায় না" };
    return { error: "সেভ করা যায়নি" };
  }
  revalidatePath("/categories");
  revalidateTag("shop-catalog"); revalidateTag("shop-home");
  redirect(p.again ? `/categories/new?parent=${parentId ?? ""}&ok=added` : `/categories/${newId}?ok=saved`);
}

/** মোছা — সাব-ক্যাটাগরি বা বই থাকলে নয় */
export async function deleteCategory(id: number) {
  await requirePerm("item-categories.delete");
  const [kids, used] = await Promise.all([
    db.select({ id: itemCategories.id }).from(itemCategories).where(eq(itemCategories.parentId, id)).limit(1),
    db.execute(sql`select (exists (select 1 from items where category_id = ${id}) or exists (select 1 from item_extra_categories where category_id = ${id})) as u`),
  ]);
  if (kids.length) redirect(`/categories/${id}?err=hasChildren`);
  if ((used.rows[0] as { u: boolean }).u) redirect(`/categories/${id}?err=inUse`);
  try {
    await db.delete(itemCategories).where(eq(itemCategories.id, id));
  } catch {
    redirect(`/categories/${id}?err=inUse`);
  }
  revalidatePath("/categories");
  revalidateTag("shop-catalog"); revalidateTag("shop-home");
  redirect("/categories?ok=deleted");
}

/** মিলিয়ে দেওয়া: সব বই আর সাব-ক্যাটাগরি অন্যটায় যায়, এটা মুছে যায় */
export async function mergeCategory(id: number, fd: FormData) {
  await requirePerm("item-categories.delete"); // মেলালে এটা মুছে যায়
  const target = Number(fd.get("target")) || 0;
  if (!target || target === id) redirect(`/categories/${id}?err=mergeTarget`);
  const { byId } = await loadCategoryTree();
  if (!byId.has(target) || subtreeIds(byId, id).includes(target)) redirect(`/categories/${id}?err=mergeInside`);
  await db.batch([
    db.update(items).set({ categoryId: target }).where(eq(items.categoryId, id)),
    // অতিরিক্ত ক্যাটাগরি: আগে থেকে target থাকলে ডুপ্লিকেট বাদ
    db
      .delete(itemExtraCategories)
      .where(
        and(
          eq(itemExtraCategories.categoryId, id),
          sql`(${itemExtraCategories.itemId} in (select item_id from item_extra_categories where category_id = ${target})
               or ${itemExtraCategories.itemId} in (select id from items where category_id = ${target}))`,
        ),
      ),
    db.update(itemExtraCategories).set({ categoryId: target }).where(eq(itemExtraCategories.categoryId, id)),
    db.update(itemCategories).set({ parentId: target }).where(eq(itemCategories.parentId, id)),
    db.delete(itemCategories).where(eq(itemCategories.id, id)),
  ]);
  revalidatePath("/categories");
  revalidateTag("shop-catalog"); revalidateTag("shop-home");
  redirect(`/categories/${target}?ok=merged`);
}

/** ভাই-বোনদের মধ্যে উপরে/নিচে সরানো */
export async function moveCategory(id: number, dir: "up" | "down") {
  await requirePerm("item-categories.edit");
  const { byId } = await loadCategoryTree();
  const me = byId.get(id);
  if (!me) return;
  const sibs = me.parentId === null ? [...byId.values()].filter((c) => c.parentId === null).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id) : byId.get(me.parentId)!.childIds.map((k) => byId.get(k)!);
  const i = sibs.findIndex((c) => c.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  // ১০, ২০, ৩০… নতুন করে
  await db.batch(asBatch(sibs.map((c, k) => db.update(itemCategories).set({ sortOrder: (k + 1) * 10 }).where(eq(itemCategories.id, c.id)))));
  revalidatePath("/categories");
  revalidateTag("shop-catalog"); revalidateTag("shop-home");
}

/** সক্রিয় / নিষ্ক্রিয় এক ক্লিকে (সাব-ক্যাটাগরিগুলো সহ চাইলে) */
export async function toggleCategory(id: number, active: boolean, withChildren: boolean) {
  await requirePerm("item-categories.edit");
  let ids = [id];
  if (withChildren) {
    const { byId } = await loadCategoryTree();
    ids = subtreeIds(byId, id);
  }
  await db.update(itemCategories).set({ active, updatedAt: new Date() }).where(inArray(itemCategories.id, ids));
  revalidatePath("/categories");
  revalidateTag("shop-catalog"); revalidateTag("shop-home");
}
