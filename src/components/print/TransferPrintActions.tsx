"use client";

import { useEffect, useState } from "react";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import type { ShareData } from "@/lib/wa";

const KEY = "erp_transfer_autoprint"; // "" | "pos" | "a4"

/** লুকানো iframe-এ প্রিন্ট পেইজ খুলে সরাসরি প্রিন্ট ডায়ালগ */
function printFrame(id: number, size: "pos" | "a4") {
  document.getElementById("erp-print-frame")?.remove();
  const f = document.createElement("iframe");
  f.id = "erp-print-frame";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  f.src = `/print/transfer/${id}?size=${size}&auto=1`;
  document.body.appendChild(f);
}

export function TransferPrintActions({ id, lang, justSaved, share }: { id: number; lang: "bn" | "en"; justSaved: boolean; share?: ShareData | null }) {
  const bn = lang === "bn";
  const [pref, setPref] = useState("");

  useEffect(() => {
    let p = "";
    try {
      p = localStorage.getItem(KEY) ?? "";
    } catch {}
    setPref(p);
    if (justSaved && (p === "pos" || p === "a4")) {
      printFrame(id, p);
      window.history.replaceState(null, "", `/transfers/${id}`);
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
        {justSaved && <span className="mr-2 font-semibold text-green-800">✓ {bn ? "ট্রান্সফার সেভ হয়েছে — প্রিন্ট করুন:" : "Transfer saved — print:"}</span>}
        <button type="button" onClick={() => printFrame(id, "pos")} className="btn-primary">
          🧾 {bn ? "রিসিট (৮০ মিমি)" : "Receipt (80mm)"}
        </button>
        <button type="button" onClick={() => printFrame(id, "a4")} className="btn-outline bg-white">
          📄 {bn ? "চালান (A4)" : "Challan (A4)"}
        </button>
        <a href={`/print/transfer/${id}?size=a4`} target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline">
          {bn ? "প্রিভিউ / অপশন ↗" : "Preview / options ↗"}
        </a>
        {share && <WhatsAppButton text={share.text} phones={share.phones} lang={lang} images={share.images} fileName={share.fileName} />}
        <label className="ml-auto flex items-center gap-2 text-sm text-gray-700">
          {bn ? "সেভ করলেই নিজে থেকে প্রিন্ট:" : "Auto-print after saving:"}
          <select value={pref} onChange={(e) => save(e.target.value)} className="rounded border border-gray-300 bg-white px-2 py-1 text-sm">
            <option value="">{bn ? "না" : "Off"}</option>
            <option value="pos">{bn ? "রিসিট (৮০ মিমি)" : "Receipt (80mm)"}</option>
            <option value="a4">{bn ? "চালান (A4)" : "Challan (A4)"}</option>
          </select>
        </label>
      </div>
    </div>
  );
}
