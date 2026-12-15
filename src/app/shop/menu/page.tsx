import type { Metadata } from "next";
import Link from "next/link";
import { erpUrl, getSite, shopBase } from "@/lib/shop";
import { MenuQuick, ShareSite } from "../_c/MenuBits";

export const metadata: Metadata = { title: "মেনু", robots: { index: false } };

type Row = { icon: string; label: string; href: string; ext?: boolean };

function Rows({ rows }: { rows: Row[] }) {
  return (
    <>
      {rows.map((r) =>
        r.ext ? (
          <a key={r.href + r.label} className="mnr" href={r.href} target={r.href.startsWith("http") ? "_blank" : undefined} rel="noopener">
            <span className="mni">
              <i className={`bi bi-${r.icon}`} />
            </span>
            <span>{r.label}</span>
            <i className="bi bi-chevron-right mnc" />
          </a>
        ) : (
          <Link key={r.href + r.label} className="mnr" href={r.href}>
            <span className="mni">
              <i className={`bi bi-${r.icon}`} />
            </span>
            <span>{r.label}</span>
            <i className="bi bi-chevron-right mnc" />
          </Link>
        ),
      )}
    </>
  );
}

/** মোবাইলের নিচের বারের "মেনু" — অ্যাপের মতো সব পাতার তালিকা, সাথে স্টাফদের জন্য ERP */
export default async function MenuPage() {
  const [site, base, erp] = await Promise.all([getSite(), shopBase(), erpUrl()]);
  const H = (p: string) => `${base}${p}` || "/";
  const tel = (site.hotline || "").replace(/[^\d+]/g, "");
  const wa = (site.whatsapp || "").replace(/\D/g, "");
  const shop: Row[] = [
    { icon: "book", label: "সব বই", href: H("/search") },
    { icon: "grid", label: "বিষয়", href: H("/categories") },
    { icon: "person", label: "লেখক", href: H("/authors") },
    { icon: "building", label: "প্রকাশনী", href: H("/publishers") },
    { icon: "fire", label: "আজকের অফার", href: H("/offers") },
    { icon: "calendar-event", label: "প্রি-অর্ডার", href: H("/preorder") },
  ];
  const help: Row[] = [
    ...(wa ? [{ icon: "whatsapp", label: "WhatsApp-এ কথা বলুন", href: `https://wa.me/${wa}`, ext: true }] : []),
    ...(tel ? [{ icon: "telephone", label: `কল করুন — ${site.hotline}`, href: `tel:${tel}`, ext: true }] : []),
    ...(site.facebook ? [{ icon: "facebook", label: "ফেসবুক পেজ", href: site.facebook, ext: true }] : []),
    ...(site.youtube ? [{ icon: "youtube", label: "ইউটিউব", href: site.youtube, ext: true }] : []),
    ...site.footerLinks.map((l) => ({ icon: "file-text", label: l.label, href: l.url.startsWith("/") ? base + l.url : l.url, ext: !l.url.startsWith("/") })),
  ];
  return (
    <div className="sc mnu">
      <div className="mnh">
        {site.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={site.logoUrl} alt="" />
        ) : (
          <span className="mnl">{site.name.slice(0, 1)}</span>
        )}
        <div>
          <b>{site.name}</b>
          {site.tagline && <small>{site.tagline}</small>}
        </div>
      </div>
      <MenuQuick base={base} tel={tel} />

      <h3>শপ</h3>
      <div className="mng">
        <Rows rows={shop} />
      </div>

      <h3>তথ্য ও সহায়তা</h3>
      <div className="mng">
        <Rows rows={help} />
        <ShareSite name={site.name} />
      </div>

      {erp && (
        <>
          <h3>প্রতিষ্ঠানের কর্মীদের জন্য</h3>
          <div className="mng">
            <a className="mnr erp" href={erp} rel="nofollow">
              <span className="mni">
                <i className="bi bi-shield-lock" />
              </span>
              <span>
                স্টাফ লগইন — ERP
                <small>বিক্রি, স্টক, হিসাব</small>
              </span>
              <i className="bi bi-box-arrow-up-right mnc" />
            </a>
          </div>
        </>
      )}
      <p className="mnv">{site.name}</p>
    </div>
  );
}
