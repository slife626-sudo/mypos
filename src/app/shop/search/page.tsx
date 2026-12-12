import type { Metadata } from "next";
import { shopBase } from "@/lib/shop";
import { Crumb } from "../_c/Header";
import { Listing, one, type SP } from "../_c/Listing";
import { PageShare } from "../_c/PageShare";

export const metadata: Metadata = { title: "বই খুঁজুন" };

/** সব বই / খোঁজ: ?q=নামাজ — নাম, লেখক, প্রকাশনী, ISBN, কি-ওয়ার্ড মিলিয়ে */
export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [sp, base] = await Promise.all([searchParams, shopBase()]);
  const q = one(sp, "q").slice(0, 100);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], [q ? `"${q}"` : "সব বই", null]]} />
      <div className="shero">
        <div className="sc">
          <h1>{q ? `"${q}" — খোঁজার ফল` : "বই খুঁজুন"}</h1>
          <form className="srch big" action={`${base}/search`} method="get" role="search">
            <input name="q" defaultValue={q} placeholder="বই, লেখক, প্রকাশনী বা বিষয়বস্তু খুঁজুন…" aria-label="খুঁজুন" />
            <button type="submit">
              <i className="bi bi-search" /> খুঁজুন
            </button>
          </form>
          {q && <PageShare title={`"${q}" — খোঁজার ফল`} />}
        </div>
      </div>
      <Listing base={base} path="/search" sp={sp} query={{ source: "all", q }} facets={{ categories: true, authors: true, publishers: true }} />
    </>
  );
}
