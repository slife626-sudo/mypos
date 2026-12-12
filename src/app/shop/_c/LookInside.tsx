"use client";

import { useEffect, useState } from "react";
import type { LookInside as L } from "@/lib/look-inside";

/** পপআপ খোলা থাকলে পেছনের পাতা স্ক্রল বন্ধ, Esc চাপলে বন্ধ */
export function useModal(open: boolean, close: () => void, keys?: (e: KeyboardEvent) => void) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else keys?.(e);
    };
    document.addEventListener("keydown", on);
    const ov = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", on);
      document.body.style.overflow = ov;
    };
  }, [open, close, keys]);
}

/**
 * "একটু পড়ে দেখুন" জানালা — বইয়ের পাতার ভেতরেই (PDF বা Google Drive)।
 * warm = আগেভাগে লুকিয়ে লোড করে রাখা (মাউস রাখলেই) — ক্লিক করলে সাথে সাথে খোলে।
 */
export function LookModal({ look, title, image, open, onClose }: { look: NonNullable<L>; title: string; image: string | null; open: boolean; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  useModal(open, onClose);
  const src = look.kind === "pdf" ? `${look.src}#toolbar=0&navpanes=0&view=FitH` : look.src;
  return (
    <div className={`lkw ${open ? "" : "warm"}`} role="dialog" aria-modal="true" aria-hidden={!open} aria-label={`${title} — একটু পড়ে দেখুন`} onClick={onClose}>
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
          <button type="button" onClick={onClose} aria-label="বন্ধ করুন">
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
  );
}
