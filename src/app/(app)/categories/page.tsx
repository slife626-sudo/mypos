import Link from "next/link";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { getT } from "@/lib/i18n";
import { CatTabs } from "./CatTabs";
import { CategoryTree, type TreeRow } from "./CategoryTree";

export const metadata = { title: "Item categories" };

/** আইটেম ক্যাটাগরি — গাছ / তালিকা, খোঁজা, ক্রম, সক্রিয়, বইয়ের সংখ্যা */
export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const canEdit = user.perms.has("item-categories.edit");
  const canAdd = user.perms.has("item-categories.create");
  const { list } = await loadCategoryTree();

  const rows: TreeRow[] = list.map((c) => ({
    id: c.id,
    parentId: c.parentId,
    name: c.name,
    nameBn: c.nameBn,
    slug: c.slug,
    img: c.imageUrl,
    active: c.active,
    featured: c.featured,
    direct: c.direct,
    total: c.total,
    depth: c.depth,
    path: c.path,
    kids: c.childIds.length,
  }));
  const k = {
    total: list.length,
    top: list.filter((c) => c.parentId === null).length,
    leaf: list.filter((c) => !c.childIds.length).length,
    empty: list.filter((c) => c.total === 0).length,
    inactive: list.filter((c) => !c.active).length,
    deep: list.reduce((a, c) => Math.max(a, c.depth + 1), 0),
  };
  const kpis: [string, number, string][] = [
    [bn ? "মোট ক্যাটাগরি" : "Categories", k.total, "#2563eb"],
    [bn ? "মূল ক্যাটাগরি" : "Top level", k.top, "#7c3aed"],
    [bn ? "শেষ ধাপ (সাব নেই)" : "Leaf", k.leaf, "#0891b2"],
    [bn ? "খালি (বই নেই)" : "Empty", k.empty, "#d97706"],
    [bn ? "নিষ্ক্রিয়" : "Inactive", k.inactive, "#dc2626"],
    [bn ? "সর্বোচ্চ ধাপ" : "Max depth", k.deep, "#059669"],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">{bn ? "আইটেম ক্যাটাগরি" : "Item categories"}</h1>
          <p className="text-sm text-gray-500">
            {bn
              ? "ক্যাটাগরি গাছের মতো সাজানো — যেকোনো ধাপে বই রাখা যায়। সংখ্যায় ক্লিক করলে ওই ক্যাটাগরি (সাব-ক্যাটাগরিসহ) বইয়ের তালিকা খুলবে।"
              : "Categories as a tree — books can sit at any level. Click a count to list its books (incl. sub-categories)."}
          </p>
        </div>
        {canAdd && (
          <Link href="/categories/new" className="btn-primary ml-auto">
            ＋ {bn ? "নতুন ক্যাটাগরি" : "New category"}
          </Link>
        )}
      </div>
      <CatTabs active="tree" />
      <Flash ok={sp.ok === "deleted" ? (bn ? "ক্যাটাগরি মুছে ফেলা হয়েছে" : "Category deleted") : undefined} />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map(([l, v, c]) => (
          <div key={l} className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${c}` }}>
            <div className="text-[11px] text-gray-500">{l}</div>
            <div className="text-xl leading-tight font-bold tabular-nums" style={{ color: c }}>
              {v.toLocaleString("en-IN")}
            </div>
          </div>
        ))}
      </div>

      <CategoryTree rows={rows} lang={lang} canEdit={canEdit} shopUrl={(() => { const h = (process.env.SHOP_HOSTS ?? "").split(",")[0]?.trim(); return h ? `https://${h}` : "/shop"; })()} />
    </div>
  );
}
