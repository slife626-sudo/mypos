import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webBanners } from "@/db/schema";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { deleteBanner, saveBanner } from "../../banner-actions";
import { BannerEditor } from "../BannerEditor";

export const metadata = { title: "Edit banner" };

export default async function EditBanner({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("item-categories.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [[b], tree] = await Promise.all([db.select().from(webBanners).where(eq(webBanners.id, id)), loadCategoryTree()]);
  if (!b) notFound();
  const canEdit = user.perms.has("item-categories.edit");
  const canDel = user.perms.has("item-categories.delete");
  return (
    <div className="max-w-4xl space-y-3">
      <Link href="/categories/banners" className="text-sm text-brand hover:underline">
        ← ব্যানার
      </Link>
      <h1 className="text-xl font-bold">
        {b.titleBn} <span className="text-sm font-normal text-gray-400">#{id}</span>
      </h1>
      {canEdit ? (
        <>
          <BannerEditor
            cats={tree.list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path }))}
            action={saveBanner.bind(null, id)}
            initial={{
              titleBn: b.titleBn,
              subtitle: b.subtitle ?? "",
              tag: b.tag ?? "",
              imageUrl: b.imageUrl ?? "",
              mobileImageUrl: b.mobileImageUrl ?? "",
              linkUrl: b.linkUrl ?? "",
              buttonText: b.buttonText ?? "",
              bgColor: b.bgColor ?? "#134621",
              placement: b.placement,
              categoryId: b.categoryId ? String(b.categoryId) : "",
              startsOn: b.startsOn ?? "",
              endsOn: b.endsOn ?? "",
              active: b.active,
            }}
          />
          {canDel && (
            <form action={deleteBanner.bind(null, id)} className="card">
              <ConfirmButton message={`"${b.titleBn}" ব্যানার মুছবেন?`}>🗑 ব্যানার মুছুন</ConfirmButton>
            </form>
          )}
        </>
      ) : (
        <div className="card text-sm">{b.titleBn}</div>
      )}
    </div>
  );
}
