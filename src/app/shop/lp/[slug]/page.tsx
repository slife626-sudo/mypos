import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { landingById, landingData, livePage } from "@/lib/landing";
import { mainItem } from "@/lib/landing-shared";
import { shopBase } from "@/lib/shop";
import { LandingView } from "../../_lp/Render";
import { LpLive, LpPixel } from "../../_lp/widgets";
import { lpFonts } from "../../_lp/fonts";
import "../../_lp/lp.css";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ draft?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await livePage((await params).slug.toLowerCase());
  if (!p) return { robots: { index: false, follow: false } };
  const o = p.doc.opts;
  const title = String(o.seoTitle || "") || p.title;
  const description = String(o.seoDesc || "") || undefined;
  return {
    title,
    description,
    openGraph: { title, description, images: o.seoImg ? [String(o.seoImg)] : undefined },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** ERP-তে লগইন থাকলে ?draft=1 দিয়ে পাবলিশ না করা পেইজও দেখা যায় */
async function draftPage(slug: string) {
  const user = await getCurrentUser();
  if (!user?.perms.has("item-categories.view")) return null;
  const r = await db.execute(sql`select id from web_landing_pages where slug = ${slug} limit 1`);
  const id = Number((r.rows[0] as { id: number } | undefined)?.id);
  const p = id ? await landingById(id) : null;
  return p ? { id: p.id, title: p.title, doc: p.doc, data: await landingData(p.doc) } : null;
}

/** ল্যান্ডিং পেইজ — ERP › ক্যাটাগরি › 🚀 ল্যান্ডিং পেইজ থেকে বানানো */
export default async function LandingPage({ params, searchParams }: P) {
  const [{ slug: raw }, sp, base] = await Promise.all([params, searchParams, shopBase()]);
  const slug = raw.toLowerCase();
  const draft = sp.draft === "1";
  const p = draft ? await draftPage(slug) : await livePage(slug);
  if (!p) notFound();
  const main = mainItem(p.doc);
  const b = main ? p.data.products[main] : undefined;
  return (
    <div className={lpFonts}>
      <LandingView doc={p.doc} data={p.data} base={base} slug={slug} />
      <LpLive slug={slug} count={!draft} />
      {/* ড্রাফট দেখার সময় Facebook-এ কিছু যায় না */}
      {!draft && <LpPixel id={String(p.doc.opts.pixel || "") || p.data.site.pixel || ""} view={b ? { id: b.id, name: b.name, price: b.price } : null} />}
    </div>
  );
}
