import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isItemSource } from "@/lib/web-catalog";
import { shopBase } from "@/lib/shop";
import { Crumb } from "../../_c/Header";
import { Listing, type SP } from "../../_c/Listing";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };
type S = { id: number; title_bn: string; source: string; category_id: number | null; include_sub: boolean; sort_by: string; in_stock_only: boolean };

async function load(slug: string) {
  const r = await db.execute(sql`select id, title_bn, source, category_id, include_sub, sort_by, in_stock_only from web_sections where slug = ${decodeURIComponent(slug)} and active limit 1`);
  const s = r.rows[0] as S | undefined;
  return s && isItemSource(s.source) ? s : null;
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const s = await load((await params).slug);
  return s ? { title: s.title_bn } : {};
}

/** একটা সেকশনের সব বই (হোমের "সব দেখুন") — যেমন নতুন বই, প্রি-অর্ডার, হাতে বাছাই */
export default async function SectionPage({ params, searchParams }: P) {
  const [{ slug }, sp, base] = await Promise.all([params, searchParams, shopBase()]);
  const s = await load(slug);
  if (!s) notFound();
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], [s.title_bn, null]]} />
      <div className="shero">
        <div className="sc">
          <h1>{s.title_bn}</h1>
        </div>
      </div>
      <Listing
        base={base}
        path={`/section/${slug}`}
        sp={sp}
        query={{ source: s.source, categoryId: s.category_id, includeSub: s.include_sub, sortBy: s.sort_by === "random" ? "newest" : s.sort_by, inStockOnly: s.in_stock_only, sectionId: s.id }}
        facets={{ categories: true, authors: true, publishers: true }}
      />
    </>
  );
}
