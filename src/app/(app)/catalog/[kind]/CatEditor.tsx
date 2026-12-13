"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { toSlug, type CatKind } from "@/lib/catalog";

const DescEditor = dynamic(() => import("../../items/DescEditor").then((m) => m.DescEditor), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse rounded-lg bg-gray-100" />,
});

export type CatValues = {
  name: string;
  nameBn: string;
  shortName: string;
  slug: string;
  img: string;
  bio: string;
  altNames: string[];
  isPopular: boolean;
  active: boolean;
  phone: string;
  email: string;
  website: string;
  address: string;
};
type State = { error?: string } | null;

/** বড় ছবি ছোট করে WEBP (সর্বোচ্চ ৬০০px — প্রোফাইল ছবি/লোগোর জন্য যথেষ্ট) */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const b: Blob | null = await new Promise((r) => c.toBlob(r, "image/webp", 0.88));
    return b ? new File([b], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" }) : file;
  } catch {
    return file;
  }
}

export function CatEditor({
  kind,
  lang,
  initial,
  action,
  isNew,
  color,
}: {
  kind: CatKind;
  lang: "bn" | "en";
  initial: CatValues;
  action: (prev: State, fd: FormData) => Promise<State>;
  isNew: boolean;
  color: string;
}) {
  const bn = lang === "bn";
  const isA = kind === "authors";
  const [v, setV] = useState<CatValues>({ ...initial, altNames: initial.altNames.length ? initial.altNames : [""] });
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [state, formAction, pending] = useActionState(action, null);
  const [uploading, setUploading] = useState(false);
  const [upErr, setUpErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<CatValues>) => setV((x) => ({ ...x, ...p }));

  const onName = (name: string) => set({ name, ...(slugTouched ? {} : { slug: toSlug(name) }) });
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUpErr("");
    setUploading(true);
    try {
      const small = await shrink(f);
      const r = await upload(`people/${kind}_${small.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, small, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ img: r.url });
    } catch (e) {
      setUpErr(bn ? `ছবি আপলোড হয়নি: ${(e as Error).message}` : `Upload failed: ${(e as Error).message}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const payload = JSON.stringify({ ...v, altNames: v.altNames.join("\n") });
  const display = v.nameBn || v.name || (bn ? (isA ? "নতুন লেখক" : "নতুন প্রকাশনী") : "New");
  const imgLabel = isA ? (bn ? "ছবি" : "Photo") : bn ? "লোগো" : "Logo";

  return (
    <form action={formAction} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <input type="hidden" name="payload" value={payload} />

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* ছবি / লোগো ও অবস্থা */}
        <div className="card space-y-3 p-4 text-center">
          <div
            className={`mx-auto flex h-40 w-40 items-center justify-center overflow-hidden border-2 border-dashed border-gray-300 bg-gray-50 ${isA ? "rounded-full" : "rounded-xl"}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void onFile(e.dataTransfer.files?.[0]);
            }}
          >
            {v.img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.img} alt="" className={`h-full w-full ${isA ? "object-cover" : "bg-white object-contain p-2"}`} />
            ) : (
              <span className="text-5xl font-bold text-white" style={{ background: color, opacity: 0.7, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {display.trim().charAt(0)}
              </span>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn-outline text-sm">
              {uploading ? (bn ? "আপলোড হচ্ছে…" : "Uploading…") : v.img ? (bn ? `${imgLabel} বদলান` : `Change ${imgLabel.toLowerCase()}`) : bn ? `📷 ${imgLabel} দিন` : `📷 Add ${imgLabel.toLowerCase()}`}
            </button>
            {v.img && (
              <button type="button" onClick={() => set({ img: "" })} className="btn-outline text-sm text-red-600">
                ✕
              </button>
            )}
          </div>
          <p className="text-[11px] text-gray-500">{bn ? "ছবি টেনে এনে ছেড়েও দেওয়া যায় · নিজে থেকে ছোট করে নেয়" : "Drag & drop works · auto-resized"}</p>
          {upErr && <p className="text-xs text-red-600">{upErr}</p>}

          <div className="space-y-2 border-t border-gray-100 pt-3 text-left text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={v.isPopular} onChange={(e) => set({ isPopular: e.target.checked })} className="h-4 w-4 accent-amber-500" />
              ⭐ {bn ? "জনপ্রিয় (ওয়েবসাইটে আগে দেখাবে)" : "Popular (featured)"}
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} className="h-4 w-4" />
              {bn ? "সক্রিয় (বইয়ে বাছাই করা যাবে)" : "Active (selectable)"}
            </label>
          </div>
        </div>

        {/* মূল তথ্য */}
        <div className="card space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">
                {isA ? (bn ? "লেখকের পূর্ণ নাম" : "Full name") : bn ? "প্রকাশনীর নাম" : "Name"} <span className="text-red-600">*</span>
              </label>
              <input value={v.name} onChange={(e) => onName(e.target.value)} maxLength={200} required className="input text-base font-semibold" autoFocus={isNew} />
            </div>
            <div>
              <label className="label">{bn ? "বাংলায় নাম (ভিন্ন হলে — ইনভয়েস/তালিকায় এটা দেখাবে)" : "Display name in Bangla (if different)"}</label>
              <input value={v.nameBn} onChange={(e) => set({ nameBn: e.target.value })} maxLength={200} className="input" />
            </div>
            <div>
              <label className="label">{bn ? "ছোট নাম" : "Short name"}</label>
              <input value={v.shortName} onChange={(e) => set({ shortName: e.target.value })} maxLength={120} className="input" placeholder={isA ? (bn ? "যেমন: ড. মুহাম্মাদ যাকারিয়া" : "e.g. Dr. Zakariya") : ""} />
            </div>
            <div>
              <label className="label">Slug {bn ? "(ওয়েবসাইটের ঠিকানা)" : "(web address)"}</label>
              <div className="flex">
                <input
                  value={v.slug}
                  onChange={(e) => {
                    setSlugTouched(e.target.value.length > 0);
                    set({ slug: e.target.value });
                  }}
                  onBlur={() => set({ slug: toSlug(v.slug) })}
                  maxLength={150}
                  className="input rounded-r-none font-mono text-sm"
                  placeholder={bn ? "ইংরেজি নাম থেকে নিজে তৈরি হয়" : "auto from English name"}
                />
                <button type="button" onClick={() => { setSlugTouched(false); set({ slug: toSlug(v.name) }); }} title={bn ? "নাম থেকে আবার বানান" : "Regenerate"} className="rounded-r-lg border border-l-0 border-gray-300 bg-gray-50 px-3 text-sm hover:bg-gray-100">
                  ⟳
                </button>
              </div>
            </div>
          </div>

          {!isA && (
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="label">{bn ? "ফোন" : "Phone"}</label>
                <input value={v.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={50} className="input" inputMode="tel" />
              </div>
              <div>
                <label className="label">{bn ? "ইমেইল" : "Email"}</label>
                <input value={v.email} onChange={(e) => set({ email: e.target.value })} maxLength={150} className="input" type="email" />
              </div>
              <div>
                <label className="label">{bn ? "ওয়েবসাইট / ফেসবুক" : "Website"}</label>
                <input value={v.website} onChange={(e) => set({ website: e.target.value })} maxLength={200} className="input" placeholder="https://" />
              </div>
              <div className="md:col-span-3">
                <label className="label">{bn ? "ঠিকানা" : "Address"}</label>
                <input value={v.address} onChange={(e) => set({ address: e.target.value })} maxLength={1000} className="input" />
              </div>
            </div>
          )}

          {/* বিকল্প বানান */}
          <div>
            <label className="label">{bn ? "বিকল্প বানান (খুঁজতে কাজে লাগে)" : "Alternative spellings (used in search)"}</label>
            <div className="space-y-1.5">
              {v.altNames.map((a, i) => (
                <div key={i} className="flex gap-1.5">
                  <input
                    value={a}
                    onChange={(e) => set({ altNames: v.altNames.map((x, j) => (j === i ? e.target.value : x)) })}
                    maxLength={200}
                    className="input"
                    placeholder={bn ? "যেমন: অন্য বানান বা ইংরেজিতে নাম" : "e.g. another spelling or transliteration"}
                  />
                  <button
                    type="button"
                    onClick={() => set({ altNames: v.altNames.length > 1 ? v.altNames.filter((_, j) => j !== i) : [""] })}
                    className="rounded-lg border border-gray-300 px-3 text-red-600 hover:bg-red-50"
                    aria-label="remove"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => set({ altNames: [...v.altNames, ""] })} className="text-sm font-semibold text-brand hover:underline">
                ＋ {bn ? "আরেকটা বানান" : "Add spelling"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* পরিচিতি */}
      <div className="card p-4">
        <label className="label">{isA ? (bn ? "লেখক পরিচিতি" : "Author bio") : bn ? "প্রকাশনী পরিচিতি" : "About the publisher"}</label>
        <DescEditor folder="people" initial={initial.bio} onChange={(html) => set({ bio: html === "<p><br></p>" ? "" : html })} />
      </div>

      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending || uploading || !v.name.trim()} className="btn-primary px-6 py-2.5 disabled:opacity-50" style={{ background: color, borderColor: color }}>
          {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "💾 সেভ করুন" : "💾 Save"}
        </button>
        <Link href={`/catalog/${kind}`} className="btn-outline">
          {bn ? "তালিকায় ফিরুন" : "Back to list"}
        </Link>
      </div>
    </form>
  );
}
