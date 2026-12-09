"use server";

import { and, eq, notInArray, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { db } from "@/db";
import { categoryFields, itemCategories } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { ALL_BUILTIN, FIELD_TYPES, fieldKey } from "@/lib/category-fields";

type State = { error?: string; ok?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

/**
 * ক্যাটাগরির ফিল্ড-সেটআপ একসাথে সেভ:
 *  builtin: null = উপরের ক্যাটাগরি থেকে, নয়তো কোন বিল্ট-ইন ফিল্ড দেখাবে
 *  fields: এই ক্যাটাগরির নিজস্ব বাড়তি ফিল্ড (না থাকলে মুছে যায়)
 */
export async function saveCategoryFields(categoryId: number, _prev: State, fd: FormData): Promise<State> {
  await requirePerm("item-categories.edit");
  let p: { builtin: unknown; fields: unknown };
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const builtin = Array.isArray(p.builtin) ? [...new Set(p.builtin.map(String).filter((k) => (ALL_BUILTIN as string[]).includes(k)))] : null;
  const raw = Array.isArray(p.fields) ? (p.fields as Record<string, unknown>[]) : [];
  const seen = new Set<string>();
  const rows = [];
  for (const [i, f] of raw.slice(0, 60).entries()) {
    const labelBn = s(f.labelBn, 100);
    if (!labelBn) continue;
    const key = fieldKey(String(f.key || f.labelEn || "")) || `field_${i + 1}`;
    if (seen.has(key)) return { error: `"${key}" কী (key) দুবার আছে — প্রতিটা ফিল্ডের key আলাদা হতে হবে` };
    seen.add(key);
    const type = FIELD_TYPES.some((t) => t.v === f.type) ? String(f.type) : "text";
    const options = String(f.options ?? "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 100)
      .join("\n");
    if ((type === "select" || type === "multiselect") && !options) return { error: `"${labelBn}" — তালিকার পছন্দগুলো লিখুন (প্রতি লাইনে একটা)` };
    rows.push({
      categoryId,
      key,
      labelBn,
      labelEn: s(f.labelEn, 100),
      fieldType: type,
      options: options || null,
      unit: s(f.unit, 20),
      placeholder: s(f.placeholder, 150),
      help: s(f.help, 300),
      required: Boolean(f.required),
      showOnWeb: f.showOnWeb !== false,
      filterable: Boolean(f.filterable),
      sortOrder: (i + 1) * 10,
      active: f.active !== false,
      updatedAt: new Date(),
    });
  }
  const keys = rows.map((r) => r.key);
  await db.batch([
    db.update(itemCategories).set({ builtinFields: builtin, updatedAt: new Date() }).where(eq(itemCategories.id, categoryId)),
    keys.length
      ? db.delete(categoryFields).where(and(eq(categoryFields.categoryId, categoryId), notInArray(categoryFields.key, keys)))
      : db.delete(categoryFields).where(eq(categoryFields.categoryId, categoryId)),
    ...rows.map((r) =>
      db
        .insert(categoryFields)
        .values(r)
        .onConflictDoUpdate({
          target: [categoryFields.categoryId, categoryFields.key],
          set: {
            labelBn: r.labelBn,
            labelEn: r.labelEn,
            fieldType: r.fieldType,
            options: r.options,
            unit: r.unit,
            placeholder: r.placeholder,
            help: r.help,
            required: r.required,
            showOnWeb: r.showOnWeb,
            filterable: r.filterable,
            sortOrder: r.sortOrder,
            active: r.active,
            updatedAt: sql`now()`,
          },
        }),
    ),
  ]);
  revalidatePath(`/categories/${categoryId}`);
  revalidatePath("/categories/fields");
  revalidateTag("shop-catalog");
  return { ok: "ফিল্ড সেটআপ সেভ হয়েছে" };
}
