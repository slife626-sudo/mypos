import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { webFacets, webItems, type ItemQuery } from "@/lib/web-catalog";
import { BookCard } from "./BookCard";
import { Filters, SortSelect, type Facet } from "./Filters";

export type SP = Record<string, string | string[] | undefined>;
const all = (sp: SP, k: string) => {
  const v = sp[k];
  return (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean).slice(0, 30);
};
const nums = (sp: SP, k: string) => all(sp, k).map(Number).filter((x) => Number.isInteger(x) && x > 0);
export const one = (sp: SP, k: string) => all(sp, k)[0] ?? "";
const SORTS = ["newest", "popularity", "price_low", "price_high", "name"];
const PER = 24;

/**
 * তালিকার পাতা (ক্যাটাগরি, খোঁজ, লেখক, প্রকাশনী): উপরে সংখ্যা + সাজানো, বামে ফিল্টার, ডানে বই, নিচে পাতা নম্বর।
 * ফিল্টার URL-এ থাকে (?cat=12&au=5&tr=7&ed=8&pu=3&f.size=বড়&min=100&sort=price_low&page=2), তাই লিংক শেয়ার করা যায়।
 */
export async function Listing({
  base,
  path,
  sp,
  query,
  facets: fo,
  attrLabels = {},
  catTitle = "বিষয়বস্তু",
  noun = "বই",
  before,
}: {
  base: string;
  /** এই পাতার ঠিকানা (base ছাড়া), যেমন /category/salat */
  path: string;
  sp: SP;
  query: ItemQuery;
  facets: { subOf?: number | null; categories?: boolean; attrKeys?: string[] };
  attrLabels?: Record<string, string>;
  catTitle?: string;
  noun?: string;
  before?: ReactNode;
}) {
  const page = Math.max(1, Math.min(500, Number(one(sp, "page")) || 1));
  const sort = SORTS.includes(one(sp, "sort")) ? one(sp, "sort") : query.sortBy && (SORTS.includes(query.sortBy) || query.sortBy === "manual") ? query.sortBy : "newest";
  const attrs: Record<string, string[]> = {};
  for (const k of fo.attrKeys ?? []) {
    const v = all(sp, `f.${k}`);
    if (v.length) attrs[k] = v;
  }
  const q: ItemQuery = {
    ...query,
    sortBy: sort,
    categoryIds: nums(sp, "cat"),
    authorIds: nums(sp, "au"),
    translatorIds: nums(sp, "tr"),
    editorIds: nums(sp, "ed"),
    publicationIds: nums(sp, "pu"),
    attrs,
    minPrice: Number(one(sp, "min")) || 0,
    maxPrice: Number(one(sp, "max")) || 0,
    limit: PER,
    offset: (page - 1) * PER,
  };
  const [res, fc] = await Promise.all([webItems(q), webFacets(q, fo)]);
  const facets: Facet[] = [
    ...(fo.attrKeys ?? []).map((k) => ({ key: `f.${k}`, title: attrLabels[k] ?? k, opts: fc.attrs[k] ?? [] })),
    ...(fo.categories ? [{ key: "cat", title: catTitle, opts: fc.categories }] : []),
    { key: "au", title: "লেখক", opts: fc.people.author },
    { key: "tr", title: "অনুবাদক", opts: fc.people.translator },
    { key: "ed", title: "সম্পাদক", opts: fc.people.editor },
    { key: "pu", title: noun === "বই" ? "প্রকাশনী" : "প্রকাশনী / সরবরাহকারী", opts: fc.people.publisher },
  ];
  const pages = Math.ceil(res.total / PER);
  const link = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v ? [v] : []) if (k !== "page") u.append(k, String(x));
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `${base}${path}${s ? `?${s}` : ""}`;
  };
  const near = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((x) => x >= 1 && x <= pages).sort((a, b) => a - b);

  return (
    <>
      <div className="tbar">
        <div className="sc tb2">
          <span>
            <b>{res.total.toLocaleString("en-US")}</b>টি {noun}
          </span>
          <Suspense>
            <SortSelect value={sort} />
          </Suspense>
        </div>
      </div>
      {before}
      <div className="lay">
        <div>
          <Suspense>
            <Filters facets={facets} priceHint={[fc.minPrice, fc.maxPrice]} count={res.total} noun={noun} />
          </Suspense>
        </div>
        <div>
          {res.items.length ? (
            <div className="grid">
              {res.items.map((b) => (
                <BookCard key={b.id} b={b} base={base} />
              ))}
            </div>
          ) : (
            <div className="empty">
              <i className="bi bi-search" style={{ fontSize: 30 }} />
              <p>এই ফিল্টারে কোনো {noun} নেই</p>
            </div>
          )}
          {pages > 1 && (
            <nav className="pager" aria-label="পাতা">
              {page > 1 && <Link href={link(page - 1)}>‹ আগের</Link>}
              {near.map((p, i) => (
                <span key={p}>
                  {i > 0 && p - near[i - 1] > 1 && <span className="gap">…</span>}
                  {p === page ? <b>{p}</b> : <Link href={link(p)}>{p}</Link>}
                </span>
              ))}
              {page < pages && <Link href={link(page + 1)}>পরের ›</Link>}
            </nav>
          )}
        </div>
      </div>
    </>
  );
}
