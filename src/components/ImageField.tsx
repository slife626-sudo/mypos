"use client";

import { useRef, useState } from "react";
import { upload } from "@vercel/blob/client";

/** ছবি আপলোডের ঘর (সাধারণ ফর্মে) — লিংকটা লুকানো ঘরে যায়, ফর্মের সাথে সেভ হয় */
export function ImageField({ name, initial, folder, lang }: { name: string; initial: string; folder: "logos"; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    if (f.size > 4 * 1024 * 1024) return setErr(bn ? "ছবি ৪ MB-এর বেশি" : "Image is larger than 4 MB");
    setBusy(true);
    try {
      // বড় ছবি ছোট করে নেওয়া (লোগো প্রিন্টে ছোটই দেখায়); স্বচ্ছ পটভূমি থাকলে তা-ও থাকে
      let file: File = f;
      try {
        const bmp = await createImageBitmap(f);
        const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
        if (k < 1 || f.type !== "image/png") {
          const c = document.createElement("canvas");
          c.width = Math.round(bmp.width * k);
          c.height = Math.round(bmp.height * k);
          c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
          const b: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
          if (b) file = new File([b], f.name.replace(/\.\w+$/, "") + ".png", { type: "image/png" });
        }
      } catch {
        /* ব্রাউজার না পারলে আসলটাই */
      }
      const r = await upload(`${folder}/${file.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, file, { access: "public", handleUploadUrl: "/api/blob/upload" });
      setUrl(r.url);
    } catch (e) {
      setErr((bn ? "আপলোড হয়নি: " : "Upload failed: ") + (e as Error).message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <input type="hidden" name={name} value={url} />
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-16 w-auto max-w-[200px] rounded border bg-white object-contain p-1" />
      ) : (
        <span className="grid h-16 w-16 place-items-center rounded border border-dashed text-xs text-gray-400">{bn ? "লোগো নেই" : "No logo"}</span>
      )}
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="btn-outline text-sm">
        {busy ? (bn ? "আপলোড হচ্ছে…" : "Uploading…") : url ? (bn ? "বদলান" : "Change") : bn ? "📷 লোগো দিন" : "📷 Add logo"}
      </button>
      {url && (
        <button type="button" onClick={() => setUrl("")} className="btn-outline text-sm text-red-600">
          ✕ {bn ? "সরান" : "Remove"}
        </button>
      )}
      <span className="text-xs text-gray-500">{bn ? "PNG (স্বচ্ছ পটভূমি) হলে প্রিন্টে সবচেয়ে ভালো দেখায়। সেভ চাপতে ভুলবেন না।" : "A transparent PNG prints best. Remember to Save."}</span>
      {err && <span className="w-full text-sm text-red-600">{err}</span>}
    </div>
  );
}
