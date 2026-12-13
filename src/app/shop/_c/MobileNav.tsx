"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cartCount, readCart } from "./cart";

/**
 * মোবাইলে অ্যাপের মতো নিচের বার (কম্পিউটারে লুকানো — CSS-এ শুধু ছোট পর্দায় দেখায়)
 * হোম · বিষয় · অফার · কার্ট · কল/উইশলিস্ট — সাথে ভাসমান WhatsApp বাটন
 */
export function MobileNav({ base, hotline, whatsapp }: { base: string; hotline: string; whatsapp: string }) {
  const path = usePathname() || "/";
  const [n, setN] = useState(0);
  useEffect(() => {
    const up = () => setN(cartCount(readCart()));
    up();
    window.addEventListener("shop-cart", up);
    window.addEventListener("storage", up);
    return () => {
      window.removeEventListener("shop-cart", up);
      window.removeEventListener("storage", up);
    };
  }, []);
  // ERP-র প্রিভিউতে পাথের আগে /shop থাকে
  const rel = path.startsWith("/shop") ? path.slice(5) || "/" : path;
  const H = (p: string) => `${base}${p}` || "/";
  const on = (...ps: string[]) => (ps.some((p) => (p === "/" ? rel === "/" : rel === p || rel.startsWith(p + "/"))) ? "on" : "");
  const tel = hotline.replace(/[^\d+]/g, "");
  const wa = whatsapp.replace(/\D/g, "");

  return (
    <>
      {wa && (
        <a className="mwa" href={`https://wa.me/${wa}`} target="_blank" rel="noopener" aria-label="WhatsApp-এ কথা বলুন">
          <i className="bi bi-whatsapp" />
        </a>
      )}
      <nav className="mnav" aria-label="মোবাইল মেনু">
        <Link href={H("/")} className={on("/")}>
          <i className="bi bi-house-door" />
          <span>হোম</span>
        </Link>
        <Link href={H("/categories")} className={on("/categories", "/category")}>
          <i className="bi bi-grid" />
          <span>বিষয়</span>
        </Link>
        <Link href={H("/offers")} className={`${on("/offers", "/offer")} mof`}>
          <i className="bi bi-fire" />
          <span>অফার</span>
        </Link>
        <Link href={H("/cart")} className={on("/cart", "/checkout")}>
          <i className="bi bi-cart3" />
          {n > 0 && <b>{n > 99 ? "99+" : n}</b>}
          <span>কার্ট</span>
        </Link>
        {tel ? (
          <a href={`tel:${tel}`}>
            <i className="bi bi-telephone" />
            <span>কল</span>
          </a>
        ) : (
          <Link href={H("/wishlist")} className={on("/wishlist")}>
            <i className="bi bi-heart" />
            <span>উইশলিস্ট</span>
          </Link>
        )}
      </nav>
    </>
  );
}
