"use client";

import { useEffect, useRef, useState } from "react";
import { canCopyImage, canShareFiles, captureImage, copyImage, downloadBlob, isTouch } from "@/lib/capture";
import { waNumber, waUrl, type ShareImage, type SharePhone } from "@/lib/wa";

/**
 * WhatsApp-এ পাঠানো — ছবি (ইনভয়েস/চালান/রশিদ হুবহু প্রিন্টের মতো) + মেসেজ।
 *
 * বক্স খুললেই ছবি তৈরি শুরু হয় (প্রিভিউ দেখা যায়), তারপর এক ক্লিকে পাঠানো:
 *  • ফোনে / শেয়ার সমর্থিত ব্রাউজারে: শেয়ার-শিট → WhatsApp → চ্যাট বাছুন (ছবি + মেসেজ একসাথে)
 *  • কম্পিউটারে: ছবি ক্লিপবোর্ডে কপি হয় + ওই নম্বরের WhatsApp চ্যাট খোলে → Ctrl+V চাপলেই ছবি
 *  • সাথে: শুধু মেসেজ, ছবি ডাউনলোড, ছবি কপি
 *
 *  variant: "button" | "icon" (তালিকার সারি) | "pbtn" (প্রিন্ট পাতার বার)
 */
export function WhatsAppButton({
  text,
  phones,
  lang,
  variant = "button",
  title,
  buttonLabel,
  images,
  fileName = "invoice",
}: {
  text: string;
  phones: SharePhone[];
  lang: "bn" | "en";
  variant?: "button" | "icon" | "pbtn";
  title?: string;
  buttonLabel?: string;
  /** ছবির উৎস (প্রথমটা ডিফল্ট); না দিলে শুধু মেসেজ */
  images?: ShareImage[];
  /** ছবির ফাইলের নাম (এক্সটেনশন ছাড়া) */
  fileName?: string;
}) {
  const bn = lang === "bn";
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(phones[0]?.phone ?? "");
  const [msg, setMsg] = useState(text);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const [blobs, setBlobs] = useState<Record<number, Blob>>({});
  const [loading, setLoading] = useState<number | null>(null);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const [preview, setPreview] = useState<string>("");
  const [caps, setCaps] = useState({ share: false, copy: false, touch: false });
  const gen = useRef(0);
  const [retry, setRetry] = useState(0);

  const hasImages = Boolean(images && images.length);
  const blob = blobs[imgIdx];

  useEffect(() => {
    if (!open) return;
    setMsg(text);
    setPhone(phones[0]?.phone ?? "");
    setStatus(null);
    setCaps({ share: canShareFiles(), copy: canCopyImage(), touch: Boolean(isTouch()) });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // বক্স খুললে / ছবির ধরন বদলালে ছবি তৈরি (আগে বানানো থাকলে আবার না)
  useEffect(() => {
    if (!open || !hasImages || blobs[imgIdx] || failed[imgIdx]) return;
    const my = ++gen.current;
    const idx = imgIdx;
    setLoading(idx);
    captureImage(images![idx].url)
      .then((b) => {
        setBlobs((m) => ({ ...m, [idx]: b }));
      })
      .catch(() => setFailed((m) => ({ ...m, [idx]: true })))
      .finally(() => {
        if (gen.current === my) setLoading(null);
      });
  }, [open, imgIdx, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!blob) return setPreview("");
    const u = URL.createObjectURL(blob);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  const file = () => new File([blob!], `${fileName.replace(/[^\w\-]+/g, "-")}.png`, { type: "image/png" });

  /** ফোন: শেয়ার-শিটে ছবি + মেসেজ */
  const shareImage = async () => {
    if (!blob) return;
    try {
      await navigator.share({ files: [file()], text: msg });
      setStatus({ tone: "ok", text: bn ? "✓ পাঠানো হয়েছে" : "✓ Shared" });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setStatus({ tone: "err", text: bn ? "শেয়ার করা যায়নি — নিচের \"ছবি কপি\" বা \"ডাউনলোড\" ব্যবহার করুন।" : "Share failed — use copy or download below." });
    }
  };

  /** কম্পিউটার: ছবি কপি + নির্দিষ্ট নম্বরের চ্যাট খোলা → Ctrl+V */
  const copyAndOpen = async () => {
    if (!blob) return;
    const ok = await copyImage(blob);
    if (!ok) downloadBlob(blob, file().name);
    window.open(waUrl(phone, msg), "_blank", "noopener,noreferrer");
    setStatus({
      tone: "info",
      text: ok
        ? bn ? "📋 ছবি কপি হয়েছে — WhatsApp-এর চ্যাটে মেসেজ পাঠান, তারপর Ctrl+V চেপে ছবিটা পাঠান।" : "📋 Image copied — in the WhatsApp chat press Ctrl+V to paste it."
        : bn ? "⬇ ছবি ডাউনলোড হয়েছে — WhatsApp চ্যাটে 📎 চেপে ছবিটা সংযুক্ত করুন।" : "⬇ Image downloaded — attach it in the WhatsApp chat.",
    });
  };

  const textOnly = () => {
    window.open(waUrl(phone, msg), "_blank", "noopener,noreferrer");
    setOpen(false);
  };
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      setStatus({ tone: "ok", text: bn ? "✓ মেসেজ কপি হয়েছে" : "✓ Text copied" });
    } catch {
      /* কিছু করার নেই */
    }
  };
  const copyOnlyImage = async () => {
    if (!blob) return;
    const ok = await copyImage(blob);
    setStatus(ok ? { tone: "ok", text: bn ? "✓ ছবি কপি হয়েছে — যেকোনো চ্যাটে Ctrl+V" : "✓ Image copied" } : { tone: "err", text: bn ? "এই ব্রাউজারে ছবি কপি হয় না" : "Copy not supported" });
  };

  const label = title ?? (bn ? "WhatsApp-এ পাঠান" : "Send on WhatsApp");
  const icon = (
    <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.2em" }}>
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
  const busy = loading === imgIdx;
  const imgFailed = failed[imgIdx];
  // ফোনে শেয়ার-শিট প্রধান; কম্পিউটারে "কপি করে চ্যাট খুলুন" প্রধান
  const shareFirst = caps.share && (caps.touch || !caps.copy);
  const sub = "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs hover:bg-gray-50 disabled:opacity-50";

  return (
    <>
      {trigger}
      {open && (
        <div className="no-print fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/40 p-3 text-left sm:items-center" onClick={() => setOpen(false)}>
          <div
            className={`w-full ${hasImages ? "max-w-3xl" : "max-w-lg"} space-y-3 rounded-xl bg-white p-4 text-sm text-gray-900 shadow-2xl`}
            style={{ fontFamily: "var(--font-bengali), system-ui, sans-serif" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <span className="text-green-600">{icon}</span>
              <b className="text-base">{label}</b>
              <button type="button" onClick={() => setOpen(false)} className="ml-auto rounded px-2 text-gray-500 hover:bg-gray-100" aria-label={bn ? "বন্ধ" : "Close"}>
                ✕
              </button>
            </div>

            <div className={hasImages ? "grid gap-4 md:grid-cols-[280px_1fr]" : ""}>
              {/* ছবি */}
              {hasImages && (
                <div className="space-y-2">
                  {images!.length > 1 && (
                    <div className="flex flex-wrap gap-1">
                      {images!.map((im, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setImgIdx(i)}
                          className={`rounded-full border px-2.5 py-0.5 text-xs ${i === imgIdx ? "border-green-600 bg-green-50 font-semibold text-green-800" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
                        >
                          {im.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex h-[340px] items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
                    {preview && !busy ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={preview} alt={images![imgIdx].label} className="max-h-full max-w-full object-contain shadow" />
                    ) : imgFailed ? (
                      <div className="p-4 text-center text-xs text-red-600">
                        {bn ? "ছবি তৈরি করা যায়নি।" : "Couldn't create the image."}
                        <button type="button" className="mt-2 block w-full underline" onClick={() => {
                            setFailed((m) => ({ ...m, [imgIdx]: false }));
                            setRetry((x) => x + 1);
                          }}>
                          {bn ? "আবার চেষ্টা" : "Retry"}
                        </button>
                      </div>
                    ) : (
                      <div className="text-center text-xs text-gray-500">
                        <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-2 border-green-600 border-t-transparent" />
                        {bn ? "ছবি তৈরি হচ্ছে…" : "Creating image…"}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" disabled={!blob} onClick={() => blob && downloadBlob(blob, file().name)} className={sub}>
                      ⬇ {bn ? "ছবি ডাউনলোড" : "Download"}
                    </button>
                    {caps.copy && (
                      <button type="button" disabled={!blob} onClick={copyOnlyImage} className={sub}>
                        📋 {bn ? "ছবি কপি" : "Copy image"}
                      </button>
                    )}
                    {caps.share && !shareFirst && (
                      <button type="button" disabled={!blob} onClick={shareImage} className={sub}>
                        ↗ {bn ? "শেয়ার…" : "Share…"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* নম্বর ও মেসেজ */}
              <div className="space-y-3">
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
                  {!valid && <p className="mt-1 text-xs text-gray-500">{bn ? "নম্বর না দিলে WhatsApp খুলে চ্যাট বেছে নিতে পারবেন।" : "Without a number, WhatsApp lets you pick a chat."}</p>}
                </div>
                <div>
                  <label className="label">{bn ? "মেসেজ (দরকার হলে বদলান)" : "Message (edit if needed)"}</label>
                  <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={hasImages ? 9 : 12} className="input font-mono text-xs leading-relaxed" />
                </div>
              </div>
            </div>

            {status && (
              <p className={`rounded-lg px-3 py-2 text-xs ${status.tone === "err" ? "bg-red-50 text-red-700" : status.tone === "ok" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}>
                {status.text}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
              {hasImages && shareFirst && (
                <button type="button" onClick={shareImage} disabled={!blob} className="btn-primary border-green-600 bg-green-600 hover:bg-green-700 disabled:opacity-50">
                  {icon} {busy ? (bn ? "ছবি তৈরি হচ্ছে…" : "Preparing…") : bn ? "ছবি + মেসেজ পাঠান" : "Send image + text"}
                </button>
              )}
              {hasImages && !shareFirst && (
                <button type="button" onClick={copyAndOpen} disabled={!blob} className="btn-primary border-green-600 bg-green-600 hover:bg-green-700 disabled:opacity-50">
                  {icon} {busy ? (bn ? "ছবি তৈরি হচ্ছে…" : "Preparing…") : bn ? "ছবি কপি করে চ্যাট খুলুন" : "Copy image & open chat"}
                </button>
              )}
              <button type="button" onClick={textOnly} className={hasImages ? "btn-outline" : "btn-primary border-green-600 bg-green-600 hover:bg-green-700"}>
                {hasImages ? "💬" : icon} {bn ? (hasImages ? "শুধু মেসেজ" : "WhatsApp খুলুন") : hasImages ? "Text only" : "Open WhatsApp"}
              </button>
              <button type="button" onClick={copyText} className="btn-outline">
                📋 {bn ? "মেসেজ কপি" : "Copy text"}
              </button>
              {hasImages && !shareFirst && (
                <span className="ml-auto text-[11px] text-gray-500">{bn ? "চ্যাট খুললে Ctrl+V চাপুন → ছবি চলে যাবে" : "In the chat press Ctrl+V to paste the image"}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
