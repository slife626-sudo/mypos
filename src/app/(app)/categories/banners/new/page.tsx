import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { saveBanner } from "../../banner-actions";
import { BannerEditor } from "../BannerEditor";

export const metadata = { title: "New banner" };

export default async function NewBanner({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  await requirePerm("item-categories.create");
  const sp = await searchParams;
  const { list, byId } = await loadCategoryTree();
  const cat = byId.has(Number(sp.category)) ? String(Number(sp.category)) : "";
  return (
    <div className="max-w-4xl space-y-3">
      <Link href="/categories/banners" className="text-sm text-brand hover:underline">
        ← ব্যানার
      </Link>
      <h1 className="text-xl font-bold">নতুন ব্যানার</h1>
      <BannerEditor
        cats={list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path }))}
        action={saveBanner.bind(null, null)}
        initial={{
          titleBn: "",
          subtitle: "",
          tag: "",
          imageUrl: "",
          mobileImageUrl: "",
          linkUrl: "",
          buttonText: "",
          bgColor: "#134621",
          placement: cat ? "category" : "home",
          categoryId: cat,
          startsOn: "",
          endsOn: "",
          active: true,
        }}
      />
    </div>
  );
}
