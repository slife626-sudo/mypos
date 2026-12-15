import Link from "next/link";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { getT } from "@/lib/i18n";
import { saveCategory } from "../actions";
import { CategoryEditor } from "../CategoryEditor";

export const metadata = { title: "New category" };

export default async function NewCategory({ searchParams }: { searchParams: Promise<{ parent?: string; ok?: string }> }) {
  await requirePerm("item-categories.create");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { list, byId } = await loadCategoryTree();
  const parent = byId.has(Number(sp.parent)) ? String(Number(sp.parent)) : "";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/categories" className="text-sm text-brand hover:underline">
          ← {bn ? "ক্যাটাগরি" : "Categories"}
        </Link>
        <h1 className="w-full text-xl font-bold">
          {bn ? "নতুন ক্যাটাগরি" : "New category"}
          {parent && <span className="ml-2 text-sm font-normal text-gray-500">— {byId.get(Number(parent))!.path} {bn ? "এর ভেতরে" : ""}</span>}
        </h1>
      </div>
      <Flash ok={sp.ok === "added" ? (bn ? "যোগ হয়েছে — এখন পরেরটা লিখুন" : "Added — enter the next one") : undefined} />
      <CategoryEditor
        lang={lang}
        isNew
        parents={list.map((c) => ({ id: c.id, name: c.path }))}
        action={saveCategory.bind(null, null)}
        initial={{ name: "", nameBn: "", slug: "", parentId: parent, img: "", description: "", sortOrder: "", featured: false, active: true, showOnWeb: true, showInMenu: false, seoTitle: "", seoDescription: "" }}
      />
    </div>
  );
}
