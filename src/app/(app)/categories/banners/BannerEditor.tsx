"use client";

import Link from "next/link";
import { type RefObject, useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { BANNER_PLACEMENTS } from "@/lib/web-sections-shared";

type State = { error?: string } | null;
export type BannerValues = {
  titleBn: string;
  subtitle: string;
  tag: string;
  imageUrl: string;
  mobileImageUrl: string;
  linkUrl: string;
  buttonText: string;
  bgColor: string;
  placement: string;
  categoryId: string;
  startsOn: string;
  endsOn: string;
  active: boolean;
};

/** ছবি ছোট করে WEBP — ব্যানার চওড়া হয়, তাই ১৬০০px পর্যন্ত (মোবাইলেরটা ৮০০px) */
async function shrink(file: File, max: number): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const b: Blob | null = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
    return b ? new File([b], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" }) : file;
  } catch {
    return file;
  }
}

const COLORS = ["#134621", "#7c2d12", "#1e3a8a", "#4c1d95", "#134e4a", "#831843"];

/** ব্যানারের ফর্ম + ওয়েবসাইটে কেমন দেখাবে তার প্রিভিউ */
export function BannerEditor({ initial, cats, action }: { initial: BannerValues; cats: SelOpt[]; action: (p: State, fd: FormData) => Promise<State> }) {
  const [v, setV] = useState(initial);
  const [state, formAction, pending] = useActionState(action, null);
  const [busy, setBusy] = useState<"" | "imageUrl" | "mobileImageUrl">("");
  const [upErr, setUpErr] = useState("");
  const deskRef = useRef<HTMLInputElement>(null);
  const mobRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<BannerValues>) => setV((x) => ({ ...x, ...p }));

  const onFile = async (key: "imageUrl" | "mobileImageUrl", f: File | undefined) => {
    if (!f) return;
    setUpErr("");
    setBusy(key);
    try {
      const small = await shrink(f, key === "imageUrl" ? 1600 : 800);
      const r = await upload(`banners/${small.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, small, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ [key]: r.url } as Partial<BannerValues>);
    } catch (e) {
      setUpErr(`ছবি আপলোড হয়নি: ${(e as Error).message}`);
    } finally {
      setBusy("");
      if (deskRef.current) deskRef.current.value = "";
      if (mobRef.current) mobRef.current.value = "";
    }
  };

  const Img = ({ k, label, hint, r }: { k: "imageUrl" | "mobileImageUrl"; label: string; hint: string; r: RefObject<HTMLInputElement | null> }) => (
    <div>
      <label className="label">{label}</label>
      <input ref={r} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(k, e.target.files?.[0])} />
      <div className="flex gap-2">
        <button type="button" onClick={() => r.current?.click()} disabled={Boolean(busy)} className="btn-outline flex-1 text-sm">
          {busy === k ? "আপলোড হচ্ছে…" : v[k] ? "ছবি বদলান" : "📷 ছবি দিন"}
        </button>
        {v[k] && (
          <button type="button" onClick={() => set({ [k]: "" } as Partial<BannerValues>)} className="btn-outline text-sm text-red-600">
            ✕
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-400">{hint}</p>
    </div>
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify(v)} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {upErr && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{upErr}</p>}

      {/* প্রিভিউ — ওয়েবসাইটের স্লাইডারের মতো */}
      <div className="card p-3">
        <div className="mb-2 text-xs font-semibold text-gray-500">👁 ওয়েবসাইটে যেমন দেখাবে</div>
        <div
          className="relative flex min-h-[180px] items-center overflow-hidden rounded-lg px-[6%] py-6 text-white shadow"
          style={{ background: v.imageUrl ? `center/cover no-repeat url("${v.imageUrl}")` : `linear-gradient(135deg, ${v.bgColor || "#134621"}, ${v.bgColor || "#134621"}cc)` }}
        >
          {!v.imageUrl && (
            <div>
              {v.tag && <span className="inline-block rounded-full bg-amber-400 px-3 py-0.5 text-xs font-bold text-gray-900">{v.tag}</span>}
              <div className="my-2 text-2xl font-extrabold">{v.titleBn || "ব্যানারের শিরোনাম"}</div>
              {v.subtitle && <div className="mb-3 text-sm opacity-85">{v.subtitle}</div>}
              {v.linkUrl && <span className="inline-block rounded-full bg-[#F26A30] px-4 py-1 text-sm font-semibold">{v.buttonText || "দেখুন"} →</span>}
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          ছবি দিলে শুধু ছবিটাই দেখাবে (লেখা ছবির মধ্যেই রাখুন), পুরো ব্যানারে ক্লিক করলে লিংকে যাবে। ছবি না দিলে রঙিন পটভূমিতে নিচের লেখাগুলো দেখাবে।
        </p>
      </div>

      <div className="card grid gap-3 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="label">শিরোনাম *</label>
          <input value={v.titleBn} onChange={(e) => set({ titleBn: e.target.value })} className="input w-full" placeholder="যেমন: সারা দেশে ফ্রি ডেলিভারী" autoFocus />
        </div>
        <div>
          <label className="label">ছোট লেখা (ঐচ্ছিক)</label>
          <input value={v.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className="input w-full" placeholder="১০০০ টাকার বেশি অর্ডারে" />
        </div>
        <div>
          <label className="label">ট্যাগ (ঐচ্ছিক)</label>
          <input value={v.tag} onChange={(e) => set({ tag: e.target.value })} className="input w-full" placeholder="অফার / নতুন / রমযান" />
        </div>
        <div>
          <label className="label">লিংক (ক্লিক করলে কোথায় যাবে)</label>
          <input value={v.linkUrl} onChange={(e) => set({ linkUrl: e.target.value })} className="input w-full font-mono text-sm" placeholder="/category/qawmi-madrasa" />
        </div>
        <div>
          <label className="label">বাটনের লেখা</label>
          <input value={v.buttonText} onChange={(e) => set({ buttonText: e.target.value })} className="input w-full" placeholder="দেখুন" />
        </div>
        <div className="md:col-span-2">
          <label className="label">পটভূমির রং (ছবি না থাকলে)</label>
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => set({ bgColor: c })} className={`h-8 w-8 rounded-full border-2 ${v.bgColor === c ? "border-gray-900" : "border-white"} shadow`} style={{ background: c }} title={c} />
            ))}
            <input type="color" value={v.bgColor || "#134621"} onChange={(e) => set({ bgColor: e.target.value })} className="h-8 w-12 rounded border" />
          </div>
        </div>
        {Img({ k: "imageUrl", r: deskRef, label: "ছবি — কম্পিউটারের জন্য", hint: "চওড়া ছবি, যেমন ১৬০০×৪৬০। আপলোডের আগে নিজে থেকেই ছোট হয়।" })}
        {Img({ k: "mobileImageUrl", r: mobRef, label: "ছবি — মোবাইলের জন্য (ঐচ্ছিক)", hint: "না দিলে মোবাইলেও উপরেরটা। যেমন ৮০০×৫০০।" })}
      </div>

      <div className="card grid gap-3 md:grid-cols-2">
        <div>
          <label className="label">কোথায় দেখাবে</label>
          <select value={v.placement} onChange={(e) => set({ placement: e.target.value })} className="input w-full">
            {BANNER_PLACEMENTS.map((o) => (
              <option key={o.v} value={o.v}>
                {o.bn}
              </option>
            ))}
          </select>
        </div>
        {v.placement === "category" && (
          <div>
            <label className="label">ক্যাটাগরি *</label>
            <SearchSelect name="_cat" placeholder="খুঁজে বাছুন…" options={cats} value={v.categoryId} onChange={(x) => set({ categoryId: x })} />
          </div>
        )}
        <div>
          <label className="label">শুরু (ঐচ্ছিক)</label>
          <input type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} className="input w-full" />
        </div>
        <div>
          <label className="label">শেষ (ঐচ্ছিক — অফার শেষ হলে নিজে থেকেই সরে যাবে)</label>
          <input type="date" value={v.endsOn} onChange={(e) => set({ endsOn: e.target.value })} className="input w-full" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} className="h-4 w-4" /> চালু
        </label>
        <Link href="/categories/banners" className="ml-auto text-sm text-gray-500 hover:underline">
          বাতিল
        </Link>
        <button disabled={pending || Boolean(busy) || !v.titleBn.trim()} className="btn-primary px-6 py-2.5 disabled:opacity-50">
          {pending ? "সেভ হচ্ছে…" : "💾 সেভ করুন"}
        </button>
      </div>
    </form>
  );
}
