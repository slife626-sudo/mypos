import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { ALL_BUILTIN, BUILTIN_FIELDS, loadAllFields, loadFieldConfigs } from "@/lib/category-fields";
import { CatTabs } from "../CatTabs";

export const metadata = { title: "Product fields" };

/** কোন ক্যাটাগরির পণ্যে আইটেম ফর্মে কোন ঘর আসবে — এক নজরে; এডিট ক্যাটাগরির পাতায় */
export default async function FieldsOverview({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requirePerm("item-categories.view");
  const sp = await searchParams;
  const [cfg, own, raw] = await Promise.all([loadFieldConfigs(), loadAllFields(), db.execute(sql`select id from item_categories where builtin_fields is not null`)]);
  const ownBuiltin = new Set((raw.rows as { id: number }[]).map((r) => Number(r.id)));
  const ownBy = new Map<number, string[]>();
  for (const f of own) ownBy.set(f.categoryId, [...(ownBy.get(f.categoryId) ?? []), f.labelBn + (f.active ? "" : " (বন্ধ)")]);
  const showAll = sp.all === "1";
  const rows = cfg.tree.list.filter((c) => c.active && (showAll || c.depth <= 1 || ownBuiltin.has(c.id) || ownBy.has(c.id)));

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-bold">পণ্যের ফিল্ড সেটআপ</h1>
        <p className="text-sm text-gray-500">
          বই হলে লেখক-প্রকাশনী-পৃষ্ঠা, কাপড় হলে সাইজ-রং, কাগজ হলে GSM… — কোন ক্যাটাগরির পণ্যে আইটেম ফর্মে কী কী ঘর আসবে তা ক্যাটাগরির পাতায় ঠিক করা হয়। একটা ক্যাটাগরিতে সেট করলে তার সব সাব-ক্যাটাগরিও সেটা পায়।
        </p>
      </div>
      <CatTabs active="fields" />
      <div className="flex items-center gap-3 text-sm">
        <Link href={showAll ? "/categories/fields" : "/categories/fields?all=1"} className="text-brand hover:underline">
          {showAll ? "শুধু মূল ও সেট করা ক্যাটাগরি দেখান" : "সব ক্যাটাগরি দেখান"}
        </Link>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>ক্যাটাগরি</th>
              <th>বইয়ের তৈরি ঘর</th>
              <th>বাড়তি ঘর (এই ক্যাটাগরির + উপর থেকে)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const e = cfg.byId.get(c.id)!;
              const mine = ownBy.get(c.id) ?? [];
              const inh = e.fields.filter((f) => f.categoryId !== c.id);
              const bCount = e.builtin.length;
              return (
                <tr key={c.id}>
                  <td style={{ paddingLeft: 12 + c.depth * 18 }}>
                    <span className={c.depth === 0 ? "font-semibold" : ""}>{c.nameBn || c.name}</span>
                  </td>
                  <td className="text-xs">
                    {ownBuiltin.has(c.id) ? (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-800" title={e.builtin.map((k) => BUILTIN_FIELDS.find((b) => b.key === k)?.bn).join(", ")}>
                        নিজের: {bCount === ALL_BUILTIN.length ? "সব" : bCount === 0 ? "কোনোটাই না" : `${bCount}টা`}
                      </span>
                    ) : (
                      <span className="text-gray-400">
                        {e.builtinFrom ? `${e.builtinFrom} থেকে` : "সব (ডিফল্ট)"} · {bCount === ALL_BUILTIN.length ? "সব" : `${bCount}টা`}
                      </span>
                    )}
                  </td>
                  <td className="text-xs">
                    {mine.map((m) => (
                      <span key={m} className="mr-1 inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-white">
                        {m}
                      </span>
                    ))}
                    {inh.map((f) => (
                      <span key={f.key} className="mr-1 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700" title={`${f.fromName} থেকে`}>
                        {f.labelBn}
                      </span>
                    ))}
                    {!mine.length && !inh.length && <span className="text-gray-300">—</span>}
                  </td>
                  <td className="text-right">
                    <Link href={`/categories/${c.id}#fields`} className="rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
                      ⚙ সেটআপ
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
