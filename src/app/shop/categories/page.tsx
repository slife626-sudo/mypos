import type { Metadata } from "next";
import { catIndex, shopBase, shopCatCounts } from "@/lib/shop";
import { Crumb } from "../_c/Header";
import { CategoryBrowser, type CbGroup } from "../_c/CategoryBrowser";

export const metadata: Metadata = { title: "সব বিষয়" };

/** সব বিষয়: মূল ভাগ → তার ক্যাটাগরিগুলো কার্ডে → কার্ডের ভেতরে সাব-ক্যাটাগরি; বইয়ের সংখ্যাসহ, খোঁজা যায় */
export default async function CategoriesPage() {
  const [idx, base, direct] = await Promise.all([catIndex(), shopBase(), shopCatCounts()]);
  const memo = new Map<number, number>();
  const total = (id: number): number => {
    if (memo.has(id)) return memo.get(id)!;
    const v = (direct[id] ?? 0) + idx.kids(id).reduce((a, k) => a + total(k.id), 0);
    memo.set(id, v);
    return v;
  };
  const node = (id: number) => {
    const c = idx.byId.get(id)!;
    return { id: c.id, name: c.name, slug: c.slug, image: c.image, count: total(c.id) };
  };
  const groups: CbGroup[] = idx.kids(null).map((g) => ({
    ...node(g.id),
    description: g.description,
    cards: idx.kids(g.id).map((c) => ({
      ...node(c.id),
      subs: idx.kids(c.id).map((s) => ({ ...node(s.id), more: idx.kids(s.id).length })),
    })),
  }));
  const allBooks = groups.reduce((a, g) => a + g.count, 0);
  const allCats = idx.cats.length;
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["সব বিষয়", null]]} />
      <CategoryBrowser base={base} groups={groups} allBooks={allBooks} allCats={allCats} />
    </>
  );
}
