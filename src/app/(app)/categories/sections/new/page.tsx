import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { campaignOptions } from "@/lib/web-home";
import { saveSection } from "../../section-actions";
import { SectionEditor } from "../SectionEditor";

export const metadata = { title: "New section" };

export default async function NewSection({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  await requirePerm("item-categories.create");
  const sp = await searchParams;
  const [{ list, byId }, camps] = await Promise.all([loadCategoryTree(), campaignOptions()]);
  const cat = byId.has(Number(sp.category)) ? String(Number(sp.category)) : "";
  const c = cat ? byId.get(Number(cat))! : null;
  return (
    <div className="space-y-3">
      <Link href="/categories/sections" className="text-sm text-brand hover:underline">
        ← ওয়েবসাইট সেকশন
      </Link>
      <h1 className="text-xl font-bold">নতুন ওয়েবসাইট সেকশন</h1>
      <SectionEditor
        cats={list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path }))}
        camps={camps}
        action={saveSection.bind(null, null)}
        initial={{
          titleBn: c ? c.nameBn || c.name : "",
          titleEn: c ? c.name : "",
          slug: c?.slug ? `home-${c.slug}` : "",
          placement: "home",
          source: "category",
          categoryId: cat,
          includeSub: true,
          sortBy: "newest",
          itemLimit: "12",
          layout: "carousel",
          inStockOnly: false,
          bannerUrl: "",
          linkUrl: "",
          startsOn: "",
          endsOn: "",
          active: true,
          manualCodes: "",
          trustText: "",
          gridChildren: "4",
          campaignId: "",
        }}
      />
    </div>
  );
}
