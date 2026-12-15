import Link from "next/link";
import type { ShopCat, SiteSettings } from "@/lib/shop";
import { SearchBox } from "./SearchBox";
import { CartBadge } from "./CartBadge";
import { WishBadge } from "./Wish";

/** দোকানের হেডার: হটলাইন, লোগো, খোঁজ, কার্ট, মেনু ("বিষয়" — মেনুতে টিক দেওয়া ক্যাটাগরি) */
export function Header({ site, base, menu, q = "" }: { site: SiteSettings; base: string; menu: ShopCat[]; q?: string }) {
  const H = (p: string) => `${base}${p}` || "/";
  return (
    <header className="shead">
      {site.hotline && (
        <div className="hot">
          <div className="sc">
            <i className="bi bi-telephone-fill" /> হটলাইন: <a href={`tel:${site.hotline.replace(/[^\d+]/g, "")}`}>{site.hotline}</a>
          </div>
        </div>
      )}
      <div className="sc hm">
        <Link className="logo" href={H("/")}>
          {site.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={site.logoUrl} alt={site.name} style={{ height: 44, width: "auto" }} />
          ) : (
            <span className="lm">{site.shortName.trim()[0] ?? "ও"}</span>
          )}
          <span className="lt">{site.name}</span>
        </Link>
        <SearchBox base={base} q0={q ?? ""} />
        <div className="hact">
          <WishBadge href={H("/wishlist")} />
          <CartBadge href={H("/cart")} />
        </div>
      </div>
      <nav className="nav">
        <div className="sc">
          <Link className="nl" href={H("/")}>
            <i className="bi bi-house-door-fill" />
            হোম
          </Link>
          <Link className="nl" href={H("/search")}>
            <i className="bi bi-book" />
            বই
          </Link>
          <div className="dd">
            <Link className="nl" href={H("/categories")}>
              <i className="bi bi-grid-fill" />
              বিষয় <i className="bi bi-chevron-down" style={{ fontSize: 11 }} />
            </Link>
            {menu.length > 0 && (
              <div className="ddm">
                {menu.map((c) => (
                  <Link key={c.id} href={H(`/category/${c.slug}`)}>
                    {c.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <Link className="nl" href={H("/authors")}>
            <i className="bi bi-person-badge-fill" />
            লেখক
          </Link>
          <Link className="nl" href={H("/publishers")}>
            <i className="bi bi-building" />
            প্রকাশক
          </Link>
          <Link className="nl hot2" href={H("/offers")}>
            <i className="bi bi-fire" />
            আজকের অফার
          </Link>
          <Link className="nl" href={H("/preorder")}>
            <i className="bi bi-calendar-event-fill" />
            প্রি-অর্ডার
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function Footer({ site, base, erp = "" }: { site: SiteSettings; base: string; erp?: string }) {
  return (
    <footer className="ft2">
      <div className="sc">
        <div>
          <b>{site.name}</b>
          <p style={{ marginTop: 6 }}>{site.footerAbout || site.tagline}</p>
          {site.address && <p style={{ marginTop: 6, fontSize: 14 }}>{site.address}</p>}
        </div>
        <div>
          {site.footerLinks.map((l) => (
            <a key={l.url + l.label} href={l.url.startsWith("/") ? base + l.url : l.url}>
              {l.label}
            </a>
          ))}
        </div>
        <div>
          <b>যোগাযোগ</b>
          <p style={{ marginTop: 8 }}>
            {site.facebook && (
              <a href={site.facebook} target="_blank" rel="noopener" aria-label="Facebook" style={{ display: "inline" }}>
                <i className="bi bi-facebook" />
              </a>
            )}
            {site.whatsapp && (
              <a href={`https://wa.me/${site.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener" aria-label="WhatsApp" style={{ display: "inline" }}>
                <i className="bi bi-whatsapp" />
              </a>
            )}
            {site.youtube && (
              <a href={site.youtube} target="_blank" rel="noopener" aria-label="YouTube" style={{ display: "inline" }}>
                <i className="bi bi-youtube" />
              </a>
            )}
          </p>
          {site.hotline && <p style={{ fontSize: 14 }}>হটলাইন: {site.hotline}</p>}
          {site.email && <p style={{ fontSize: 14 }}>{site.email}</p>}
        </div>
      </div>
      <span className="cr">
        © {new Date().getFullYear()} {site.name}। সর্বস্বত্ব সংরক্ষিত।
        {erp && (
          <a className="erpl" href={erp} rel="nofollow" title="প্রতিষ্ঠানের কর্মীদের জন্য — ERP">
            <i className="bi bi-shield-lock" /> স্টাফ লগইন
          </a>
        )}
      </span>
    </footer>
  );
}

export function Crumb({ base, items }: { base: string; items: [string, string | null][] }) {
  return (
    <nav className="bc" aria-label="breadcrumb">
      <div className="sc">
        {items.map(([t, href], i) => (
          <span key={i}>
            {i > 0 && <span className="sep">/</span>}
            {href !== null ? (
              <Link href={`${base}${href}` || "/"}>
                {i === 0 && <i className="bi bi-house" />} {t}
              </Link>
            ) : (
              <span>{t}</span>
            )}
          </span>
        ))}
      </div>
    </nav>
  );
}
