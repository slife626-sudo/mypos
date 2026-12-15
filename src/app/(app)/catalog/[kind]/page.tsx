import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { CAT, NORM_SQL, isCatKind, type CatRow } from "@/lib/catalog";
import { getT } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { deleteCat } from "./actions";

export const metadata = { title: "Authors / Publications" };
const PAGE = 50;

type SP = { q?: string; img?: string; bio?: string; pop?: string; use?: string; dup?: string; st?: string; sort?: string; page?: string; ok?: string };

/** লেখক / প্রকাশনী তালিকা — ছবি, পরিচিতি, বইয়ের সংখ্যা, সম্ভাব্য ডুপ্লিকেট */
export default async function CatalogList({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<SP> }) {
  const { kind } = await params;
  if (!isCatKind(kind)) notFound();
  const user = await requirePerm(`${kind}.view`);
  const canAdd = user.perms.has(`${kind}.create`);
  const canEdit = user.perms.has(`${kind}.edit`);
  const canDel = user.perms.has(`${kind}.delete`);
  const { lang } = await getT();
  const bn = lang === "bn";
  const C = CAT[kind];
  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const q = (sp.q ?? "").trim().slice(0, 100);

  const T = sql.raw(kind);
  const IMG = sql.raw(C.photo);
  const NORM = sql.raw(NORM_SQL("coalesce(nullif(x.name_bn, ''), x.name)"));
  const isA = kind === "authors";
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

  const base = sql`
    with norms as (select x.id, ${NORM} as k from ${T} x),
    dups as (select k, count(*) as c from norms group by k having count(*) > 1),
    base as (
      select t.id, t.name, t.name_bn, t.short_name, t.slug, t.${IMG} as img, coalesce(length(t.bio), 0)::int as bio_len,
             t.alt_names, t.is_popular, t.active,
             (select count(*) from items i where i.${sql.raw(isA ? "author_id" : "publication_id")} = t.id)::int as books,
             ${isA ? sql`(select count(*) from items i where i.translator_id = t.id)::int` : sql`0`} as as_translator,
             ${isA ? sql`(select count(*) from items i where i.editor_id = t.id)::int` : sql`0`} as as_editor,
             coalesce((select d.c - 1 from norms n join dups d on d.k = n.k where n.id = t.id), 0)::int as dup
      from ${T} t
    )`;
  const conds = [sql`true`];
  if (q)
    conds.push(sql`(b.name ilike ${like} or b.name_bn ilike ${like} or b.short_name ilike ${like} or b.slug ilike ${like} or b.alt_names ilike ${like}
                   ${/^\d+$/.test(q) ? sql`or b.id = ${Number(q)}` : sql``})`);
  if (sp.img === "yes") conds.push(sql`b.img is not null and b.img <> ''`);
  if (sp.img === "no") conds.push(sql`(b.img is null or b.img = '')`);
  if (sp.bio === "yes") conds.push(sql`b.bio_len > 0`);
  if (sp.bio === "no") conds.push(sql`b.bio_len = 0`);
  if (sp.pop === "1") conds.push(sql`b.is_popular`);
  if (sp.use === "used") conds.push(sql`(b.books + b.as_translator + b.as_editor) > 0`);
  if (sp.use === "unused") conds.push(sql`(b.books + b.as_translator + b.as_editor) = 0`);
  if (sp.dup === "1") conds.push(sql`b.dup > 0`);
  if (sp.st === "inactive") conds.push(sql`not b.active`);
  else if (sp.st !== "all") conds.push(sql`b.active`);
  const where = sql.join(conds, sql` and `);
  const order =
    sp.dup === "1"
      ? sql`${sql.raw(NORM_SQL("coalesce(nullif(b.name_bn, ''), b.name)"))}, b.id`
      : sp.sort === "books"
        ? sql`(b.books + b.as_translator + b.as_editor) desc, b.name`
        : sp.sort === "new"
          ? sql`b.id desc`
          : sql`coalesce(nullif(b.name_bn, ''), b.name)`;

  const [listRes, kpiRes] = await Promise.all([
    db.execute(sql`${base} select * from base b where ${where} order by ${order} limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`${base} select count(*)::int as total, count(*) filter (where active)::int as active,
        count(*) filter (where img is not null and img <> '')::int as img, count(*) filter (where bio_len > 0)::int as bio,
        count(*) filter (where is_popular)::int as pop, count(*) filter (where books + as_translator + as_editor = 0)::int as unused,
        count(*) filter (where dup > 0)::int as dup, coalesce(sum(books), 0)::int as books from base`),
  ]);
  const rows = (listRes.rows as CatRow[]).map((r) => ({ ...r, id: Number(r.id) }));
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const k = kpiRes.rows[0] as { total: number; active: number; img: number; bio: number; pop: number; unused: number; dup: number; books: number };

  const link = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const all = { ...sp, page: undefined, ok: undefined, ...o };
    for (const [key, v] of Object.entries(all)) if (v) p.set(key, String(v));
    return `/catalog/${kind}${p.size ? `?${p}` : ""}`;
  };
  const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-gray-800 bg-gray-800 text-white" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`;
  const kpis: [string, number, Partial<SP>, string][] = [
    [bn ? "মোট" : "Total", k.total, { st: "all" }, "#64748b"],
    [bn ? `${C.photoLabel.bn} আছে` : `With ${C.photoLabel.en.toLowerCase()}`, k.img, { img: sp.img === "yes" ? "" : "yes" }, "#2563eb"],
    [bn ? "পরিচিতি আছে" : "With bio", k.bio, { bio: sp.bio === "yes" ? "" : "yes" }, "#0891b2"],
    [bn ? "⭐ জনপ্রিয়" : "⭐ Popular", k.pop, { pop: sp.pop === "1" ? "" : "1" }, "#d97706"],
    [bn ? "কোনো বই নেই" : "No books", k.unused, { use: sp.use === "unused" ? "" : "unused" }, "#94a3b8"],
    [bn ? "⚠ সম্ভাব্য ডুপ্লিকেট" : "⚠ Possible duplicates", k.dup, { dup: sp.dup === "1" ? "" : "1" }, "#dc2626"],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full" style={{ background: C.color }} />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? C.title.bn : C.title.en}</h1>
          <p className="text-xs text-gray-500">
            {k.active.toLocaleString("en-IN")} {bn ? "সক্রিয়" : "active"} · {k.books.toLocaleString("en-IN")} {bn ? "বই" : "books"}
          </p>
        </div>
        {canAdd && (
          <Link href={`/catalog/${kind}/new`} className="btn-primary ml-auto" style={{ background: C.color, borderColor: C.color }}>
            ＋ {bn ? `নতুন ${C.one.bn}` : `New ${C.one.en.toLowerCase()}`}
          </Link>
        )}
      </div>
      <Flash ok={sp.ok === "deleted" ? (bn ? "মুছে ফেলা হয়েছে" : "Deleted") : undefined} />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map(([l, v, o, c]) => (
          <Link key={l} href={link(o)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 hover:border-gray-300" style={{ borderLeft: `3px solid ${c}` }}>
            <div className="text-[11px] text-gray-500">{l}</div>
            <div className="text-xl leading-tight font-bold tabular-nums" style={{ color: c }}>
              {v.toLocaleString("en-IN")}
            </div>
          </Link>
        ))}
      </div>

      <form method="get" className="card space-y-2 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[260px] flex-1">
            <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
            <input name="q" defaultValue={q} className="input" placeholder={bn ? "নাম, ছোট নাম, বিকল্প বানান, slug বা ID…" : "Name, short name, alt spelling, slug or ID…"} />
          </div>
          <div>
            <label className="label">{bn ? "সাজানো" : "Sort"}</label>
            <select name="sort" defaultValue={sp.sort ?? ""} className="input">
              <option value="">{bn ? "নাম অনুযায়ী" : "By name"}</option>
              <option value="books">{bn ? "বেশি বই আগে" : "Most books"}</option>
              <option value="new">{bn ? "নতুন আগে" : "Newest"}</option>
            </select>
          </div>
          {(["img", "bio", "pop", "use", "dup", "st"] as const).map((key) => sp[key] && <input key={key} type="hidden" name={key} value={sp[key]} />)}
          <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
          {Object.values({ ...sp, page: undefined, ok: undefined }).some(Boolean) && (
            <Link href={`/catalog/${kind}`} className="btn-outline">
              {bn ? "রিসেট" : "Reset"}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={link({ img: sp.img === "yes" ? "" : "yes" })} className={chip(sp.img === "yes")}>
            🖼 {bn ? `${C.photoLabel.bn} আছে` : `Has ${C.photoLabel.en.toLowerCase()}`}
          </Link>
          <Link href={link({ img: sp.img === "no" ? "" : "no" })} className={chip(sp.img === "no")}>
            {bn ? `${C.photoLabel.bn} নেই` : `No ${C.photoLabel.en.toLowerCase()}`}
          </Link>
          <span className="mx-1 text-gray-300">|</span>
          <Link href={link({ bio: sp.bio === "yes" ? "" : "yes" })} className={chip(sp.bio === "yes")}>
            📝 {bn ? "পরিচিতি আছে" : "Has bio"}
          </Link>
          <Link href={link({ bio: sp.bio === "no" ? "" : "no" })} className={chip(sp.bio === "no")}>
            {bn ? "পরিচিতি নেই" : "No bio"}
          </Link>
          <span className="mx-1 text-gray-300">|</span>
          <Link href={link({ use: sp.use === "used" ? "" : "used" })} className={chip(sp.use === "used")}>
            📚 {bn ? "বই আছে" : "Has books"}
          </Link>
          <Link href={link({ use: sp.use === "unused" ? "" : "unused" })} className={chip(sp.use === "unused")}>
            {bn ? "বই নেই" : "No books"}
          </Link>
          <span className="mx-1 text-gray-300">|</span>
          <Link href={link({ st: sp.st === "inactive" ? "" : "inactive" })} className={chip(sp.st === "inactive")}>
            {bn ? "নিষ্ক্রিয়" : "Inactive"}
          </Link>
          <Link href={link({ st: sp.st === "all" ? "" : "all" })} className={chip(sp.st === "all")}>
            {bn ? "সব (নিষ্ক্রিয়সহ)" : "All incl. inactive"}
          </Link>
        </div>
      </form>

      {sp.dup === "1" && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {bn
            ? "একই রকম নাম পাশাপাশি দেখানো হচ্ছে। ভুল বানানেরটা খুলে \"মিলিয়ে দিন\" চাপলে তার সব বই সঠিকটার নামে চলে যাবে।"
            : "Similar names are listed together. Open the wrong one and merge it into the correct one."}
        </p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 [&_th]:px-3 [&_th]:py-2.5">
              <th className="w-14">ID</th>
              <th>{bn ? "নাম" : "Name"}</th>
              <th>{bn ? "ছোট নাম · slug" : "Short name · slug"}</th>
              <th className="text-right">{bn ? "বই" : "Books"}</th>
              <th className="text-center">{bn ? "তথ্য" : "Info"}</th>
              <th className="no-print text-right">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="py-12 text-center text-gray-500">
                  {bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}
                </td>
              </tr>
            )}
            {list.map((r) => {
              const display = r.name_bn || r.name;
              const total = r.books + r.as_translator + r.as_editor;
              const alts = (r.alt_names ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
              return (
                <tr key={r.id} className={`${r.active ? "" : "opacity-60"} ${r.dup ? "bg-red-50/40" : ""} hover:bg-blue-50/40`}>
                  <td className="text-gray-400 tabular-nums">{r.id}</td>
                  <td>
                    <div className="flex items-center gap-3">
                      {r.img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.img} alt="" className={`h-11 w-11 shrink-0 border border-gray-200 object-cover ${kind === "authors" ? "rounded-full" : "rounded-lg bg-white object-contain"}`} />
                      ) : (
                        <span
                          className={`flex h-11 w-11 shrink-0 items-center justify-center text-base font-bold text-white ${kind === "authors" ? "rounded-full" : "rounded-lg"}`}
                          style={{ background: C.color, opacity: 0.75 }}
                        >
                          {display.trim().charAt(0)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <Link href={`/catalog/${kind}/${r.id}`} className="font-semibold text-gray-900 hover:text-brand hover:underline">
                          {display}
                        </Link>
                        {r.is_popular && <span className="ml-1" title={bn ? "জনপ্রিয়" : "Popular"}>⭐</span>}
                        {!r.active && <span className="ml-1 rounded bg-gray-200 px-1 text-[10px] text-gray-600">{bn ? "নিষ্ক্রিয়" : "inactive"}</span>}
                        {r.dup > 0 && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-700">{bn ? `একই রকম আরও ${r.dup}টি` : `${r.dup} similar`}</span>}
                        {r.name_bn && r.name !== r.name_bn && <div className="truncate text-xs text-gray-500">{r.name}</div>}
                        {alts.length > 0 && (
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {alts.slice(0, 4).map((a) => (
                              <span key={a} className="rounded bg-gray-100 px-1.5 text-[11px] text-gray-600">
                                {a}
                              </span>
                            ))}
                            {alts.length > 4 && <span className="text-[11px] text-gray-400">+{alts.length - 4}</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div>{r.short_name || <span className="text-gray-300">—</span>}</div>
                    {r.slug && <code className="text-[11px] text-gray-500">{r.slug}</code>}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {total > 0 ? (
                      <Link href={`/items?${C.itemsParam}=${r.id}`} className="font-semibold text-brand tabular-nums hover:underline" title={bn ? "বইগুলো দেখুন" : "See books"}>
                        📚 {r.books.toLocaleString("en-IN")}
                      </Link>
                    ) : (
                      <span className="text-gray-300">0</span>
                    )}
                    {(r.as_translator > 0 || r.as_editor > 0) && (
                      <div className="text-[11px] text-gray-500">
                        {r.as_translator > 0 && `${bn ? "অনুবাদ" : "transl."} ${r.as_translator}`}
                        {r.as_translator > 0 && r.as_editor > 0 && " · "}
                        {r.as_editor > 0 && `${bn ? "সম্পাদনা" : "ed."} ${r.as_editor}`}
                      </div>
                    )}
                  </td>
                  <td className="text-center whitespace-nowrap">
                    <span title={bn ? C.photoLabel.bn : C.photoLabel.en} className={r.img ? "" : "opacity-20 grayscale"}>
                      🖼
                    </span>{" "}
                    <span title={bn ? "পরিচিতি" : "Bio"} className={r.bio_len ? "" : "opacity-20 grayscale"}>
                      📝
                    </span>
                  </td>
                  <td className="no-print text-right whitespace-nowrap">
                    {canEdit && (
                      <Link href={`/catalog/${kind}/${r.id}`} className="text-brand hover:underline">
                        ✏️ {bn ? "এডিট" : "Edit"}
                      </Link>
                    )}
                    {canDel && total === 0 && (
                      <form action={deleteCat.bind(null, kind, r.id)} className="ml-3 inline">
                        <ConfirmButton message={bn ? `"${display}" মুছে ফেলবেন?` : `Delete "${display}"?`} className="text-red-600 hover:underline">
                          🗑 {bn ? "ডিলিট" : "Delete"}
                        </ConfirmButton>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        {page > 1 ? (
          <Link className="btn-outline" href={link({ page: String(page - 1) })}>
            ← {bn ? "আগের" : "Previous"}
          </Link>
        ) : (
          <span />
        )}
        {(hasNext || page > 1) && <span className="text-xs text-gray-500">{bn ? `পাতা ${page}` : `Page ${page}`}</span>}
        {hasNext ? (
          <Link className="btn-outline" href={link({ page: String(page + 1) })}>
            {bn ? "পরের" : "Next"} →
          </Link>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
