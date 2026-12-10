"use client";

import Link from "next/link";
import { type RefObject, useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";

type State = { error?: string } | null;
export type CampaignValues = {
  title: string;
  slug: string;
  kind: string;
  badge: string;
  color: string;
  subtitle: string;
  description: string;
  discountPct: string;
  scope: string;
  scopeId: string;
  codes: string;
  imageUrl: string;
  bannerUrl: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
  showHome: boolean;
};

const KINDS = [
  { v: "discount", icon: "🏷", t: "ছাড়ের অফার", d: "নির্দিষ্ট বইয়ে বাড়তি ছাড়" },
  { v: "flash", icon: "⚡", t: "ফ্ল্যাশ সেল", d: "অল্প সময় / সীমিত কপি — কার্ডে \"আর মাত্র Nটি বাকি\"" },
  { v: "freeship", icon: "🚚", t: "ফ্রি শিপিং", d: "এই বইগুলোর যেকোনোটি থাকলে পুরো অর্ডারে ডেলিভারি ফ্রি" },
];
const SCOPES = [
  { v: "items", t: "হাতে বাছাই করা বই" },
  { v: "category", t: "একটা ক্যাটাগরির সব বই" },
  { v: "publisher", t: "একটা প্রকাশনীর সব বই" },
  { v: "author", t: "একজন লেখকের সব বই" },
  { v: "all", t: "ওয়েবসাইটের সব বই" },
];
const COLORS = ["#dc3545", "#ea580c", "#16a34a", "#134621", "#1d4ed8", "#7c3aed", "#be185d", "#0f766e"];
const DEF_COLOR: Record<string, string> = { discount: "#dc3545", flash: "#ea580c", freeship: "#16a34a" };
const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);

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

/** ক্যাম্পেইনের ফর্ম: ধরন, কোন বই, কত ছাড়, কবে থেকে কবে, ছবি */
export function CampaignEditor({
  initial,
  cats,
  pubs,
  authors,
  action,
}: {
  initial: CampaignValues;
  cats: SelOpt[];
  pubs: SelOpt[];
  authors: SelOpt[];
  action: (p: State, fd: FormData) => Promise<State>;
}) {
  const [v, setV] = useState(initial);
  const [state, formAction, pending] = useActionState(action, null);
  const [busy, setBusy] = useState("");
  const [upErr, setUpErr] = useState("");
  const imgRef = useRef<HTMLInputElement>(null);
  const banRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<CampaignValues>) => setV((x) => ({ ...x, ...p }));

  const onFile = async (key: "imageUrl" | "bannerUrl", f: File | undefined) => {
    if (!f) return;
    setUpErr("");
    setBusy(key);
    try {
      const small = await shrink(f, key === "imageUrl" ? 900 : 1600);
      const r = await upload(`banners/offer-${small.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, small, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ [key]: r.url } as Partial<CampaignValues>);
    } catch (e) {
      setUpErr(`ছবি আপলোড হয়নি: ${(e as Error).message}`);
    } finally {
      setBusy("");
      if (imgRef.current) imgRef.current.value = "";
      if (banRef.current) banRef.current.value = "";
    }
  };

  // সাধারণ ফাংশন হিসেবে ডাকা (কম্পোনেন্ট নয়) — না হলে প্রতিবার নতুন হয়ে ঘর হারায়
  const img = (k: "imageUrl" | "bannerUrl", label: string, hint: string, r: RefObject<HTMLInputElement | null>, cls: string) => (
    <div>
      <label className="label">{label}</label>
      <input ref={r} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(k, e.target.files?.[0])} />
      {v[k] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={v[k]} alt="" className={`mb-2 rounded border object-cover ${cls}`} />
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => r.current?.click()} disabled={Boolean(busy)} className="btn-outline flex-1 text-sm">
          {busy === k ? "আপলোড হচ্ছে…" : v[k] ? "ছবি বদলান" : "📷 ছবি দিন"}
        </button>
        {v[k] && (
          <button type="button" onClick={() => set({ [k]: "" } as Partial<CampaignValues>)} className="btn-outline text-sm text-red-600">
            ✕
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  );

  const scopeOpts = v.scope === "category" ? cats : v.scope === "publisher" ? pubs : v.scope === "author" ? authors : [];
  const codeCount = v.codes.split("\n").filter((x) => x.trim()).length;

  return (
    <form action={formAction} className="card max-w-4xl space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify(v)} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {upErr && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{upErr}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="label">ক্যাম্পেইনের নাম *</label>
          <input value={v.title} onChange={(e) => set({ title: e.target.value })} className="input w-full" placeholder="যেমন: শীতকালীন অফার" autoFocus />
        </div>
        <div>
          <label className="label">স্লাগ (লিংকে, ইংরেজিতে)</label>
          <input
            value={v.slug}
            onChange={(e) => {
              set({ slug: slugOf(e.target.value) });
            }}
            className="input w-full font-mono text-sm"
            placeholder="winter-offer"
          />
        </div>
      </div>

      <fieldset className="rounded-lg border p-3">
        <legend className="px-1 text-sm font-semibold">ধরন</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {KINDS.map((k) => (
            <label key={k.v} className={`cursor-pointer rounded-lg border-2 p-3 text-sm ${v.kind === k.v ? "border-brand bg-brand/5" : "border-gray-200"}`}>
              <input type="radio" name="_kind" className="sr-only" checked={v.kind === k.v} onChange={() => set({ kind: k.v, color: v.color === DEF_COLOR[v.kind] ? DEF_COLOR[k.v] : v.color })} />
              <div className="font-semibold">
                {k.icon} {k.t}
              </div>
              <div className="text-xs text-gray-500">{k.d}</div>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">কোন বই, কত ছাড়</legend>
        <div>
          <label className="label">কোন বইগুলো</label>
          <select value={v.scope} onChange={(e) => set({ scope: e.target.value, scopeId: "" })} className="input w-full">
            {SCOPES.map((x) => (
              <option key={x.v} value={x.v}>
                {x.t}
              </option>
            ))}
          </select>
        </div>
        {scopeOpts.length > 0 || ["category", "publisher", "author"].includes(v.scope) ? (
          <div>
            <label className="label">{v.scope === "category" ? "ক্যাটাগরি" : v.scope === "publisher" ? "প্রকাশনী" : "লেখক"} *</label>
            <SearchSelect name="_scope" placeholder="খুঁজে বাছুন…" options={scopeOpts} value={v.scopeId} onChange={(x) => set({ scopeId: x })} />
          </div>
        ) : (
          <div />
        )}
        <div>
          <label className="label">ছাড় % {v.kind === "freeship" && "(ঐচ্ছিক)"}</label>
          <input value={v.discountPct} onChange={(e) => set({ discountPct: e.target.value })} inputMode="decimal" className="input w-full" placeholder="যেমন 30" />
          <p className="mt-1 text-xs text-gray-500">বইয়ের মূল দাম থেকে। বইয়ের নিজের অনলাইন ছাড় বেশি হলে সেটাই থাকবে। শুধু ওয়েবসাইটে — দোকানের বিক্রয়ে কোনো প্রভাব নেই।</p>
        </div>
        <div />
        {v.scope !== "all" && (
          <div className="md:col-span-2">
            <label className="label">
              {v.scope === "items" ? "বইয়ের কোড / বারকোড *" : "বাড়তি বা আলাদা ছাড়ের বই (ঐচ্ছিক)"} — প্রতি লাইনে একটা; আলাদা ছাড় দিতে: কোড | % {codeCount > 0 && <b className="text-brand">({codeCount}টা)</b>}
            </label>
            <textarea value={v.codes} onChange={(e) => set({ codes: e.target.value })} rows={6} className="input w-full font-mono text-sm" placeholder={"MYB4020\nMYB2983 | 45\n9789849..."} />
            <p className="mt-1 text-xs text-gray-500">যে ক্রমে লিখবেন, ওয়েবসাইটে সেভাবেই সাজানো থাকবে। % না দিলে উপরের ছাড়।</p>
          </div>
        )}
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">সময়</legend>
        <div>
          <label className="label">শুরু (খালি = এখনই)</label>
          <input type="datetime-local" value={v.startsAt} onChange={(e) => set({ startsAt: e.target.value })} className="input w-full" />
        </div>
        <div>
          <label className="label">শেষ (খালি = যতদিন চালু রাখবেন)</label>
          <input type="datetime-local" value={v.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className="input w-full" />
          <p className="mt-1 text-xs text-gray-500">শেষ সময় দিলে ওয়েবসাইটে কাউন্টডাউন দেখাবে, আর সময় শেষ হলে ছাড় নিজে থেকেই উঠে যাবে।</p>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">দেখতে কেমন</legend>
        <div>
          <label className="label">কার্ডের লেবেল (খালি = {KINDS.find((k) => k.v === v.kind)?.t})</label>
          <input value={v.badge} onChange={(e) => set({ badge: e.target.value })} className="input w-full" maxLength={40} placeholder="যেমন: শীতের অফার" />
        </div>
        <div>
          <label className="label">রং</label>
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => set({ color: c })} className={`h-7 w-7 rounded-full border-2 ${v.color === c ? "border-gray-900" : "border-white"}`} style={{ background: c }} aria-label={c} />
            ))}
            <input type="color" value={v.color} onChange={(e) => set({ color: e.target.value })} className="h-7 w-10" />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="label">এক লাইনের বর্ণনা (হেডারের নিচে)</label>
          <input value={v.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className="input w-full" placeholder="যেমন: বিশেষ দামে সীমিত কপি — স্টক শেষ হলেই অফার শেষ" />
        </div>
        <div className="md:col-span-2">
          <label className="label">বিস্তারিত (ক্যাম্পেইন পাতায়, ঐচ্ছিক)</label>
          <textarea value={v.description} onChange={(e) => set({ description: e.target.value })} rows={3} className="input w-full text-sm" placeholder="শর্ত, উপহার ইত্যাদি" />
        </div>
        {img("imageUrl", "অফারের ছবি (\"আজকের অফার\" পাতায়)", "চারকোনা ছবি, যেমন ১০৮০×১০৮০ — Facebook পোস্টের ছবিটাই দিতে পারেন।", imgRef, "h-32 w-32")}
        {img("bannerUrl", "চওড়া ব্যানার (ক্যাম্পেইন পাতার উপরে, ঐচ্ছিক)", "যেমন ১৬০০×৪০০। না দিলে রঙিন হেডার দেখাবে।", banRef, "h-20 w-full")}
      </fieldset>

      <div className="flex flex-wrap items-center gap-4 border-t pt-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} className="h-4 w-4" /> সক্রিয়
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.showHome} onChange={(e) => set({ showHome: e.target.checked })} className="h-4 w-4" /> হোমপেইজে সারি হিসেবে দেখাও
        </label>
        <Link href="/categories/campaigns" className="ml-auto text-sm text-gray-500 hover:underline">
          বাতিল
        </Link>
        <button disabled={pending || Boolean(busy) || !v.title.trim()} className="btn-primary px-6 py-2.5 disabled:opacity-50">
          {pending ? "সেভ হচ্ছে…" : "💾 সেভ করুন"}
        </button>
      </div>
      {v.showHome && <p className="-mt-2 text-xs text-gray-500">হোমপেইজের কোথায় বসবে, তা 🌐 ওয়েবসাইট সেকশন ট্যাবে ↑↓ দিয়ে ঠিক করবেন।</p>}
    </form>
  );
}
