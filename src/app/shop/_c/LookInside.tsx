"use client";

import { useEffect, useState } from "react";
import type { LookInside as L } from "@/lib/look-inside";

/** "একটু পড়ে দেখুন" — বইয়ের পাতার ভেতরেই বড় জানালায় খোলে (PDF বা Google Drive) */
export function LookInside({ look, title, image }: { look: NonNullable<L>; title: string; image: string | null }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    const ov = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = ov;
    };
  }, [open]);
  const src = look.kind === "pdf" ? `${look.src}#toolbar=0&navpanes=0&view=FitH` : look.src;
  return (
    <>
      <button
        type="button"
        className="peek"
        onClick={() => {
          setLoaded(false);
          setOpen(true);
        }}
      >
        <i className="bi bi-book-half" /> একটু পড়ে দেখুন <i className="bi bi-arrow-down-right" />
      </button>
      {open && (
        <div className="lkw" role="dialog" aria-modal="true" aria-label={`${title} — একটু পড়ে দেখুন`} onClick={() => setOpen(false)}>
          <div className="lkb" onClick={(e) => e.stopPropagation()}>
            <div className="lkh">
              {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" />
              )}
              <div>
                <small>একটু পড়ে দেখুন</small>
                <b>{title}</b>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="বন্ধ করুন">
                <i className="bi bi-x-lg" />
              </button>
            </div>
            <div className="lkf">
              {!loaded && (
                <div className="lkl">
                  <span />
                  বইয়ের পাতা খুলছে…
                </div>
              )}
              <iframe src={src} title={title} allow="autoplay" onLoad={() => setLoaded(true)} />
              {/* Drive-এর "নতুন উইন্ডোতে খুলুন" বোতাম ঢেকে রাখা — পাঠক ওয়েবসাইটেই থাকবে */}
              {look.kind === "drive" && <div className="lkc" />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
