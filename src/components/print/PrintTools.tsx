"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef } from "react";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import type { ShareData } from "@/lib/wa";
import { captureSheet } from "@/lib/capture";

/** প্রিন্ট পেইজের উপরের টুলবার (প্রিন্টে দেখা যায় না); auto হলে খুলেই প্রিন্ট */
export function PrintBar({
  auto,
  links,
  lang,
  share,
}: {
  auto: boolean;
  links: { href: string; label: string; active: boolean }[];
  lang: "bn" | "en";
  /** WhatsApp-এ পাঠানোর মেসেজ */
  share?: ShareData | null;
}) {
  // WhatsApp-এ ছবি পাঠাতে: এই পাতার .sheet-এর ছবি (অন্য পাতা লুকানো iframe থেকে এটাই ডাকে)
  useEffect(() => {
    window.__erpCapture = captureSheet;
    return () => {
      if (window.__erpCapture === captureSheet) delete window.__erpCapture;
    };
  }, []);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => window.print(), 350);
    return () => clearTimeout(t);
  }, [auto]);
  return (
    <div className="pbar">
      <button type="button" onClick={() => window.print()} className="pbtn pbtn-main">🖨 {lang === "bn" ? "প্রিন্ট" : "Print"}</button>
      {links.map((l) => (
        <a key={l.href} href={l.href} className={`pbtn ${l.active ? "pbtn-on" : ""}`}>{l.label}</a>
      ))}
      {share && (
        <WhatsAppButton
          text={share.text}
          phones={share.phones}
          lang={lang}
          variant="pbtn"
          fileName={share.fileName}
          images={[{ label: lang === "bn" ? "এই পাতার ছবি" : "This page" }]}
        />
      )}
      <button type="button" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())} className="pbtn">
        {lang === "bn" ? "ফিরে যান" : "Back"}
      </button>
    </div>
  );
}

export function Barcode({ value, height = 34 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, { format: "CODE128", height, width: 1.3, fontSize: 11, margin: 0, displayValue: true });
    } catch {
      /* অচল কোড হলে বারকোড বাদ */
    }
  }, [value, height]);
  return <svg ref={ref} className="barcode" />;
}
