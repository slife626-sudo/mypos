import type { CSSProperties } from "react";
import Link from "next/link";
import type { ShopSection } from "@/lib/shop";
import { Avatar, BookCard, SecHead } from "./BookCard";
import { BoxCols, CampStrip, RankCols } from "./CampSections";
import { Hero } from "./Hero";
import { Slider } from "./Slider";

/** একটা সেকশন — ধরন অনুযায়ী: ব্যানার, ভরসার স্ট্রিপ, ক্যাটাগরি গ্রিড, লেখক/প্রকাশনী, বইয়ের সারি */
const BAR: Record<string, string> = { bestseller: "#c8960c", featured: "#198754", authors: "#c8960c", publishers: "#198754" };

export function Section({ s, base, alt }: { s: ShopSection; base: string; alt: boolean }) {
  const d = s.data;
  const more = s.moreUrl ? (s.moreUrl.startsWith("/") ? base + s.moreUrl : s.moreUrl) : null;
  if (d.kind === "banners") return <Hero banners={d.banners ?? []} base={base} />;
  if (d.kind === "trust")
    return (
      <div className="trust">
        <div className="sc">
          {(d.trust ?? []).map((t, i) => (
            <div key={i}>
              <i className={`bi bi-${t.icon || "check-circle"}`} />
              <b>{t.title}</b>
              <small>{t.sub}</small>
            </div>
          ))}
        </div>
      </div>
    );
  if (d.kind === "categories") {
    const cats = d.categories ?? [];
    if (!cats.length) return null;
    return (
      <div className="sec">
        <div className="sc">
          <Slider cls="cg">
            {cats.map((c) => (
              <div className="cgb" key={c.id}>
                <Link className="cgh" href={`${base}/category/${c.slug ?? c.id}`}>
                  {c.name}
                </Link>
                <div className="cgc">
                  {c.children.map((k) => (
                    <Link key={k.id} className="cgi" href={`${base}/category/${k.slug ?? k.id}`} style={{ "--a": "#134621", "--b": "#2E8B4A" } as CSSProperties}>
                      {k.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={k.image} alt="" loading="lazy" />
                      ) : (
                        <i className="bi bi-book" />
                      )}
                      <span>{k.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </Slider>
        </div>
      </div>
    );
  }
  if (d.kind === "people") {
    const pub = s.source === "publishers";
    const ppl = d.people ?? [];
    if (!ppl.length) return null;
    return (
      <div className={`sec ${alt ? "alt" : ""}`}>
        <div className="sc">
          <SecHead title={s.title} href={more} more={pub ? "সকল প্রকাশনী" : "সকল লেখক"} bar={BAR[s.source]} logo={s.logo} />
          <Slider>
            {ppl.map((p) => (
              <div className="au" key={p.id}>
                <Link href={`${base}/${pub ? "publisher" : "author"}/${p.slug}`}>
                  <Avatar name={p.name} image={p.image} square={pub} />
                  <h6>{p.name}</h6>
                </Link>
                <Link className="more" href={`${base}/${pub ? "publisher" : "author"}/${p.slug}`}>
                  বই দেখুন
                </Link>
              </div>
            ))}
          </Slider>
        </div>
      </div>
    );
  }
  if (d.kind === "catcols") {
    const cols = d.cols ?? [];
    if (!cols.length) return null;
    return s.source === "catbox" ? <BoxCols title={s.title} cols={cols} base={base} logo={s.logo} /> : <RankCols title={s.title} cols={cols} base={base} alt={alt} logo={s.logo} />;
  }
  const items = d.items ?? [];
  if (!items.length) return null;
  if (d.camp) return <CampStrip c={d.camp} items={items} base={base} />;
  return (
    <div className={`sec ${alt ? "alt" : ""}`}>
      <div className="sc">
        <SecHead title={s.title} href={more} more={`সকল ${s.title}`} bar={BAR[s.source]} logo={s.logo} />
        <Slider>
          {items.map((b) => (
            <BookCard key={b.id} b={b} base={base} />
          ))}
        </Slider>
      </div>
    </div>
  );
}
