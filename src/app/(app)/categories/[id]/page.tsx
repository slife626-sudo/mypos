import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { itemCategories } from "@/db/schema";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { catLabel, subtreeIds } from "@/lib/categories";
import { ALL_BUILTIN, categoryFieldsOf, loadFieldConfigs } from "@/lib/category-fields";
import { getT } from "@/lib/i18n";
import { MergeForm } from "../../m/[resource]/[id]/MergeForm";
import { deleteCategory, mergeCategory, saveCategory } from "../actions";
import { CategoryEditor } from "../CategoryEditor";
import { saveCategoryFields } from "../field-actions";
import { FieldConfigEditor } from "../FieldConfigEditor";

export const metadata = { title: "Edit category" };

/** ক্যাটাগরি এডিট — পাশে পথ, সাব-ক্যাটাগরি, কিছু বই, মিলিয়ে দেওয়া আর মোছা */
export default async function EditCategory({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const [[row], cfg, own] = await Promise.all([db.select().from(itemCategories).where(eq(itemCategories.id, id)), loadFieldConfigs(), categoryFieldsOf(id)]);
  if (!row) notFound();
  const { list, byId } = cfg.tree;
  // ফিল্ড-সেটআপ: প্যারেন্টের কার্যকর সেটআপ থেকে উত্তরাধিকার
  const parentCfg = row.parentId ? cfg.byId.get(row.parentId) : undefined;
  const ownKeys = new Set(own.map((f) => f.key));
  const me = byId.get(id)!;
  const canEdit = user.perms.has("item-categories.edit");
  const canDel = user.perms.has("item-categories.delete");
  const inside = new Set(subtreeIds(byId, id));
  const books = await db.execute(sql`
    select i.id, i.name, i.sku, (i.category_id = ${id}) as main
    from items i
    where i.category_id = ${id} or exists (select 1 from item_extra_categories e where e.item_id = i.id and e.category_id = ${id})
    order by i.name limit 12`);
  const crumbs: { id: number; name: string }[] = [];
  for (let p = me.parentId; p !== null; p = byId.get(p)?.parentId ?? null) crumbs.unshift({ id: p, name: catLabel(byId.get(p)!) });
  const display = catLabel(me);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/categories" className="text-brand hover:underline">
          ← {bn ? "ক্যাটাগরি" : "Categories"}
        </Link>
        {crumbs.map((c) => (
          <span key={c.id} className="text-gray-400">
            ›{" "}
            <Link href={`/categories/${c.id}`} className="text-gray-600 hover:text-brand hover:underline">
              {c.name}
            </Link>
          </span>
        ))}
        <h1 className="w-full text-xl font-bold">
          {display} <span className="text-sm font-normal text-gray-400">#{id}</span>
        </h1>
      </div>
      <Flash
        ok={sp.ok === "saved" ? (bn ? "সেভ হয়েছে" : "Saved") : sp.ok === "merged" ? (bn ? "মিলিয়ে দেওয়া হয়েছে — আগেরটার সব বই ও সাব-ক্যাটাগরি এখন এটায়" : "Merged") : undefined}
        err={
          sp.err === "hasChildren"
            ? bn
              ? "এর ভেতরে সাব-ক্যাটাগরি আছে — আগে সেগুলো সরান বা মুছুন, অথবা অন্য ক্যাটাগরির সাথে মিলিয়ে দিন।"
              : "Has sub-categories — move them first, or merge."
            : sp.err === "inUse"
              ? bn
                ? "বইয়ে ব্যবহার হচ্ছে বলে মোছা যায়নি — নিচে অন্য ক্যাটাগরির সাথে মিলিয়ে দিন, অথবা \"সক্রিয়\" টিক তুলে দিন।"
                : "In use by books — merge it or untick Active."
              : sp.err === "mergeTarget" || sp.err === "mergeInside"
                ? bn
                  ? "নিজের সাথে বা নিজের ভেতরের ক্যাটাগরির সাথে মেলানো যায় না"
                  : "Can't merge into itself or its sub-category"
                : undefined
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {canEdit ? (
          <CategoryEditor
            lang={lang}
            isNew={false}
            parents={list.filter((c) => !inside.has(c.id)).map((c) => ({ id: c.id, name: c.path }))}
            action={saveCategory.bind(null, id)}
            initial={{
              name: row.name,
              nameBn: row.nameBn ?? "",
              slug: row.slug ?? "",
              parentId: row.parentId ? String(row.parentId) : "",
              img: row.imageUrl ?? "",
              description: row.description ?? "",
              sortOrder: String(row.sortOrder ?? ""),
              featured: row.isFeatured,
              active: row.active,
              showOnWeb: row.showOnWeb,
              showInMenu: row.showInMenu,
              seoTitle: row.seoTitle ?? "",
              seoDescription: row.seoDescription ?? "",
            }}
          />
        ) : (
          <div className="card text-sm text-gray-600">{me.path}</div>
        )}

        <aside className="space-y-3">
          <div className="card grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-gray-50 p-2">
              <div className="text-[11px] text-gray-500">{bn ? "নিজের বই" : "Own books"}</div>
              <div className="text-xl font-bold tabular-nums">{me.direct}</div>
            </div>
            <Link href={`/items?category_id=${id}`} className="rounded-lg bg-blue-50 p-2 hover:bg-blue-100">
              <div className="text-[11px] text-blue-700">{bn ? "সাবসহ মোট বই →" : "Total incl. sub →"}</div>
              <div className="text-xl font-bold text-blue-700 tabular-nums">{me.total}</div>
            </Link>
          </div>

          {canEdit && (
            <div className="card flex flex-col gap-1.5 text-sm">
              <a href="#fields" className="text-indigo-700 hover:underline">
                🧩 আইটেম ফর্মের ফিল্ড সেটআপ ↓
              </a>
              <Link href={`/categories/sections/new?category=${id}`} className="text-sky-700 hover:underline">
                🌐 এই ক্যাটাগরির বই দিয়ে ওয়েবসাইট সেকশন বানান
              </Link>
              <Link href={`/categories/banners/new?category=${id}`} className="text-sky-700 hover:underline">
                🖼 এই ক্যাটাগরি পাতার উপরে ব্যানার দিন
              </Link>
            </div>
          )}

          <div className="card space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">
                {bn ? "সাব-ক্যাটাগরি" : "Sub-categories"} ({me.childIds.length})
              </div>
              {canEdit && (
                <Link href={`/categories/new?parent=${id}`} className="text-xs text-green-700 hover:underline">
                  ＋ {bn ? "নতুন সাব" : "Add sub"}
                </Link>
              )}
            </div>
            {me.childIds.length === 0 && <p className="text-xs text-gray-400">{bn ? "নেই" : "None"}</p>}
            <ul className="space-y-1 text-sm">
              {me.childIds.map((k) => {
                const c = byId.get(k)!;
                return (
                  <li key={k} className="flex justify-between gap-2">
                    <Link href={`/categories/${k}`} className={`hover:text-brand hover:underline ${!c.active ? "text-gray-400 line-through" : ""}`}>
                      {catLabel(c)}
                    </Link>
                    <span className="text-xs text-gray-500 tabular-nums">{c.total}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="card space-y-2">
            <div className="text-sm font-semibold">{bn ? "এই ক্যাটাগরির কিছু বই" : "Some books here"}</div>
            {books.rows.length === 0 && <p className="text-xs text-gray-400">{bn ? "সরাসরি কোনো বই নেই" : "No books directly here"}</p>}
            <ul className="space-y-1 text-sm">
              {(books.rows as { id: number; name: string; sku: string; main: boolean }[]).map((b) => (
                <li key={b.id} className="flex justify-between gap-2">
                  <Link href={`/items/${b.id}`} className="truncate hover:text-brand hover:underline">
                    {b.name}
                  </Link>
                  {!b.main && <span className="flex-none text-[10px] text-gray-400">{bn ? "অতিরিক্ত" : "extra"}</span>}
                </li>
              ))}
            </ul>
            {me.direct > 12 && (
              <Link href={`/items?category_id=${id}`} className="text-xs text-brand hover:underline">
                {bn ? "সব দেখুন →" : "See all →"}
              </Link>
            )}
          </div>

          {canDel && (
            <div className="card space-y-2 border-amber-200">
              <div className="text-sm font-semibold text-amber-800">{bn ? "অন্য ক্যাটাগরির সাথে মিলিয়ে দিন" : "Merge into another"}</div>
              <p className="text-xs text-gray-500">
                {bn
                  ? "ডুপ্লিকেট বা ভুল ক্যাটাগরি হলে: এর সব বই আর সাব-ক্যাটাগরি বাছাই করা ক্যাটাগরিতে চলে যাবে, তারপর এটা মুছে যাবে।"
                  : "All books and sub-categories move to the chosen one, then this is deleted."}
              </p>
              <MergeForm action={mergeCategory.bind(null, id)} options={list.filter((c) => !inside.has(c.id)).map((c) => ({ id: c.id, name: c.path }))} lang={lang} name={display} />
            </div>
          )}

          {canDel && (
            <div className="card space-y-2 border-red-200">
              <div className="text-sm font-semibold text-red-700">{bn ? "মুছে ফেলা" : "Delete"}</div>
              {me.childIds.length === 0 && me.direct === 0 ? (
                <form action={deleteCategory.bind(null, id)}>
                  <ConfirmButton message={bn ? `"${display}" মুছে ফেলবেন?` : `Delete "${display}"?`}>🗑 {bn ? "মুছে ফেলুন" : "Delete"}</ConfirmButton>
                </form>
              ) : (
                <p className="text-xs text-gray-500">
                  {bn
                    ? "সাব-ক্যাটাগরি বা বই থাকায় সরাসরি মোছা যাবে না — উপরের \"মিলিয়ে দিন\" ব্যবহার করুন, অথবা \"সক্রিয়\" টিক তুলে লুকিয়ে রাখুন।"
                    : "Has sub-categories or books — merge it, or untick Active."}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      {canEdit && (
        <div id="fields">
          <FieldConfigEditor
            catName={display}
            own={own}
            inherited={(parentCfg?.fields ?? []).filter((f) => !ownKeys.has(f.key))}
            ownBuiltin={row.builtinFields ?? null}
            parentBuiltin={parentCfg?.builtin ?? ALL_BUILTIN}
            parentBuiltinFrom={parentCfg?.builtinFrom ?? null}
            action={saveCategoryFields.bind(null, id)}
          />
        </div>
      )}
    </div>
  );
}
