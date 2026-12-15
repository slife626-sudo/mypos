import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { CAT, isCatKind } from "@/lib/catalog";
import { getT } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { MergeForm } from "../../../m/[resource]/[id]/MergeForm";
import { deleteCat, mergeCat, saveCat } from "../actions";
import { CatEditor } from "../CatEditor";

export const metadata = { title: "Edit" };

export default async function EditCat({ params, searchParams }: { params: Promise<{ kind: string; id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { kind, id: idStr } = await params;
  const id = Number(idStr);
  if (!isCatKind(kind) || !Number.isInteger(id) || id <= 0) notFound();
  const user = await requirePerm(`${kind}.view`);
  const canEdit = user.perms.has(`${kind}.edit`);
  const canDel = user.perms.has(`${kind}.delete`);
  const { lang } = await getT();
  const bn = lang === "bn";
  const C = CAT[kind];
  const isA = kind === "authors";
  const sp = await searchParams;

  const res = await db.execute(sql`select * from ${sql.raw(kind)} where id = ${id}`);
  const r = res.rows[0] as Record<string, unknown> | undefined;
  if (!r) notFound();
  const str = (k: string) => (r[k] == null ? "" : String(r[k]));
  const display = str("name_bn") || str("name");

  const col = isA ? "author_id" : "publication_id";
  const [cntRes, booksRes, othersRes] = await Promise.all([
    db.execute(sql`select (select count(*) from items where ${sql.raw(col)} = ${id})::int as books,
      ${isA ? sql`(select count(*) from items where translator_id = ${id})::int` : sql`0`} as tr,
      ${isA ? sql`(select count(*) from items where editor_id = ${id})::int` : sql`0`} as ed`),
    db.execute(sql`select i.id, i.sku, i.name, i.sale_price::float as price, i.active,
        coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id), 0)::float as stock
      from items i where i.${sql.raw(col)} = ${id} ${isA ? sql`or i.translator_id = ${id} or i.editor_id = ${id}` : sql``}
      order by i.name limit 12`),
    canDel
      ? db.execute(sql`select id, case when coalesce(name_bn, '') <> '' and name_bn <> name then name_bn || ' (' || name || ')' else name end as name
          from ${sql.raw(kind)} where id <> ${id} and active order by 2`)
      : Promise.resolve({ rows: [] }),
  ]);
  const cnt = cntRes.rows[0] as { books: number; tr: number; ed: number };
  const total = cnt.books + cnt.tr + cnt.ed;
  const books = booksRes.rows as { id: number; sku: string; name: string; price: number; active: boolean; stock: number }[];
  const others = (othersRes.rows as { id: number; name: string }[]).map((o) => ({ id: Number(o.id), name: String(o.name) }));
  const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/catalog/${kind}`} className="text-sm text-brand hover:underline">
          ← {bn ? C.title.bn : C.title.en}
        </Link>
        <h1 className="w-full text-xl font-bold">
          {display} <span className="text-sm font-normal text-gray-400">#{id}</span>
        </h1>
      </div>
      <Flash
        ok={sp.ok === "saved" ? (bn ? "সেভ হয়েছে" : "Saved") : sp.ok === "merged" ? (bn ? "মিলিয়ে দেওয়া হয়েছে — আগেরটার সব বই এখন এটার নামে, আর সেই নামটা বিকল্প বানানে যোগ হয়েছে" : "Merged") : undefined}
        err={
          sp.err === "inUse"
            ? bn
              ? "বইয়ে ব্যবহার হচ্ছে বলে মোছা যায়নি — নিচে অন্যটার সাথে মিলিয়ে দিন, অথবা \"সক্রিয়\" টিক তুলে দিন।"
              : "In use — merge it or untick Active."
            : sp.err === "mergeTarget"
              ? bn
                ? "কোনটার সাথে মেলাবেন সেটা বাছুন"
                : "Pick a target"
              : undefined
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {canEdit ? (
            <CatEditor
              kind={kind}
              lang={lang}
              isNew={false}
              color={C.color}
              action={saveCat.bind(null, kind, id)}
              initial={{
                name: str("name"),
                nameBn: str("name_bn"),
                shortName: str("short_name"),
                slug: str("slug"),
                img: str(C.photo),
                bio: str("bio"),
                altNames: str("alt_names").split("\n").map((s) => s.trim()).filter(Boolean),
                isPopular: Boolean(r.is_popular),
                active: r.active !== false,
                phone: str("phone"),
                email: str("email"),
                website: str("website"),
                address: str("address"),
              }}
            />
          ) : (
            <div className="card text-sm text-gray-600">{bn ? "এডিট করার অনুমতি নেই।" : "No permission to edit."}</div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card space-y-2 p-4">
            <div className="flex items-center justify-between">
              <b>📚 {bn ? "বই" : "Books"}</b>
              {total > 0 && (
                <Link href={`/items?${C.itemsParam}=${id}`} className="text-xs font-semibold text-brand hover:underline">
                  {bn ? "সব দেখুন →" : "See all →"}
                </Link>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-gray-50 py-2">
                <div className="text-lg font-bold">{cnt.books}</div>
                <div className="text-[11px] text-gray-500">{isA ? (bn ? "লেখক" : "Author") : bn ? "প্রকাশিত" : "Published"}</div>
              </div>
              {isA && (
                <>
                  <div className="rounded-lg bg-gray-50 py-2">
                    <div className="text-lg font-bold">{cnt.tr}</div>
                    <div className="text-[11px] text-gray-500">{bn ? "অনুবাদক" : "Translator"}</div>
                  </div>
                  <div className="rounded-lg bg-gray-50 py-2">
                    <div className="text-lg font-bold">{cnt.ed}</div>
                    <div className="text-[11px] text-gray-500">{bn ? "সম্পাদক" : "Editor"}</div>
                  </div>
                </>
              )}
            </div>
            {books.length > 0 ? (
              <ul className="divide-y divide-gray-100 text-sm">
                {books.map((b) => (
                  <li key={b.id} className="flex items-center gap-2 py-1.5">
                    <Link href={`/items/${b.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline" title={b.name}>
                      {b.name}
                    </Link>
                    <span className="shrink-0 text-xs text-gray-500 tabular-nums">৳{fmt(b.price)}</span>
                    <span className={`shrink-0 rounded px-1 text-[11px] tabular-nums ${b.stock > 0 ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>{fmt(b.stock)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-500">{bn ? "কোনো বই নেই।" : "No books yet."}</p>
            )}
          </div>

          {canDel && others.length > 0 && (
            <div className="card space-y-2 border-amber-200 bg-amber-50/50 p-4 text-sm">
              <b>⇢ {bn ? "অন্যটার সাথে মিলিয়ে দিন (ডুপ্লিকেট)" : "Merge into another (duplicate)"}</b>
              <p className="text-xs text-gray-600">
                {bn
                  ? "একই জন দুই বানানে থাকলে: সঠিকটা বাছুন — এর সব বই সেটার নামে যাবে, এই নামটা সেখানে বিকল্প বানান হিসেবে থাকবে, আর এটা মুছে যাবে।"
                  : "Books move to the chosen one, this name is kept as an alternative spelling, then this is deleted."}
              </p>
              <MergeForm action={mergeCat.bind(null, kind, id)} options={others} lang={lang} name={display} />
            </div>
          )}

          {canDel && (
            <div className="card space-y-2 p-4 text-sm">
              <b>🗑 {bn ? "মুছে ফেলা" : "Delete"}</b>
              {total === 0 ? (
                <form action={deleteCat.bind(null, kind, id)}>
                  <ConfirmButton message={bn ? `"${display}" মুছে ফেলবেন?` : `Delete "${display}"?`}>🗑 {bn ? "মুছে ফেলুন" : "Delete"}</ConfirmButton>
                </form>
              ) : (
                <p className="text-xs text-gray-600">
                  {bn
                    ? `${total}টি বইয়ে ব্যবহার হচ্ছে, তাই মোছা যাবে না। উপরে মিলিয়ে দিন, অথবা "সক্রিয়" টিক তুলে দিন।`
                    : `Used in ${total} books — merge it or untick Active.`}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
