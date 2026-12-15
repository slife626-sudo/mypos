import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { items, webSectionItems, webSections } from "@/db/schema";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { campaignOptions, sectionData } from "@/lib/web-home";
import { DEFAULT_TRUST, trustToText, type TrustItem } from "@/lib/web-sections-shared";
import { deleteSection, saveSection } from "../../section-actions";
import { SectionEditor } from "../SectionEditor";

export const metadata = { title: "Edit section" };

const trustOf = (st: unknown): TrustItem[] => {
  const l = (st as { items?: TrustItem[] } | null)?.items;
  return Array.isArray(l) && l.length ? l : DEFAULT_TRUST;
};

/** সেকশন এডিট + এখন ওয়েবসাইটে কোন বইগুলো আসবে তার প্রিভিউ */
export default async function EditSection({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("item-categories.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [[s], tree, codes, camps] = await Promise.all([
    db.select().from(webSections).where(eq(webSections.id, id)),
    loadCategoryTree(),
    db.select({ sku: items.sku }).from(webSectionItems).innerJoin(items, eq(items.id, webSectionItems.itemId)).where(eq(webSectionItems.sectionId, id)).orderBy(asc(webSectionItems.sortOrder)),
    campaignOptions(),
  ]);
  if (!s) notFound();
  const preview = await sectionData({
    id: s.id,
    source: s.source,
    category_id: s.categoryId,
    include_sub: s.includeSub,
    sort_by: s.sortBy === "random" ? "newest" : s.sortBy,
    item_limit: s.itemLimit,
    in_stock_only: s.inStockOnly,
    settings: (s.settings as Record<string, unknown> | null) ?? null,
  });
  const pv = preview.items ?? [];
  const canEdit = user.perms.has("item-categories.edit");
  const canDel = user.perms.has("item-categories.delete");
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
            camps={camps}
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
              trustText: s.source === "trust" ? trustToText(trustOf(s.settings)) : "",
              gridChildren: String((s.settings as { children?: number; perCat?: number } | null)?.children ?? (s.settings as { perCat?: number } | null)?.perCat ?? 4),
              campaignId: String((s.settings as { campaignId?: number } | null)?.campaignId ?? ""),
            }}
          />
        ) : (
          <div className="card text-sm">{s.titleBn}</div>
        )}
        <aside className="space-y-3">
          <div className="card space-y-2">
            <div className="text-sm font-semibold">
              👁 এখন ওয়েবসাইটে যা আসবে{" "}
              {preview.kind === "items" && <span className="font-normal text-gray-500">({preview.total}টা বইয়ের মধ্যে প্রথম {pv.length}টা)</span>}
            </div>
            {preview.kind === "items" && pv.length === 0 && (
              <p className="text-xs text-amber-700">কোনো বই আসছে না — আইটেমে &quot;Show on ecommerce site&quot; টিক আছে কিনা দেখুন।</p>
            )}
            {preview.kind === "items" && (
              <ol className="space-y-1.5 text-sm">
                {pv.map((it) => (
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
            )}
            {preview.kind === "banners" && (
              <>
                {(preview.banners ?? []).length === 0 && <p className="text-xs text-amber-700">এখন চালু কোনো ব্যানার নেই।</p>}
                <ol className="space-y-1.5 text-sm">
                  {(preview.banners ?? []).map((b) => (
                    <li key={b.id} className="flex items-center gap-2">
                      {b.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.image} alt="" className="h-8 w-16 flex-none rounded border object-cover" />
                      ) : (
                        <span className="h-8 w-16 flex-none rounded border" style={{ background: b.bgColor || "#134621" }} />
                      )}
                      <Link href={`/categories/banners/${b.id}`} className="truncate hover:text-brand hover:underline">
                        {b.title}
                      </Link>
                    </li>
                  ))}
                </ol>
                <Link href="/categories/banners" className="text-xs text-brand underline">
                  🖼 ব্যানার ট্যাব খুলুন
                </Link>
              </>
            )}
            {preview.kind === "catcols" && (
              <ul className="space-y-1 text-sm">
                {(preview.cols ?? []).length === 0 && <li className="text-xs text-amber-700">কোনো সাব-ক্যাটাগরিতে অনলাইনের বই নেই।</li>}
                {(preview.cols ?? []).map((c) => (
                  <li key={c.id}>
                    <b>{c.name}</b> <span className="text-xs text-gray-500">— {c.items.map((x) => x.nameBn || x.name).join(", ")}</span>
                  </li>
                ))}
              </ul>
            )}
            {preview.kind === "trust" && (
              <div className="grid grid-cols-2 gap-2 text-center text-sm">
                {(preview.trust ?? []).map((t, i) => (
                  <div key={i} className="rounded border p-2">
                    <div className="font-semibold">{t.title}</div>
                    <div className="text-xs text-gray-500">{t.sub}</div>
                  </div>
                ))}
              </div>
            )}
            {preview.kind === "categories" && (
              <>
                {(preview.categories ?? []).length === 0 && <p className="text-xs text-amber-700">কোনো ক্যাটাগরি নেই — ক্যাটাগরি এডিটে &quot;ফিচার্ড&quot; টিক দিন।</p>}
                <ul className="space-y-1.5 text-sm">
                  {(preview.categories ?? []).map((c) => (
                    <li key={c.id}>
                      <Link href={`/categories/${c.id}`} className="font-medium hover:text-brand hover:underline">
                        {c.name}
                      </Link>
                      <div className="text-xs text-gray-500">{c.children.map((k) => k.name).join(" · ") || "— সাব নেই —"}</div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {preview.kind === "people" && (
              <>
                {(preview.people ?? []).length === 0 && <p className="text-xs text-amber-700">কেউ আসছে না — অনলাইনে বই আছে এমন কাউকে পাওয়া যায়নি।</p>}
                <ol className="space-y-1.5 text-sm">
                  {(preview.people ?? []).map((p) => (
                    <li key={p.id} className="flex items-center gap-2">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt="" className="h-8 w-8 flex-none rounded-full border object-cover" />
                      ) : (
                        <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-gray-100 text-xs">{p.name[0]}</span>
                      )}
                      <Link href={`/catalog/${s.source === "authors" ? "authors" : "publications"}/${p.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline">
                        {p.name}
                      </Link>
                      {p.popular && <span className="text-[10px] text-amber-600">★</span>}
                      <span className="text-xs text-gray-500">{p.books}টি বই</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>
          {canDel && (
            <form action={deleteSection.bind(null, id)} className="card">
              <ConfirmButton message={`"${s.titleBn}" সেকশন মুছবেন? (বই মুছবে না)`}>🗑 সেকশন মুছুন</ConfirmButton>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
