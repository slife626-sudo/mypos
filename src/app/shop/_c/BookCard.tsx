import Link from "next/link";
import type { WebItem } from "@/lib/web-catalog";
import { tk } from "@/lib/shop";
import { AddButtons } from "./AddButtons";
import { WishHeart } from "./Wish";
import { coverStyle } from "./cover";

export { coverStyle };

export function Cover({ id, name, image, className = "pcv" }: { id: number; name: string; image: string | null; className?: string }) {
  if (image)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={image} alt={name} className={`${className} pimg`} loading="lazy" />
    );
  return (
    <span className={className} style={coverStyle(id)}>
      {name}
    </span>
  );
}

/** বইয়ের কার্ড — হোমের সারি, ক্যাটাগরি পাতা, খোঁজ সব জায়গায় একই */
export function BookCard({ b, base, flash = false }: { b: WebItem; base: string; flash?: boolean }) {
  const name = b.nameBn || b.name;
  const href = `${base}/product/${b.id}`;
  const who = [b.author ?? (typeof b.attributes.brand === "string" ? b.attributes.brand : null), b.publisher].filter(Boolean).join(" · ");
  return (
    <div className="pc">
      {b.discount > 0 && (
        <span className="dbad">
          {b.discount}%
          <br />
          ছাড়
        </span>
      )}
      {!b.inStock ? (
        <span className={`so ${b.preorder ? "pre" : b.upcoming ? "upc" : ""}`}>{b.preorder ? "প্রি-অর্ডার" : b.upcoming ? "প্রকাশিতব্য" : "স্টক নেই"}</span>
      ) : (
        b.badge && (
          <span className="cbadge" style={{ background: b.badge.color }}>
            <i className={`bi bi-${b.badge.kind === "flash" ? "lightning-charge-fill" : b.badge.kind === "freeship" ? "truck" : "tag-fill"}`} /> {b.badge.text}
          </span>
        )
      )}
      <div className="pcw">
        <Link href={href} className="pcvl">
          <Cover id={b.id} name={name} image={b.image} />
        </Link>
        {b.bestseller && (
          <span className="bsb">
            <i className="bi bi-fire" /> বেস্ট সেলার
          </span>
        )}
        <WishHeart item={{ id: b.id, name, price: b.price, mrp: b.mrp, image: b.image, author: b.author, variantCount: b.variantCount, inStock: b.inStock, preorder: b.preorder, upcoming: b.upcoming }} />
      </div>
      <div className="pcb">
        <h5>
          <Link href={href}>{name}</Link>
        </h5>
        <p className="who">{who || " "}</p>
        <div className="prc">
          {b.discount > 0 && <s>{tk(b.mrp)}</s>}
          <b>{tk(b.price)}</b>
        </div>
        {flash && b.inStock && b.stock > 0 && b.stock <= 20 && (
          <div className="fstk">
            <span style={{ width: `${Math.max(8, Math.min(100, (b.stock / 20) * 100))}%` }} />
            <small>আর মাত্র {b.stock}টি বাকি</small>
          </div>
        )}
        <AddButtons base={base} b={{ id: b.id, name, price: b.price, mrp: b.mrp, image: b.image, variantCount: b.variantCount, inStock: b.inStock, preorder: b.preorder, upcoming: b.upcoming }} />
      </div>
    </div>
  );
}

export function SecHead({ title, href, more, bar, logo }: { title: string; href?: string | null; more?: string; bar?: string; logo?: string | null }) {
  // লোগো/ছবি দেওয়া থাকলে মাঝখানে: [ছবি] | শিরোনাম
  if (logo)
    return (
      <div className="shc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" loading="lazy" />
        <span className="d" />
        <h2>{title}</h2>
        {href && (
          <Link className="more" href={href}>
            {more ?? "সব দেখুন"} <i className="bi bi-arrow-right" />
          </Link>
        )}
      </div>
    );
  return (
    <div className="shd">
      <div>
        <span className="bar" style={bar ? { background: bar } : undefined} />
        <h2>{title}</h2>
      </div>
      {href && (
        <Link className="more" href={href}>
          {more ?? "সব দেখুন"} <i className="bi bi-arrow-right" />
        </Link>
      )}
    </div>
  );
}

/** লেখক / প্রকাশনীর গোল ছবি (না থাকলে নামের প্রথম অক্ষর) */
export function Avatar({ name, image, square = false }: { name: string; image: string | null; square?: boolean }) {
  const ini = name.replace(/^(শাইখ|শায়খ|ড\.|ডঃ|মাওলানা|মুফতি|সাইয়িদ|আল্লামা)\s*/u, "").trim()[0] ?? "?";
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt={name} className={`av2 ${square ? "sq" : ""}`} style={{ objectFit: square ? "contain" : "cover", background: "#fff" }} loading="lazy" />
  ) : (
    <span className={`av2 ${square ? "sq" : ""}`}>{ini}</span>
  );
}
