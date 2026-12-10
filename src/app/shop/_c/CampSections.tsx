import type { CSSProperties } from "react";
import Link from "next/link";
import type { Campaign, CatCol } from "@/lib/web-home";
import type { WebItem } from "@/lib/web-catalog";
import { tk } from "@/lib/shop";
import { BookCard, Cover } from "./BookCard";
import { Countdown } from "./Countdown";
import { Slider } from "./Slider";

export const KIND_ICON: Record<string, string> = { flash: "lightning-charge-fill", freeship: "truck", discount: "tag-fill" };

/** রং থেকে একটু গাঢ়/হালকা — হেডারের গ্রেডিয়েন্টের জন্য */
export function shade(hex: string, k: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return hex;
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** ক্যাম্পেইনের রঙিন হেডার: আইকন, নাম, সময়ের লেবেল, এক লাইনের বর্ণনা, "সবগুলো দেখুন" */
export function CampHead({ c, href, big = false }: { c: Campaign; href?: string | null; big?: boolean }) {
  const st = { "--c1": c.color, "--c2": shade(c.color, 0.25) } as CSSProperties;
  return (
    <div className={`camph ${big ? "big" : ""}`} style={st}>
      <span className="ci">
        <i className={`bi bi-${KIND_ICON[c.kind] ?? "tag-fill"}`} />
      </span>
      <div className="ct">
        <div className="r">
          {big ? <h1>{c.title}</h1> : <h2>{c.title}</h2>}
          <span className="tg">
            <i className="dot" />
            {c.endsAt ? <Countdown endsAt={c.endsAt} prefix="শেষ হতে বাকি " /> : c.kind === "flash" ? "স্টক থাকা পর্যন্ত" : "সীমিত সময়"}
          </span>
        </div>
        {(c.subtitle || c.kind === "freeship") && <p>{c.subtitle || "এই বইগুলোর যেকোনোটি থাকলেই পুরো অর্ডারে ডেলিভারি চার্জ ফ্রি"}</p>}
      </div>
      {href && (
        <Link className="cm" href={href}>
          সবগুলো দেখুন <i className="bi bi-chevron-right" />
        </Link>
      )}
    </div>
  );
}

/** হোমপেইজে ক্যাম্পেইনের সারি */
export function CampStrip({ c, items, base }: { c: Campaign; items: WebItem[]; base: string }) {
  if (!items.length) return null;
  return (
    <div className="sec camps">
      <div className="sc">
        <CampHead c={c} href={`${base}/offer/${c.slug}`} />
        <Slider>
          {items.map((b) => (
            <BookCard key={b.id} b={b} base={base} flash={c.kind === "flash"} />
          ))}
        </Slider>
      </div>
    </div>
  );
}

const COL_INK = ["#8b1a33", "#0f5132", "#1e3a8a", "#7c2d12", "#4c1d95", "#134e4a"];

/** ক্যাটাগরিভিত্তিক সেরা বই — প্রতিটা কলামে ১, ২, ৩… নম্বর দেওয়া তালিকা */
export function RankCols({ title, cols, base, alt }: { title: string; cols: CatCol[]; base: string; alt: boolean }) {
  return (
    <div className={`sec ${alt ? "alt" : ""}`}>
      <div className="sc">
        {title && (
          <div className="shd">
            <div>
              <span className="bar" />
              <h2>{title}</h2>
            </div>
          </div>
        )}
        <Slider cls="rkw">
          {cols.map((c, k) => (
            <div className="rk" key={c.id} style={{ "--rk": COL_INK[k % COL_INK.length] } as CSSProperties}>
              <Link className="rkh" href={`${base}/category/${c.slug ?? c.id}`}>
                <i className="bi bi-award" /> {c.name}
              </Link>
              <ol>
                {c.items.map((b, i) => {
                  const name = b.nameBn || b.name;
                  return (
                    <li key={b.id}>
                      <Link href={`${base}/product/${b.id}`} className="rkc">
                        <span className="rkn">{i + 1}</span>
                        <Cover id={b.id} name={name} image={b.image} />
                      </Link>
                      <div>
                        <Link href={`${base}/product/${b.id}`}>
                          <b>{name}</b>
                        </Link>
                        {b.author && <small>{b.author}</small>}
                        <span className="rkp">
                          {tk(b.price)}
                          {b.discount > 0 && (
                            <>
                              <s>{tk(b.mrp)}</s> <em>({b.discount}% ছাড়ে)</em>
                            </>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <Link className="rkf" href={`${base}/category/${c.slug ?? c.id}`}>
                সব দেখুন <i className="bi bi-chevron-right" />
              </Link>
            </div>
          ))}
        </Slider>
      </div>
    </div>
  );
}

/** ক্যাটাগরিভিত্তিক বই-বাক্স — প্রতিটা বাক্সে ২×২ বই */
export function BoxCols({ title, cols, base }: { title: string; cols: CatCol[]; base: string }) {
  return (
    <div className="sec alt bxs">
      <div className="sc">
        {title && (
          <div className="shd">
            <div>
              <span className="bar" />
              <h2>{title}</h2>
            </div>
          </div>
        )}
        <Slider cls="bxw">
          {cols.map((c) => (
            <div className="bx" key={c.id}>
              <Link className="bxh" href={`${base}/category/${c.slug ?? c.id}`}>
                {c.name}
              </Link>
              <div className="bxg">
                {c.items.slice(0, 4).map((b) => {
                  const name = b.nameBn || b.name;
                  return (
                    <Link key={b.id} href={`${base}/product/${b.id}`} className="bxi">
                      <span className="bxc">
                        {b.discount > 0 && <span className="dbad">{b.discount}%<br />ছাড়</span>}
                        <Cover id={b.id} name={name} image={b.image} />
                      </span>
                      <b>{name}</b>
                      {b.author && <small>{b.author}</small>}
                      <span className="bxp">
                        {tk(b.price)} {b.discount > 0 && <s>{tk(b.mrp)}</s>}
                      </span>
                    </Link>
                  );
                })}
              </div>
              <Link className="bxf" href={`${base}/category/${c.slug ?? c.id}`}>
                সব দেখুন <i className="bi bi-chevron-right" />
              </Link>
            </div>
          ))}
        </Slider>
      </div>
    </div>
  );
}
