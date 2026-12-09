"use client";

import { useEffect, useState } from "react";
import type { WebBanner } from "@/lib/web-home";

/** হোমপেইজের ব্যানার স্লাইডার — ৬ সেকেন্ড পরপর বদলায় */
export function Hero({ banners, base }: { banners: WebBanner[]; base: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (banners.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % banners.length), 6000);
    return () => clearInterval(t);
  }, [banners.length]);
  if (!banners.length) return null;
  const b = banners[i % banners.length];
  const href = b.link ? (b.link.startsWith("/") ? base + b.link : b.link) : null;
  const inner = b.image ? (
    <picture>
      {b.mobileImage && <source media="(max-width: 640px)" srcSet={b.mobileImage} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={b.image} alt={b.title} className="heroimg" />
    </picture>
  ) : (
    <div className="hero" style={{ background: `linear-gradient(135deg, ${b.bgColor || "#134621"}, ${b.bgColor || "#134621"}cc 60%, ${b.bgColor || "#2E8B4A"}99)` }}>
      <div>
        {b.tag && <span className="tagx">{b.tag}</span>}
        <h3>{b.title}</h3>
        {b.subtitle && <p>{b.subtitle}</p>}
        {href && (
          <span className="hbtn">
            {b.buttonText || "দেখুন"} <i className="bi bi-arrow-right" />
          </span>
        )}
      </div>
    </div>
  );
  return (
    <div className="sec" style={{ paddingBottom: 6 }}>
      <div className="sc">
        <div className="herowrap">
          {href ? (
            <a href={href} aria-label={b.title}>
              {inner}
            </a>
          ) : (
            inner
          )}
          {banners.length > 1 && (
            <div className="dots">
              {banners.map((x, k) => (
                <button key={x.id} className={k === i % banners.length ? "on" : ""} onClick={() => setI(k)} aria-label={`স্লাইড ${k + 1}`} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
