import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { items, webSectionItems, webSections } from "@/db/schema";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { webItems } from "@/lib/web-catalog";
import { deleteSection, saveSection } from "../../section-actions";
import { SectionEditor } from "../SectionEditor";

export const metadata = { title: "Edit section" };

/** সেকশন এডিট + এখন ওয়েবসাইটে কোন বইগুলো আসবে তার প্রিভিউ */
export default async function EditSection({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("item-categories.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [[s], tree, codes] = await Promise.all([
    db.select().from(webSections).where(eq(webSections.id, id)),
    loadCategoryTree(),
    db.select({ sku: items.sku }).from(webSectionItems).innerJoin(items, eq(items.id, webSectionItems.itemId)).where(eq(webSectionItems.sectionId, id)).orderBy(asc(webSectionItems.sortOrder)),
  ]);
  if (!s) notFound();
  const preview = await webItems({ source: s.source, categoryId: s.categoryId, includeSub: s.includeSub, sortBy: s.sortBy === "random" ? "newest" : s.sortBy, limit: s.itemLimit, inStockOnly: s.inStockOnly, sectionId: s.id });
  const canEdit = user.perms.has("item-categories.edit");
  return (
    <div className="space-y-3">
      <Link href="/categories/sections" className="text-sm text-brand hover:underline">
        ← ওয়েবসাইট সেকশন
      </Link>
      <h1 className="text-xl font-bold">
        {s.titleBn} <span className="text-sm font-normal text-gray-400">#{id}</span>
      </h1>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {canEdit ? (
          <SectionEditor
            cats={tree.list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path }))}
            action={saveSection.bind(null, id)}
            initial={{
              titleBn: s.titleBn,
              titleEn: s.titleEn ?? "",
              slug: s.slug,
              placement: s.placement,
              source: s.source,
              categoryId: s.categoryId ? String(s.categoryId) : "",
              includeSub: s.includeSub,
              sortBy: s.sortBy,
              itemLimit: String(s.itemLimit),
              layout: s.layout,
              inStockOnly: s.inStockOnly,
              bannerUrl: s.bannerUrl ?? "",
              linkUrl: s.linkUrl ?? "",
              startsOn: s.startsOn ?? "",
              endsOn: s.endsOn ?? "",
              active: s.active,
              manualCodes: codes.map((c) => c.sku).join("\n"),
            }}
          />
        ) : (
          <div className="card text-sm">{s.titleBn}</div>
        )}
        <aside className="space-y-3">
          <div className="card space-y-2">
            <div className="text-sm font-semibold">
              👁 এখন ওয়েবসাইটে যা আসবে <span className="font-normal text-gray-500">({preview.total}টা বইয়ের মধ্যে প্রথম {preview.items.length}টা)</span>
            </div>
            {preview.items.length === 0 && (
              <p className="text-xs text-amber-700">কোনো বই আসছে না — আইটেমে &quot;Show on ecommerce site&quot; টিক আছে কিনা দেখুন।</p>
            )}
            <ol className="space-y-1.5 text-sm">
              {preview.items.map((it) => (
                <li key={it.id} className="flex items-center gap-2">
                  {it.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.image} alt="" className="h-10 w-7 flex-none rounded border object-cover" />
                  ) : (
                    <span className="h-10 w-7 flex-none rounded border bg-gray-100" />
                  )}
                  <Link href={`/items/${it.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline">
                    {it.nameBn || it.name}
                  </Link>
                  <span className="text-xs text-gray-500 tabular-nums">৳{it.price}</span>
                  {!it.inStock && <span className="text-[10px] text-red-600">{it.preorder ? "প্রি" : "স্টক নেই"}</span>}
                </li>
              ))}
            </ol>
          </div>
          {canEdit && (
            <form action={deleteSection.bind(null, id)} className="card">
              <ConfirmButton message={`"${s.titleBn}" সেকশন মুছবেন? (বই মুছবে না)`}>🗑 সেকশন মুছুন</ConfirmButton>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
