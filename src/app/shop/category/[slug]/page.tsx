import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catIndex, shopBase, shopSections } from "@/lib/shop";
import { webBanners } from "@/lib/web-home";
import { Crumb } from "../../_c/Header";
import { Listing, type SP } from "../../_c/Listing";
import { PageShare } from "../../_c/PageShare";
import { Section } from "../../_c/Section";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

async function load(slug: string) {
  const idx = await catIndex();
  const c = idx.bySlug.get(decodeURIComponent(slug).toLowerCase()) ?? idx.byId.get(Number(slug));
  return c ? { idx, c } : null;
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const x = await load((await params).slug);
  if (!x) return {};
  return { title: x.c.seoTitle || x.c.name, description: x.c.seoDescription || x.c.description || undefined };
}

/** ক্যাটাগরি পাতা: নাম + সাব-ক্যাটাগরি, উপরে ব্যানার/সেকশন, তারপর সব বই ফিল্টারসহ */
export default async function CategoryPage({ params, searchParams }: P) {
  const [{ slug }, sp, base] = await Promise.all([params, searchParams, shopBase()]);
  const x = await load(slug);
  if (!x) notFound();
  const { idx, c } = x;
  const chain = idx.chain(c.id);
  const subs = idx.kids(c.id);
  const cfg = idx.config(c.id);
  const filt = cfg.fields.filter((f) => f.filterable && f.type !== "boolean" && f.type !== "date");
  const isBook = cfg.builtin.includes("author") || cfg.builtin.includes("publisher");
  const [banners, secs] = await Promise.all([webBanners("category", c.id, 5), shopSections("category", c.id)]);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ...chain.map((k, i): [string, string | null] => [k.name, i < chain.length - 1 ? `/category/${k.slug}` : null])]} />
      <div className="shero">
        <div className="sc">
          <h1>{c.name}</h1>
          {c.description && <p className="cdesc">{c.description}</p>}
          <PageShare title={c.name} />
          {subs.length > 0 && (
            <div className="subs">
              {subs.map((k) => (
                <Link key={k.id} href={`${base}/category/${k.slug}`}>
                  {k.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      {banners.length > 0 && (
        <div className="sc" style={{ paddingTop: 14 }}>
          {banners.map((b) => {
            const href = b.link ? (b.link.startsWith("/") ? base + b.link : b.link) : undefined;
            const img = b.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.image} alt={b.title} className="heroimg" />
            ) : (
              <div className="hero" style={{ minHeight: 120, background: b.bgColor || "var(--pr)" }}>
                <div>
                  {b.tag && <span className="tagx">{b.tag}</span>}
                  <h3>{b.title}</h3>
                  {b.subtitle && <p>{b.subtitle}</p>}
                </div>
              </div>
            );
            return (
              <div key={b.id} className="herowrap" style={{ marginBottom: 10 }}>
                {href ? <a href={href}>{img}</a> : img}
              </div>
            );
          })}
        </div>
      )}
      {secs.map((s, i) => (
        <Section key={s.id} s={s} base={base} alt={i % 2 === 0} />
      ))}
      <Listing
        base={base}
        path={`/category/${c.slug}`}
        sp={sp}
        query={{ source: "category", categoryId: c.id }}
        facets={{ subOf: subs.length ? c.id : null, categories: subs.length > 0, authors: isBook, publishers: true, attrKeys: filt.map((f) => f.key) }}
        attrLabels={Object.fromEntries(filt.map((f) => [f.key, f.labelBn]))}
        catTitle="সাব-ক্যাটাগরি"
        noun={isBook ? "বই" : "পণ্য"}
      />
    </>
  );
}
