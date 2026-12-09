"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";

type State = { error?: string } | null;

export type CategoryValues = {
  name: string;
  nameBn: string;
  slug: string;
  parentId: string;
  img: string;
  description: string;
  sortOrder: string;
  featured: boolean;
  active: boolean;
  showOnWeb: boolean;
  showInMenu: boolean;
  seoTitle: string;
  seoDescription: string;
};

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);

/** ছবি ছোট করে (সর্বোচ্চ ৬০০px, WEBP) — জায়গা বাঁচাতে */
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

/** ক্যাটাগরির ফর্ম — নাম (বাংলা/ইংরেজি), কোথায় থাকবে (প্যারেন্ট), ছবি, স্লাগ, বিবরণ, ক্রম */
export function CategoryEditor({
  lang,
  initial,
  parents,
  action,
  isNew,
}: {
  lang: "bn" | "en";
  initial: CategoryValues;
  /** প্যারেন্ট হিসেবে বাছাইযোগ্য (নিজে ও নিজের সাব বাদ), নাম = পূর্ণ পথ */
  parents: SelOpt[];
  action: (prev: State, fd: FormData) => Promise<State>;
  isNew: boolean;
}) {
  const bn = lang === "bn";
  const [v, setV] = useState<CategoryValues>(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [again, setAgain] = useState(false);
  const [state, formAction, pending] = useActionState(action, null);
  const [uploading, setUploading] = useState(false);
  const [upErr, setUpErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<CategoryValues>) => setV((x) => ({ ...x, ...p }));

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUpErr("");
    setUploading(true);
    try {
      const small = await shrink(f);
      const r = await upload(`categories/${small.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, small, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ img: r.url });
    } catch (e) {
      setUpErr(bn ? `ছবি আপলোড হয়নি: ${(e as Error).message}` : `Upload failed: ${(e as Error).message}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const parentPath = parents.find((p) => String(p.id) === v.parentId)?.name;
  const display = v.nameBn || v.name || (bn ? "নতুন ক্যাটাগরি" : "New category");
  const payload = JSON.stringify({ ...v, again });

  return (
    <form action={formAction} className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <input type="hidden" name="payload" value={payload} />
      <div className="card space-y-4">
        {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label">{bn ? "বাংলা নাম" : "Bangla name"} *</label>
            <input value={v.nameBn} onChange={(e) => set({ nameBn: e.target.value })} className="input w-full" placeholder="যেমন: ইসলামী বই" autoFocus />
          </div>
          <div>
            <label className="label">{bn ? "ইংরেজি নাম" : "English name"}</label>
            <input
              value={v.name}
              onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugOf(e.target.value) }) })}
              className="input w-full"
              placeholder="e.g. Islamic Books"
            />
          </div>
        </div>

        <div>
          <label className="label">{bn ? "কোন ক্যাটাগরির ভেতরে থাকবে (প্যারেন্ট)" : "Parent category"}</label>
          <SearchSelect name="_parent" placeholder={bn ? "— মূল ক্যাটাগরি (কারো ভেতরে নয়) —" : "— Top level —"} options={parents} value={v.parentId} onChange={(x) => set({ parentId: x })} />
          <p className="mt-1 text-xs text-gray-500">
            {bn ? "অবস্থান: " : "Location: "}
            <b className="text-gray-700">{parentPath ? `${parentPath} › ${display}` : display}</b>
            {v.parentId && (
              <button type="button" onClick={() => set({ parentId: "" })} className="ml-2 text-brand hover:underline">
                {bn ? "মূলে নিন" : "Make top level"}
              </button>
            )}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_8rem]">
          <div>
            <label className="label">{bn ? "স্লাগ (ওয়েবসাইটের লিংকে)" : "Slug (website URL)"}</label>
            <input
              value={v.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set({ slug: slugOf(e.target.value) });
              }}
              className="input w-full font-mono text-sm"
              placeholder="islamic-books"
            />
            <p className="mt-1 text-xs text-gray-400">{bn ? "ইংরেজি নাম লিখলে নিজে থেকে হয়; শুধু a-z, 0-9 আর -" : "Auto from English name"}</p>
          </div>
          <div>
            <label className="label">{bn ? "ক্রম" : "Order"}</label>
            <input type="number" min={0} value={v.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} className="input w-full" placeholder={bn ? "শেষে" : "last"} />
          </div>
        </div>

        <div>
          <label className="label">{bn ? "বিবরণ (ঐচ্ছিক — ওয়েবসাইটে ক্যাটাগরির পাতায় দেখানোর জন্য)" : "Description (optional)"}</label>
          <textarea value={v.description} onChange={(e) => set({ description: e.target.value })} rows={4} className="input w-full" />
        </div>

        <div className="flex flex-wrap gap-5">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} className="h-4 w-4" />
            {bn ? "সক্রিয় (আইটেমে বাছাই করা যাবে)" : "Active"}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={v.featured} onChange={(e) => set({ featured: e.target.checked })} className="h-4 w-4" />
            ⭐ {bn ? "ফিচার্ড (ওয়েবসাইটের সামনে দেখাতে)" : "Featured"}
          </label>
        </div>

        {/* ওয়েবসাইট */}
        <fieldset className="space-y-3 rounded-lg border border-sky-200 bg-sky-50/40 p-3">
          <legend className="px-1 text-sm font-semibold text-sky-800">🌐 ওয়েবসাইট</legend>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={v.showOnWeb} onChange={(e) => set({ showOnWeb: e.target.checked })} className="h-4 w-4" />
              {bn ? "ওয়েবসাইটে দেখাবে" : "Visible on website"}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={v.showInMenu} onChange={(e) => set({ showInMenu: e.target.checked })} className="h-4 w-4" />
              {bn ? "ওয়েবসাইটের মেনুতে রাখবে" : "Show in website menu"}
            </label>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{bn ? "SEO শিরোনাম (গুগলে যা দেখাবে)" : "SEO title"}</label>
              <input value={v.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} maxLength={200} className="input w-full" placeholder={display} />
            </div>
            <div>
              <label className="label">{bn ? "SEO বিবরণ (১৫০-১৬০ অক্ষর ভালো)" : "SEO description"}</label>
              <input value={v.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} maxLength={500} className="input w-full" />
              <span className={`text-[11px] ${v.seoDescription.length > 160 ? "text-amber-700" : "text-gray-400"}`}>{v.seoDescription.length}/160</span>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            {bn ? "ওয়েবসাইটের লিংক হবে: " : "URL: "}
            <span className="font-mono">/category/{v.slug || "…"}</span>
            {bn ? " — হোমপেইজের কোন সারিতে দেখাবে তা \"ওয়েবসাইট সেকশন\" থেকে ঠিক করুন।" : ""}
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <button disabled={pending || uploading || !(v.nameBn.trim() || v.name.trim())} onClick={() => setAgain(false)} className="btn-primary px-6 py-2.5 disabled:opacity-50">
            {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "💾 সেভ করুন" : "💾 Save"}
          </button>
          {isNew && (
            <button disabled={pending || uploading || !(v.nameBn.trim() || v.name.trim())} onClick={() => setAgain(true)} className="btn-outline py-2.5 disabled:opacity-50">
              {bn ? "সেভ করে আরেকটা যোগ করুন" : "Save & add another"}
            </button>
          )}
          <Link href="/categories" className="ml-auto text-sm text-gray-500 hover:underline">
            {bn ? "বাতিল" : "Cancel"}
          </Link>
        </div>
      </div>

      {/* ছবি */}
      <aside className="card space-y-3 self-start">
        <div className="text-sm font-semibold">{bn ? "ক্যাটাগরির ছবি / আইকন" : "Image / icon"}</div>
        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-gray-200 bg-gray-50">
          {v.img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.img} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-5xl font-bold text-gray-300">{display.slice(0, 1)}</span>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <div className="flex gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn-outline flex-1 text-sm">
            {uploading ? (bn ? "আপলোড হচ্ছে…" : "Uploading…") : v.img ? (bn ? "ছবি বদলান" : "Change") : bn ? "📷 ছবি দিন" : "📷 Add image"}
          </button>
          {v.img && (
            <button type="button" onClick={() => set({ img: "" })} className="btn-outline text-sm text-red-600">
              ✕
            </button>
          )}
        </div>
        {upErr && <p className="text-xs text-red-600">{upErr}</p>}
        <p className="text-xs text-gray-400">{bn ? "বর্গাকার ছবি ভালো দেখায়; আপলোডের আগে নিজে থেকেই ছোট হয়।" : "Square images look best; resized automatically."}</p>
      </aside>
    </form>
  );
}
