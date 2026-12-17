import type { Metadata } from "next";
import { safeHtml } from "@/lib/safe-html";
import Link from "next/link";
import { notFound } from "next/navigation";
import { webItems, type WebItem } from "@/lib/web-catalog";
import { catIndex, getProduct, getSite, packageParts, shopBase, tk } from "@/lib/shop";
import { PackageParts } from "../../_c/PackageParts";
import { BookCard, Cover, SecHead } from "../../_c/BookCard";
import { Crumb } from "../../_c/Header";
import { InfoTabs, ProductBuy, type InfoTab } from "../../_c/ProductBuy";
import { Slider } from "../../_c/Slider";
import { Countdown } from "../../_c/Countdown";
import { ProductMedia } from "../../_c/ProductMedia";
import { Reviews, Stars } from "../../_c/Reviews";
import { productReviews } from "@/lib/reviews";
import { KIND_ICON } from "../../_c/CampSections";

type P = { params: Promise<{ id: string }> };

/** লেখা থেকে নিরাপদ HTML: আইটেমের বিবরণ সাধারণ লেখা হলে লাইন ভাঙা রাখি; HTML হলে স্ক্রিপ্ট/ইভেন্ট বাদ দিই */

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await getProduct(Number((await params).id));
  if (!p) return {};
  const desc = [p.author?.name, p.publisher?.name, tk(p.price)].filter(Boolean).join(" · ");
  return { title: p.name, description: desc, openGraph: { title: p.name, description: desc, images: p.image ? [p.image] : undefined } };
}

const ROLE_BN = { author: "লেখক", translator: "অনুবাদক", editor: "সম্পাদক", publisher: "প্রকাশনী" } as const;
const LBL: Record<string, [string, string]> = {
  translator: ["translate", "অনুবাদক"],
  editor: ["pencil", "সম্পাদক"],
  pageCount: ["file-text", "পৃষ্ঠা সংখ্যা"],
  language: ["translate", "ভাষা"],
  binding: ["book", "বাইন্ডিং"],
  country: ["globe", "দেশ"],
  pubYear: ["calendar3", "প্রকাশকাল"],
  weightGm: ["box", "ওজন"],
};

/** বইয়ের পাতা — কোন তথ্য দেখাবে তা ক্যাটাগরির ফিল্ড সেটআপ অনুযায়ী (বই, স্টেশনারী, কাগজ আলাদা) */
export default async function ProductPage({ params }: P) {
  const [{ id }, base, idx, site] = await Promise.all([params, shopBase(), catIndex(), getSite()]);
  const [p, rv] = await Promise.all([getProduct(Number(id)), productReviews(Number(id))]);
  if (!p) notFound();
  // বিষয়: মূল + অতিরিক্ত ক্যাটাগরির মধ্যে সবচেয়ে ভেতরেরটা (যেমন বই › ইসলামী বই › হাদীস)
  const cands = [p.categoryId, ...p.extraCategoryIds].filter((v): v is number => Boolean(v && idx.byId.get(v)));
  const deepest = cands.reduce<number | null>((best, c) => (best === null || idx.chain(c).length > idx.chain(best).length ? c : best), null);
  const cat = deepest ? idx.byId.get(deepest) ?? null : null;
  // অন্য ক্যাটাগরি: কোনোটা যদি আরেকটার উপরের স্তর হয় (যেমন "বই"), সেটা বাদ — শুধু শেষ ধাপগুলো
  const cfg = idx.config(cat?.id ?? null);
  const on = (k: string) => (cfg.builtin as string[]).includes(k);
  const isBook = on("author") || on("publisher");
  const chain = cat ? idx.chain(cat.id) : [];
  const none = Promise.resolve({ items: [] as WebItem[], total: 0 });
  const [rel, more, parts] = await Promise.all([
    cat ? webItems({ source: "category", categoryId: cat.id, excludeIds: [p.id], limit: 3, sortBy: "popularity" }) : none,
    p.publisher ? webItems({ source: "all", publicationId: p.publisher.id, excludeIds: [p.id], limit: 12 }) : none,
    p.isPackage ? packageParts(p.id) : Promise.resolve([]),
  ]);
  // প্যাকেজ হলে ভেতরের বইগুলোর বিষয়ও, এক নাম একবার: নিজেরটা আগে, তারপর যে বিষয়ে বই বেশি
  const freq = new Map<number, number>();
  for (const c of parts.flatMap((x) => [...new Set(x.categoryIds)])) if (idx.byId.get(c)) freq.set(c, (freq.get(c) ?? 0) + 1);
  const topics = [...new Set([...(deepest ? [deepest] : []), ...cands, ...[...freq].sort((a, b) => b[1] - a[1]).map(([c]) => c)])];
  const isAncestor = (a: number) => topics.some((c) => c !== a && idx.chain(c).some((k) => k.id === a));
  const topicCats = topics.filter((c) => !isAncestor(c)).map((c) => idx.byId.get(c)!);

  // প্যাকেজ: বইগুলো আলাদা কিনলে কত, প্যাকেজে কত সাশ্রয়; পৃষ্ঠা না দেওয়া থাকলে বইগুলোর যোগফল
  const partBooks = parts.reduce((a, x) => a + x.qty, 0);
  const partPages = parts.reduce((a, x) => a + (x.pages ?? 0) * x.qty, 0);
  const sepTotal = Math.round(parts.reduce((a, x) => a + x.price * x.qty, 0));

  const specs: [string, string, string][] = [];

  const sv: Record<string, string | null> = {
    pageCount: p.specs.pageCount
      ? `${p.specs.pageCount} পৃষ্ঠা`
      : partPages > 0
        ? `${partPages} পৃষ্ঠা (${partBooks.toLocaleString("bn-BD")}টি বই মিলিয়ে)`
        : null,
    language: p.specs.language,
    binding: p.specs.binding,
    country: p.specs.country,
    pubYear: p.specs.pubYear ? String(p.specs.pubYear) : null,
    weightGm: p.specs.weightGm ? `${p.specs.weightGm} গ্রাম` : null,
  };
  for (const k of ["pageCount", "language", "binding", "country", "pubYear", "weightGm"]) if (on(k) && sv[k]) specs.push([k, sv[k]!, ""]);
  const extra = cfg.fields
    .map((f) => {
      const v = p.attributes[f.key];
      const txt = Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "হ্যাঁ" : "না") : v === null || v === undefined ? "" : String(v);
      return txt ? { label: f.labelBn, value: f.unit ? `${txt} ${f.unit}` : txt } : null;
    })
    .filter((x): x is { label: string; value: string } => x !== null);

  const tabs: InfoTab[] = [
    { key: "intro", label: isBook ? "বইয়ের পরিচিতি" : "পণ্যের বিবরণ", html: safeHtml(p.description) || "<p>বিবরণ শীঘ্রই যোগ হবে।</p>" },
    // বইয়ে যে যে ভূমিকায় নাম বসানো আছে শুধু সেগুলোর ট্যাব; কয়েকজন হলে সবাই
    ...(["author", "translator", "editor", "publisher"] as const)
      .filter((r) => on(r) && p.people[r].length > 0)
      .map((r) => ({
        key: r,
        label: `${ROLE_BN[r]} পরিচিতি`,
        people: p.people[r].map((x) => ({
          name: x.name,
          image: x.image,
          href: `${base}/${r === "publisher" ? "publisher" : "author"}/${x.slug}`,
          // অনুবাদক/সম্পাদকের পাতায় তাঁর সব ভূমিকার বই থাকে
          linkText: r === "publisher" ? "প্রকাশনীর সব বই" : r === "author" ? "লেখকের সব বই" : "তাঁর সব বই",
          html: plain(x.bio) || /<(img|iframe)/i.test(x.bio ?? "") ? safeHtml(x.bio) : "",
        })),
      })),
  ];
  const excerpt = plain(p.description).slice(0, 400);
  const ld = {
    "@context": "https://schema.org",
    "@type": isBook ? "Book" : "Product",
    name: p.name,
    image: p.image ?? undefined,
    ...(isBook && p.author ? { author: { "@type": "Person", name: p.author.name } } : {}),
    ...(p.specs.isbn ? { isbn: p.specs.isbn } : {}),
    offers: { "@type": "Offer", price: p.price, priceCurrency: "BDT", availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
  };

  return (
    <>
      {p.look?.kind === "drive" && <link rel="preconnect" href="https://drive.google.com" />}
      {p.video && <link rel="preconnect" href="https://www.youtube-nocookie.com" />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <Crumb base={base} items={[["বইসমূহ", ""], ...chain.map((k) => [k.name, `/category/${k.slug}`] as [string, string]), [p.name, null]]} />
      <div className="sc">
        <div className="pd">
          <ProductMedia
            look={p.look}
            title={p.name}
            image={p.image}
            gallery={p.gallery}
            video={p.video}
            cover={<Cover id={p.id} name={p.name} image={p.image} />}
          />
          <div className="pdx">
            <h1>{p.name}</h1>
            {p.bestseller && (
              <span className="bsb in">
                <i className="bi bi-fire" /> বেস্ট সেলার
              </span>
            )}
            {rv.count > 0 && (
              <a href="#reviews" className="prate">
                <Stars v={rv.avg} size={14} /> <b>{rv.avg.toFixed(1)}</b> <span>({rv.count}টি রিভিউ)</span>
              </a>
            )}
            {(
              [
                ["author", "person", "লেখক", "author"],
                ["translator", "translate", "অনুবাদক", "author"],
                ["editor", "pencil", "সম্পাদক", "author"],
                ["publisher", "building", "প্রকাশনী", "publisher"],
              ] as const
            ).map(
              ([role, icon, label, path]) =>
                on(role) &&
                p.people[role].length > 0 && (
                  <div className="r1" key={role}>
                    <span className="k">
                      <i className={`bi bi-${icon}`} />
                      {label}:
                    </span>
                    <span className="v">
                      {/* একাধিক হলে কমা দিয়ে */}
                      {p.people[role].map((x, i) => (
                        <span key={x.slug}>
                          {i > 0 && ", "}
                          <Link href={`${base}/${path}/${x.slug}`}>{x.name}</Link>
                        </span>
                      ))}
                    </span>
                  </div>
                ),
            )}
            {topicCats.length > 0 && (
              <div className="r1">
                <span className="k">
                  <i className="bi bi-bookmark" />
                  বিষয়:
                </span>
                <span className="v">
                  {/* শুধু শেষ নাম (হাদীস); একাধিক হলে কমা দিয়ে — পুরো পথ উপরের ঠিকানা-সারিতে */}
                  {topicCats.map((k, i) => (
                    <span key={k.id}>
                      {i > 0 && ", "}
                      <Link href={`${base}/category/${k.slug}`}>{k.name}</Link>
                    </span>
                  ))}
                </span>
              </div>
            )}
            {specs.map(([k, v, href]) => (
              <div className="r1" key={k}>
                <span className="k">
                  <i className={`bi bi-${LBL[k][0]}`} />
                  {LBL[k][1]}:
                </span>
                {href ? (
                  <Link className="v" href={base + href}>
                    {v}
                  </Link>
                ) : (
                  <span className="v">{v}</span>
                )}
              </div>
            ))}
            {extra.map((x) => (
              <div className="r1" key={x.label}>
                <span className="k">
                  <i className="bi bi-tag" />
                  {x.label}:
                </span>
                <span className="v">{x.value}</span>
              </div>
            ))}
            {p.camp && (
              <Link href={`${base}/offer/${p.camp.slug}`} className="pcamp" style={{ background: p.camp.color }}>
                <span>
                  <i className={`bi bi-${KIND_ICON[p.camp.kind] ?? "tag-fill"}`} /> {p.camp.badge}
                  {p.camp.kind === "freeship" && " — এই বই থাকলে পুরো অর্ডারে ডেলিভারি ফ্রি"}
                </span>
                {p.camp.endsAt && <Countdown endsAt={p.camp.endsAt} prefix="শেষ হতে বাকি " />}
              </Link>
            )}
            <ProductBuy
              base={base}
              variantLabel={isBook ? "সংস্করণ / বাঁধাই" : "ধরন / সাইজ"}
              excerpt={excerpt}
              pack={parts.length ? { books: partBooks, separate: sepTotal } : undefined}
              p={{ id: p.id, name: p.name, image: p.image, mrp: p.mrp, price: p.price, discount: p.discount, inStock: p.inStock, preorder: p.preorder, upcoming: p.upcoming, variants: p.variants }}
            />
          </div>
          <div className="rel">
            {rel.items.length > 0 && (
              <>
                <h6>
                  <span>
                    <i className="bi bi-collection" /> সম্পর্কিত {isBook ? "বই" : "পণ্য"}
                  </span>
                  {cat && <Link href={`${base}/category/${cat.slug}`}>সব দেখুন</Link>}
                </h6>
                <div className="rits">
                {rel.items.map((x) => (
                  <div className="rit" key={x.id}>
                    <Link href={`${base}/product/${x.id}`} className="ritc">
                      <Cover id={x.id} name={x.nameBn || x.name} image={x.image} />
                    </Link>
                    <div>
                      <Link href={`${base}/product/${x.id}`}>
                        <b>{x.nameBn || x.name}</b>
                      </Link>
                      {x.author && <small>{x.author}</small>}
                      {x.discount > 0 && (
                        <small>
                          <s>{tk(x.mrp)}</s>
                        </small>
                      )}
                      <span className="pr2">{tk(x.price)}</span>
                    </div>
                  </div>
                ))}
                </div>
              </>
            )}
          </div>
        </div>
        {site.productTrust.length > 0 && (
          <div className="ptrust">
            {site.productTrust.map((t, i) => (
              <div key={i}>
                <span className="ic">
                  <i className={`bi bi-${t.icon}`} />
                </span>
                <div>
                  {t.top && <small>{t.top}</small>}
                  <b>{t.title}</b>
                </div>
              </div>
            ))}
          </div>
        )}
        {parts.length > 0 && <PackageParts parts={parts} base={base} price={p.price} />}
        <InfoTabs tabs={tabs} />
        <Reviews itemId={p.id} data={rv} />
      </div>
      {more.items.length > 0 && (
        <div className="sec alt">
          <div className="sc">
            <SecHead title={isBook ? "একই প্রকাশনীর আরও বই" : "আরও পণ্য"} href={p.publisher ? `${base}/publisher/${p.publisher.slug}` : null} />
            <Slider>
              {more.items.map((b) => (
                <BookCard key={b.id} b={b} base={base} />
              ))}
            </Slider>
          </div>
        </div>
      )}
    </>
  );
}

/** HTML বাদ দিয়ে সাধারণ লেখা (উপরের ছোট পরিচিতির জন্য) */
function plain(s: string | null): string {
  if (!s) return "";
  return s
    .replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

