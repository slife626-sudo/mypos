"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import type { LookInside } from "@/lib/look-inside";
import { LookModal, useModal } from "./LookInside";

type Slide = { kind: "img"; src: string } | { kind: "video"; id: string };

/**
 * বইয়ের পাতার বাম দিক: "একটু পড়ে দেখুন" ফিতা, প্রচ্ছদ, নিচে গ্যালারি (৫টি ছবি + ভিডিও)।
 * প্রচ্ছদ বা ফিতায় ক্লিক → বইয়ের পাতা; গ্যালারিতে ক্লিক → বড় করে ছবি / ভিডিও চলে।
 */
export function ProductMedia({
  cover,
  look,
  title,
  image,
  gallery,
  video,
}: {
  cover: ReactNode;
  look: LookInside;
  title: string;
  image: string | null;
  gallery: string[];
  video: string | null;
}) {
  const [warm, setWarm] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const slides: Slide[] = [...gallery.map((src) => ({ kind: "img" as const, src })), ...(video ? [{ kind: "video" as const, id: video }] : [])];
  // প্রচ্ছদ ক্লিক: পড়ার পাতা থাকলে সেটা, না থাকলে প্রচ্ছদের বড় ছবি
  const all: Slide[] = look || !image ? slides : [{ kind: "img", src: image }, ...slides];
  const off = look || !image ? 0 : 1;

  const openLook = () => {
    setWarm(true);
    setLookOpen(true);
  };
  const preload = () => look && setWarm(true);
  const closeLook = useCallback(() => setLookOpen(false), []);
  const closeBox = useCallback(() => setAt(null), []);
  const step = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + all.length) % all.length)), [all.length]);
  const keys = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    },
    [step],
  );
  useModal(at !== null, closeBox, keys);
  const scroll = (d: number) => strip.current?.scrollBy({ left: d * strip.current.clientWidth * 0.8, behavior: "smooth" });
  const cur = at !== null ? all[at] : null;

  return (
    <div className="pdi">
      {/* ফিতা আর প্রচ্ছদ একই চওড়া — ফিতা কখনো বইয়ের বাইরে যায় না */}
      <div className="pdw">
      {look && (
        <button type="button" className="lkrib" onClick={openLook} onPointerEnter={preload} onTouchStart={preload} onFocus={preload}>
          <span className="ln" />
          <span className="pill">
            <i className="bi bi-book-half" /> একটু পড়ে দেখুন
          </span>
          <span className="ar" />
        </button>
      )}
      <div
        className={`pdc ${look || image ? "clk" : ""}`}
        role={look || image ? "button" : undefined}
        tabIndex={look || image ? 0 : undefined}
        title={look ? "একটু পড়ে দেখুন" : image ? "বড় করে দেখুন" : undefined}
        onPointerEnter={preload}
        onTouchStart={preload}
        onClick={() => (look ? openLook() : image ? setAt(0) : undefined)}
        onKeyDown={(e) => e.key === "Enter" && (look ? openLook() : image && setAt(0))}
      >
        {cover}
        {look && (
          <span className="lkhint">
            <i className="bi bi-zoom-in" /> ভেতরে দেখুন
          </span>
        )}
      </div>
      </div>

      {slides.length > 0 && (
        <div className="pgal">
          {slides.length > 4 && (
            <button type="button" className="pga l" onClick={() => scroll(-1)} aria-label="বামে">
              <i className="bi bi-chevron-left" />
            </button>
          )}
          <div className="pgs" ref={strip}>
            {slides.map((x, i) => (
              <button type="button" key={i} className={`pgt ${x.kind}`} onClick={() => setAt(i + off)} aria-label={x.kind === "video" ? "ভিডিও দেখুন" : `ছবি ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.kind === "img" ? x.src : `https://i.ytimg.com/vi/${x.id}/mqdefault.jpg`} alt="" loading="lazy" />
                {x.kind === "video" && (
                  <span className="play">
                    <i className="bi bi-play-fill" />
                  </span>
                )}
              </button>
            ))}
          </div>
          {slides.length > 4 && (
            <button type="button" className="pga r" onClick={() => scroll(1)} aria-label="ডানে">
              <i className="bi bi-chevron-right" />
            </button>
          )}
        </div>
      )}

      {look && (warm || lookOpen) && <LookModal look={look} title={title} image={image} open={lookOpen} onClose={closeLook} />}

      {cur && at !== null && (
        <div className="lbx" role="dialog" aria-modal="true" aria-label={title} onClick={closeBox}>
          <button type="button" className="lbc" onClick={closeBox} aria-label="বন্ধ করুন">
            <i className="bi bi-x-lg" />
          </button>
          {all.length > 1 && (
            <>
              <button
                type="button"
                className="lbn l"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                aria-label="আগের"
              >
                <i className="bi bi-chevron-left" />
              </button>
              <button
                type="button"
                className="lbn r"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                aria-label="পরের"
              >
                <i className="bi bi-chevron-right" />
              </button>
            </>
          )}
          <div className="lbi" onClick={(e) => e.stopPropagation()}>
            {cur.kind === "img" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cur.src} alt={title} />
            ) : (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${cur.id}?autoplay=1&rel=0&modestbranding=1`}
                title={title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            )}
          </div>
          {all.length > 1 && (
            <div className="lbd">
              {all.map((x, i) => (
                <span key={i} className={i === at ? "on" : ""}>
                  {x.kind === "video" ? "▶" : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
