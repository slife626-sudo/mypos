import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { categoryFields } from "@/db/schema";
import { loadCategoryTree, type CatNode } from "./categories";

export * from "./category-fields-shared";
import { ALL_BUILTIN, FIELD_TYPES, type BuiltinKey, type CatFieldConfig, type FieldDef, type FieldType } from "./category-fields-shared";

export async function loadAllFields(): Promise<FieldDef[]> {
  const rows = await db.select().from(categoryFields).orderBy(asc(categoryFields.sortOrder), asc(categoryFields.id));
  return rows.map((r) => ({
    id: r.id,
    categoryId: r.categoryId,
    key: r.key,
    labelBn: r.labelBn,
    labelEn: r.labelEn,
    type: (FIELD_TYPES.some((t) => t.v === r.fieldType) ? r.fieldType : "text") as FieldType,
    options: (r.options ?? "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean),
    unit: r.unit,
    placeholder: r.placeholder,
    help: r.help,
    required: r.required,
    showOnWeb: r.showOnWeb,
    filterable: r.filterable,
    sortOrder: r.sortOrder,
    active: r.active,
  }));
}

export async function categoryFieldsOf(categoryId: number) {
  return (await loadAllFields()).filter((f) => f.categoryId === categoryId);
}

/**
 * প্রতিটা ক্যাটাগরির কার্যকর ফিল্ড-সেটআপ।
 * বিল্ট-ইন: নিজের সেট থাকলে সেটা, না হলে কাছের পূর্বপুরুষের; কোথাও না থাকলে সব (আগের মতো)।
 * বাড়তি ফিল্ড: মূল থেকে নিজের পর্যন্ত সবগুলো (একই key হলে নিচেরটা প্রাধান্য পায়)।
 */
export async function loadFieldConfigs(): Promise<{ byId: Map<number, CatFieldConfig>; tree: Awaited<ReturnType<typeof loadCategoryTree>> }> {
  const [tree, all, raw] = await Promise.all([loadCategoryTree(), loadAllFields(), loadBuiltinRaw()]);
  const own = new Map<number, FieldDef[]>();
  for (const f of all) if (f.active) (own.get(f.categoryId) ?? own.set(f.categoryId, []).get(f.categoryId)!).push(f);
  const byId = new Map<number, CatFieldConfig>();
  const chain = (c: CatNode) => {
    const out: CatNode[] = [];
    for (let x: CatNode | undefined = c; x; x = x.parentId !== null ? tree.byId.get(x.parentId) : undefined) out.unshift(x);
    return out;
  };
  for (const c of tree.list) {
    const ch = chain(c);
    let builtin: BuiltinKey[] = ALL_BUILTIN;
    let builtinFrom: string | null = null;
    for (const x of ch) {
      const b = raw.get(x.id);
      if (b) {
        builtin = b;
        builtinFrom = x.nameBn || x.name;
      }
    }
    const fields = new Map<string, FieldDef>();
    for (const x of ch) for (const f of own.get(x.id) ?? []) fields.set(f.key, { ...f, fromName: x.nameBn || x.name });
    byId.set(c.id, { builtin, builtinFrom, fields: [...fields.values()] });
  }
  return { byId, tree };
}

async function loadBuiltinRaw(): Promise<Map<number, BuiltinKey[]>> {
  const res = await db.execute(sql`select id, builtin_fields from item_categories where builtin_fields is not null`);
  const m = new Map<number, BuiltinKey[]>();
  for (const r of res.rows as { id: number; builtin_fields: unknown }[]) {
    const arr = Array.isArray(r.builtin_fields) ? (r.builtin_fields as string[]) : [];
    m.set(Number(r.id), arr.filter((k): k is BuiltinKey => (ALL_BUILTIN as string[]).includes(k)));
  }
  return m;
}

