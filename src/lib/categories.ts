import { sql } from "drizzle-orm";
import { db } from "@/db";

/** একটা ক্যাটাগরি + গাছের হিসাব (পথ, গভীরতা, নিজের ও সাব-ক্যাটাগরিসহ বইয়ের সংখ্যা) */
export type CatNode = {
  id: number;
  parentId: number | null;
  name: string;
  nameBn: string | null;
  slug: string | null;
  imageUrl: string | null;
  sortOrder: number;
  active: boolean;
  featured: boolean;
  /** এই ক্যাটাগরিতে সরাসরি বই (মূল + অতিরিক্ত ক্যাটাগরি) */
  direct: number;
  /** সাব-ক্যাটাগরিসহ মোট (একই বই একবার) — আনুমানিক যোগফল নয়, নিচে আলাদা করে গোনা */
  total: number;
  depth: number;
  /** "বই › ইসলামী বই › কুরআন" */
  path: string;
  childIds: number[];
};

export const catLabel = (c: { name: string; nameBn: string | null }) => c.nameBn?.trim() || c.name;

/** সব ক্যাটাগরি গাছ হিসেবে — ক্রম অনুযায়ী সাজানো (গভীরতা-প্রথম), সাথে বইয়ের সংখ্যা */
export async function loadCategoryTree(): Promise<{ list: CatNode[]; byId: Map<number, CatNode> }> {
  const res = await db.execute(sql`
    with recursive links as (
      select category_id as cid, id as item_id from items where category_id is not null
      union
      select category_id, item_id from item_extra_categories
    ),
    tree as (
      select id as root, id from item_categories
      union all
      select t.root, c.id from tree t join item_categories c on c.parent_id = t.id
    )
    ,
    d as (select cid, count(distinct item_id) as n from links group by cid),
    tt as (select t.root, count(distinct l.item_id) as n from tree t join links l on l.cid = t.id group by t.root)
    select c.id, c.parent_id, c.name, c.name_bn, c.slug, c.image_url, c.sort_order, c.active, c.is_featured,
           coalesce(d.n, 0)::int as direct, coalesce(tt.n, 0)::int as total
    from item_categories c
    left join d on d.cid = c.id
    left join tt on tt.root = c.id`);
  type R = {
    id: number;
    parent_id: number | null;
    name: string;
    name_bn: string | null;
    slug: string | null;
    image_url: string | null;
    sort_order: number;
    active: boolean;
    is_featured: boolean;
    direct: number;
    total: number;
  };
  const rows = res.rows as R[];
  const byId = new Map<number, CatNode>();
  for (const r of rows)
    byId.set(Number(r.id), {
      id: Number(r.id),
      parentId: r.parent_id === null ? null : Number(r.parent_id),
      name: r.name,
      nameBn: r.name_bn,
      slug: r.slug,
      imageUrl: r.image_url,
      sortOrder: Number(r.sort_order) || 0,
      active: r.active,
      featured: r.is_featured,
      direct: Number(r.direct),
      total: Number(r.total),
      depth: 0,
      path: "",
      childIds: [],
    });
  // প্যারেন্ট না পেলে (মুছে গেলে) মূলে ধরা
  for (const c of byId.values()) if (c.parentId !== null && !byId.has(c.parentId)) c.parentId = null;
  const cmp = (a: CatNode, b: CatNode) => a.sortOrder - b.sortOrder || catLabel(a).localeCompare(catLabel(b), "bn");
  for (const c of byId.values()) if (c.parentId !== null) byId.get(c.parentId)!.childIds.push(c.id);
  for (const c of byId.values()) c.childIds.sort((x, y) => cmp(byId.get(x)!, byId.get(y)!));

  const list: CatNode[] = [];
  const walk = (c: CatNode, depth: number, path: string) => {
    c.depth = depth;
    c.path = path ? `${path} › ${catLabel(c)}` : catLabel(c);
    list.push(c);
    for (const k of c.childIds) walk(byId.get(k)!, depth + 1, c.path);
  };
  [...byId.values()]
    .filter((c) => c.parentId === null)
    .sort(cmp)
    .forEach((c) => walk(c, 0, ""));
  return { list, byId };
}

/** একটা ক্যাটাগরির নিচের সবগুলো (নিজেসহ) */
export function subtreeIds(byId: Map<number, CatNode>, id: number): number[] {
  const out: number[] = [];
  const go = (x: number) => {
    out.push(x);
    for (const k of byId.get(x)?.childIds ?? []) go(k);
  };
  go(id);
  return out;
}

/** "Islami Books" / "ইসলামী বই" → "islami-books" (বাংলা হলে ফাঁকা — তখন ইংরেজি নাম থেকে) */
export const catSlug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);
