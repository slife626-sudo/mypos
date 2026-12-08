"use client";

import { useEffect, useState } from "react";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import type { ShareData } from "@/lib/wa";

const KEY = "erp_sale_autoprint"; // "" | "pos" | "a4"

/** লুকানো iframe-এ প্রিন্ট পেইজ খুলে সরাসরি প্রিন্ট ডায়ালগ (নতুন ট্যাব লাগে না) */
function printFrame(id: number, size: "pos" | "a4" | "challan") {
  document.getElementById("erp-print-frame")?.remove();
  const f = document.createElement("iframe");
  f.id = "erp-print-frame";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  f.src = `/print/sale/${id}?size=${size}&auto=1`;
  document.body.appendChild(f);
}

export function SalePrintActions({ id, lang, justSaved, share }: { id: number; lang: "bn" | "en"; justSaved: boolean; share?: ShareData | null }) {
  const bn = lang === "bn";
  const [pref, setPref] = useState<string>("");

  useEffect(() => {
    let p = "";
    try {
      p = localStorage.getItem(KEY) ?? "";
    } catch {}
    setPref(p);
    if (justSaved && (p === "pos" || p === "a4")) {
      printFrame(id, p);
      // রিফ্রেশ করলে আবার যেন প্রিন্ট না হয়
      window.history.replaceState(null, "", `/sales/${id}`);
    }
  }, [id, justSaved]);

  const save = (v: string) => {
    setPref(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {}
  };

  return (
    <div className={`no-print rounded-xl border p-3 ${justSaved ? "border-green-300 bg-green-50" : "border-gray-200 bg-white"}`}>
      <div className="flex flex-wrap items-center gap-2">
        {justSaved && <span className="mr-2 font-semibold text-green-800">✓ {bn ? "বিক্রয় সেভ হয়েছে — প্রিন্ট করুন:" : "Sale saved — print:"}</span>}
        <button type="button" onClick={() => printFrame(id, "pos")} className="btn-primary">🧾 {bn ? "রিসিট প্রিন্ট (৮০ মিমি)" : "Print receipt (80mm)"}</button>
        <button type="button" onClick={() => printFrame(id, "a4")} className="btn-outline bg-white">📄 {bn ? "ইনভয়েস (A4)" : "Invoice (A4)"}</button>
        <button type="button" onClick={() => printFrame(id, "challan")} className="btn-outline border-teal-400 bg-white text-teal-800">🚚 {bn ? "ডেলিভারি চালান" : "Delivery challan"}</button>
        <a href={`/print/sale/${id}?size=pos`} target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline">
          {bn ? "প্রিভিউ দেখুন ↗" : "Preview ↗"}
        </a>
        {share && <WhatsAppButton text={share.text} phones={share.phones} lang={lang} images={share.images} fileName={share.fileName} />}
        <label className="ml-auto flex items-center gap-2 text-sm text-gray-700">
          {bn ? "সেভ করলেই নিজে থেকে প্রিন্ট:" : "Auto-print after saving:"}
          <select value={pref} onChange={(e) => save(e.target.value)} className="rounded border border-gray-300 bg-white px-2 py-1 text-sm">
            <option value="">{bn ? "না" : "Off"}</option>
            <option value="pos">{bn ? "রিসিট (৮০ মিমি)" : "Receipt (80mm)"}</option>
            <option value="a4">{bn ? "ইনভয়েস (A4)" : "Invoice (A4)"}</option>
          </select>
        </label>
      </div>
    </div>
  );
}
