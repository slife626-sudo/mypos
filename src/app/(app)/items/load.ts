import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  authors,
  companies,
  itemCategories,
  itemCompanies,
  itemExtraCategories,
  itemReorderLevels,
  items,
  itemTags,
  itemVariants,
  packageComponents,
  publications,
  warehouses,
} from "@/db/schema";
import { defaultTiers } from "@/lib/tiers";
import { loadCategoryTree } from "@/lib/categories";
import { ALL_BUILTIN, loadFieldConfigs } from "@/lib/category-fields";
import type { ItemFormData, ItemFormOptions, VariantData } from "./types";

export async function loadOptions(): Promise<ItemFormOptions> {
  const [cfg, pers, pubs, cos, whs] = await Promise.all([
    loadFieldConfigs(),
    db.select({ name: authors.name }).from(authors).orderBy(asc(authors.name)),
    db.select({ name: publications.name }).from(publications).orderBy(asc(publications.name)),
    db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)),
    db.select({ id: warehouses.id, name: warehouses.name }).from(warehouses).where(eq(warehouses.active, true)).orderBy(asc(warehouses.name)),
  ]);
  return {
    // ক্যাটাগরি পূর্ণ পথে ("বই › ইসলামী বই › কুরআন") — একই নামের দুটো আলাদা বোঝা যায়
    categories: cfg.tree.list.filter((c) => c.active).map((c) => c.path),
    persons: pers.map((p) => p.name),
    publishers: pubs.map((p) => p.name),
    companies: cos,
    warehouses: whs,
    // ক্যাটাগরি অনুযায়ী ফর্মের ঘর (শুধু যেখানে বই-ফিল্ড সব নয় বা বাড়তি ফিল্ড আছে — বাকিগুলো সব দেখায়)
    catConfigs: Object.fromEntries(
      cfg.tree.list
        .map((c) => [c.path, cfg.byId.get(c.id)] as const)
        .filter(([, x]) => x && (x.fields.length || x.builtin.length !== ALL_BUILTIN.length))
        .map(([p, x]) => [p, { builtin: x!.builtin, fields: x!.fields }]),
    ),
  };
}

export function emptyItem(): ItemFormData {
  return {
    id: null,
    name: "",
    sku: "",
    mainCategory: "বই",
    itemType: "product",
    unit: "pcs",
    salePrice: "",
    tiers: defaultTiers(),
    extraCategories: [],
    tags: [],
    author: "",
    publisher: "",
    translator: "",
    editor: "",
    moreAuthors: [],
    moreTranslators: [],
    moreEditors: [],
    morePublishers: [],
    language: "",
    binding: "",
    pageCount: "",
    country: "",
    pubYear: "",
    weightGm: "",
    samplePdfUrl: null,
    sampleDriveUrl: "",
    gallery: [],
    videoUrl: "",
    description: "",
    ebook: "",
    freeEbook: "",
    ebookFormat: "",
    ebookUrl: null,
    imageUrl: null,
    isEcommerce: false,
    pinNew: false,
    pinUntil: "",
    isFeatured: false,
    isBestseller: false,
    isPackage: false,
    packageItems: [],
    companyIds: [],
    reorderDefault: "0",
    reorderWh: {},
    variants: [],
    attributes: {},
  };
}

const nameOf = async (id: number | null) => {
  if (!id) return "";
  const [r] = await db.select({ name: authors.name }).from(authors).where(eq(authors.id, id));
  return r?.name ?? "";
};

/** item_people থেকে বাকি নামগুলো (টেবিল না থাকলে খালি) */
async function morePeople(id: number) {
  const out = { author: [] as string[], translator: [] as string[], editor: [] as string[], publisher: [] as string[] };
  try {
    const r = await db.execute(sql`select ip.role, case when ip.role = 'publisher' then p.name else a.name end as name
      from item_people ip left join authors a on a.id = ip.person_id and ip.role <> 'publisher' left join publications p on p.id = ip.person_id and ip.role = 'publisher'
      where ip.item_id = ${id} order by ip.role, ip.sort_order`);
    for (const x of r.rows as { role: keyof typeof out; name: string | null }[]) if (x.name && out[x.role]) out[x.role].push(x.name);
  } catch {
    /* sql/item-people.sql চালানো হয়নি */
  }
  return out;
}

export async function loadItem(id: number): Promise<ItemFormData | null> {
  const [it] = await db.select().from(items).where(eq(items.id, id));
  if (!it) return null;

  const [more, tree, pub, author, translator, editor, extra, tags, cos, reorder, vars, pkg] = await Promise.all([
    morePeople(id),
    loadCategoryTree(),
    it.publicationId ? db.select({ name: publications.name }).from(publications).where(eq(publications.id, it.publicationId)) : [],
    nameOf(it.authorId),
    nameOf(it.translatorId),
    nameOf(it.editorId),
    db
      .select({ id: itemCategories.id, name: itemCategories.name })
      .from(itemExtraCategories)
      .innerJoin(itemCategories, eq(itemCategories.id, itemExtraCategories.categoryId))
      .where(eq(itemExtraCategories.itemId, id)),
    db.select({ tag: itemTags.tag }).from(itemTags).where(eq(itemTags.itemId, id)),
    db.select({ id: itemCompanies.companyId }).from(itemCompanies).where(eq(itemCompanies.itemId, id)),
    db.select().from(itemReorderLevels).where(eq(itemReorderLevels.itemId, id)),
    db.select().from(itemVariants).where(eq(itemVariants.itemId, id)).orderBy(asc(itemVariants.id)),
    db.execute(sql`
      select c.id, c.sku, c.name, coalesce(p.name, '') as publisher, c.sale_price::float as price, pc.qty::float as qty
      from package_components pc join items c on c.id = pc.component_id
      left join publications p on p.id = c.publication_id
      where pc.package_id = ${id} order by c.name`),
  ]);

  const n = (v: number | null) => (v == null ? "" : String(v));
  return {
    id,
    name: it.name,
    sku: it.sku,
    mainCategory: it.categoryId ? (tree.byId.get(it.categoryId)?.path ?? "") : "",
    itemType: it.itemType === "service" ? "service" : "product",
    unit: it.unit,
    salePrice: String(Number(it.salePrice)),
    tiers: { ...defaultTiers(), ...(it.priceTiers ?? {}) },
    extraCategories: extra.map((e) => tree.byId.get(Number(e.id))?.path ?? e.name),
    tags: tags.map((t) => t.tag),
    author,
    publisher: pub[0]?.name ?? "",
    translator,
    editor,
    moreAuthors: more.author,
    moreTranslators: more.translator,
    moreEditors: more.editor,
    morePublishers: more.publisher,
    language: it.language ?? "",
    binding: it.binding ?? "",
    pageCount: n(it.pageCount),
    country: it.country ?? "",
    pubYear: n(it.pubYear),
    weightGm: n(it.weightGm),
    samplePdfUrl: it.samplePdfUrl,
    sampleDriveUrl: it.sampleDriveUrl ?? "",
    gallery: Array.isArray(it.gallery) ? it.gallery : [],
    videoUrl: it.videoUrl ?? "",
    description: it.description ?? "",
    ebook: it.ebook ?? "",
    freeEbook: it.freeEbook ?? "",
    ebookFormat: it.ebookFormat ?? "",
    ebookUrl: it.ebookUrl,
    imageUrl: it.imageUrl,
    isEcommerce: it.isEcommerce,
    pinNew: it.pinNew,
    pinUntil: it.pinUntil ?? "",
    isFeatured: it.isFeatured,
    isBestseller: it.isBestseller,
    isPackage: it.isPackage,
    packageItems: (pkg.rows as { id: number; sku: string; name: string; publisher: string; price: number; qty: number }[]).map((r) => ({
      ...r,
      price: Number(r.price),
      qty: Number(r.qty),
    })),
    companyIds: cos.map((c) => c.id),
    reorderDefault: String(it.reorderLevel),
    reorderWh: Object.fromEntries(reorder.map((r) => [String(r.warehouseId), String(r.level)])),
    variants: vars.map(
      (v): VariantData => ({
        barcode: v.barcode,
        description: v.description ?? "",
        price: Number(v.price),
        tiers: v.tiers ?? {},
        launchDate: v.launchDate ?? "",
        status: (["LIVE", "PRE-ORDER", "UPCOMING", "STOCK-OUT", "CLOSED"].includes(v.status) ? v.status : "LIVE") as VariantData["status"],
      }),
    ),
    attributes: (it.attributes ?? {}) as Record<string, unknown>,
  };
}

