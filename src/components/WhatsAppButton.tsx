"use client";

import { useEffect, useState } from "react";
import { waNumber, waUrl, type SharePhone } from "@/lib/wa";

/**
 * WhatsApp-এ পাঠানোর বাটন।
 * চাপলে একটা ছোট বক্স খোলে: কোন নম্বরে যাবে বাছাই/বদলানো যায়, মেসেজও দেখে-বদলে পাঠানো যায়।
 *  variant: "button" (প্রিন্ট বার / সেভের পরের বক্স) | "icon" (তালিকার সারি) | "pbtn" (প্রিন্ট পেইজের বার)
 */
export function WhatsAppButton({
  text,
  phones,
  lang,
  variant = "button",
  title,
  buttonLabel,
}: {
  text: string;
  phones: SharePhone[];
  lang: "bn" | "en";
  variant?: "button" | "icon" | "pbtn";
  title?: string;
  /** বাটনের লেখা (ডিফল্ট "WhatsApp") */
  buttonLabel?: string;
}) {
  const bn = lang === "bn";
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(phones[0]?.phone ?? "");
  const [msg, setMsg] = useState(text);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMsg(text);
    setPhone(phones[0]?.phone ?? "");
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () => {
    window.open(waUrl(phone, msg), "_blank", "noopener,noreferrer");
    setOpen(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* কপি না হলে কিছু করার নেই */
    }
  };

  const label = title ?? (bn ? "WhatsApp-এ পাঠান" : "Send on WhatsApp");
  const icon = (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-3px" }}>
      <path
        fill="currentColor"
        d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.4.4 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z"
      />
    </svg>
  );

  const trigger =
    variant === "icon" ? (
      <button type="button" onClick={() => setOpen(true)} title={label} aria-label={label} className="inline-block rounded px-1.5 py-0.5 text-[#16a34a] hover:bg-green-50">
        {icon}
      </button>
    ) : variant === "pbtn" ? (
      <button type="button" onClick={() => setOpen(true)} className="pbtn" style={{ background: "#16a34a", borderColor: "#16a34a", color: "#fff", fontWeight: 600 }}>
        {icon} WhatsApp
      </button>
    ) : (
      <button type="button" onClick={() => setOpen(true)} className="btn-outline border-green-500 bg-white text-green-700 hover:bg-green-50">
        {icon} {buttonLabel ?? "WhatsApp"}
      </button>
    );

  const valid = Boolean(waNumber(phone));

  return (
    <>
      {trigger}
      {open && (
        <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 text-left" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg space-y-3 rounded-xl bg-white p-4 text-sm text-gray-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <span className="text-green-600">{icon}</span>
              <b className="text-base">{label}</b>
              <button type="button" onClick={() => setOpen(false)} className="ml-auto rounded px-2 text-gray-500 hover:bg-gray-100" aria-label={bn ? "বন্ধ" : "Close"}>
                ✕
              </button>
            </div>

            <div>
              <label className="label">{bn ? "কোন নম্বরে" : "To number"}</label>
              {phones.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {phones.map((p) => (
                    <button
                      key={p.phone}
                      type="button"
                      onClick={() => setPhone(p.phone)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs ${p.phone === phone ? "border-green-600 bg-green-50 text-green-800" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
                    >
                      {p.label}: {p.phone}
                    </button>
                  ))}
                </div>
              )}
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" className="input" />
              {!valid && (
                <p className="mt-1 text-xs text-gray-500">
                  {bn ? "নম্বর না দিলে WhatsApp খুলে কাকে পাঠাবেন সেটা বেছে নিতে পারবেন।" : "Without a number, WhatsApp will ask you to pick a chat."}
                </p>
              )}
            </div>

            <div>
              <label className="label">{bn ? "মেসেজ (দরকার হলে বদলান)" : "Message (edit if needed)"}</label>
              <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={12} className="input font-mono text-xs leading-relaxed" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={send} className="btn-primary border-green-600 bg-green-600 hover:bg-green-700">
                {icon} {bn ? "WhatsApp খুলুন" : "Open WhatsApp"}
              </button>
              <button type="button" onClick={copy} className="btn-outline">
                {copied ? (bn ? "✓ কপি হয়েছে" : "✓ Copied") : bn ? "📋 মেসেজ কপি" : "📋 Copy text"}
              </button>
              <span className="ml-auto text-xs text-gray-500">{bn ? "ছবি/PDF লাগলে প্রিন্ট → PDF সেভ করে পাঠান" : "Need a PDF? Print → Save as PDF"}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
