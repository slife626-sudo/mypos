import { sql } from "drizzle-orm";
import { db } from "@/db";
import { loadFieldConfigs } from "@/lib/category-fields";
import { publicJson, publicOptions } from "@/lib/public-api";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/**
 * ওয়েবসাইটের জন্য ক্যাটাগরি গাছ: GET /api/public/categories
 * ?menu=1 → শুধু মেনুতে রাখা; ?slug=islamic-books → একটা ক্যাটাগরি (পথ, সাব-ক্যাটাগরি, ফিল্টারযোগ্য ফিল্ড সহ)
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const slug = u.searchParams.get("slug")?.trim().toLowerCase() || null;
  const menuOnly = u.searchParams.get("menu") === "1";
  const [cfg, extra] = await Promise.all([
    loadFieldConfigs(),
    db.execute(sql`select id, description, show_on_web, show_in_menu, seo_title, seo_description from item_categories`),
  ]);
  const ex = new Map((extra.rows as { id: number; description: string | null; show_on_web: boolean; show_in_menu: boolean; seo_title: string | null; seo_description: string | null }[]).map((r) => [Number(r.id), r]));
  const { list, byId } = cfg.tree;
  // উপরের কোনো ধাপ লুকানো/নিষ্ক্রিয় হলে নিচেরগুলোও লুকানো
  const visible = new Set<number>();
  for (const c of list) {
    const e = ex.get(c.id);
    if (c.active && e?.show_on_web !== false && (c.parentId === null || visible.has(c.parentId))) visible.add(c.id);
  }
  const shape = (id: number) => {
    const c = byId.get(id)!;
    const e = ex.get(id);
    return {
      id: c.id,
      parentId: c.parentId,
      name: c.nameBn || c.name,
      nameEn: c.name,
      slug: c.slug,
      path: c.path,
      depth: c.depth,
      image: c.imageUrl,
      featured: c.featured,
      inMenu: Boolean(e?.show_in_menu),
      itemCount: c.total,
      children: c.childIds.filter((k) => visible.has(k)).map((k) => byId.get(k)!.slug ?? String(k)),
    };
  };
  if (slug) {
    const c = list.find((x) => x.slug?.toLowerCase() === slug && visible.has(x.id));
    if (!c) return publicJson({ error: "not found" }, 404);
    const e = ex.get(c.id);
    const crumbs = [];
    for (let p = c.parentId; p !== null; p = byId.get(p)?.parentId ?? null) crumbs.unshift({ name: byId.get(p)!.nameBn || byId.get(p)!.name, slug: byId.get(p)!.slug });
    const fc = cfg.byId.get(c.id);
    return publicJson({
      ...shape(c.id),
      description: e?.description ?? null,
      seoTitle: e?.seo_title || c.nameBn || c.name,
      seoDescription: e?.seo_description ?? null,
      breadcrumb: crumbs,
      subcategories: c.childIds.filter((k) => visible.has(k)).map(shape),
      filters: (fc?.fields ?? []).filter((f) => f.filterable && f.showOnWeb).map((f) => ({ key: f.key, label: f.labelBn, labelEn: f.labelEn, type: f.type, options: f.options, unit: f.unit })),
    });
  }
  const out = list.filter((c) => visible.has(c.id) && (!menuOnly || ex.get(c.id)?.show_in_menu)).map((c) => shape(c.id));
  return publicJson({ categories: out });
}
