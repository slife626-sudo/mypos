"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { BookPicker } from "../campaigns/BookPicker";
import type { CampBook } from "../campaigns/books";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { DEFAULT_TRUST, SECTION_LAYOUTS, SECTION_PLACEMENTS, SECTION_SORTS, SECTION_SOURCES, isItemSource, trustToText } from "@/lib/web-sections-shared";

type State = { error?: string } | null;
export type SectionValues = {
  titleBn: string;
  titleEn: string;
  slug: string;
  placement: string;
  source: string;
  categoryId: string;
  includeSub: boolean;
  sortBy: string;
  itemLimit: string;
  layout: string;
  inStockOnly: boolean;
  bannerUrl: string;
  linkUrl: string;
  startsOn: string;
  endsOn: string;
  active: boolean;
  /** হাতে বাছাই করা বই, দেখানোর ক্রমে */
  books: CampBook[];
  /** ভরসার স্ট্রিপ: "আইকন | শিরোনাম | নিচের লেখা" প্রতি লাইনে */
  trustText: string;
  /** ক্যাটাগরি গ্রিড: প্রতিটা বক্সে কয়টা সাব-ক্যাটাগরি; কলাম/বাক্স: প্রতিটায় কয়টা বই */
  gridChildren: string;
  /** উৎস = ক্যাম্পেইন */
  campaignId: string;
};
const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);

/** ওয়েবসাইট সেকশনের ফর্ম: কোথায় দেখাবে, কোন বই, কীভাবে সাজানো, কত দিন */
export function SectionEditor({
  initial,
  cats,
  camps = [],
  action,
}: {
  initial: SectionValues;
  cats: SelOpt[];
  camps?: SelOpt[];
  action: (p: State, fd: FormData) => Promise<State>;
}) {
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [state, formAction, pending] = useActionState(action, null);
  const set = (p: Partial<SectionValues>) => setV((x) => ({ ...x, ...p }));
  const items = isItemSource(v.source);
  const manual = v.source === "manual";
  const many = Number(v.itemLimit) || 12;
  // কলাম/বাক্স: বাছা ক্যাটাগরির ভেতরে সাব না থাকলে সেকশনে কিছুই আসে না
  const catPath = cats.find((c) => String(c.id) === v.categoryId)?.name;
  const noSubs = (v.source === "catrank" || v.source === "catbox") && catPath !== undefined && !cats.some((c) => c.name.startsWith(`${catPath} › `));
  const logoRef = useRef<HTMLInputElement>(null);
  const [upBusy, setUpBusy] = useState(false);
  const [upErr, setUpErr] = useState("");
  const onLogo = async (f: File | undefined) => {
    if (!f) return;
    setUpErr("");
    setUpBusy(true);
    try {
      const r = await upload(`banners/sec-${f.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, f, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ bannerUrl: r.url });
    } catch (e) {
      setUpErr(`ছবি আপলোড হয়নি: ${(e as Error).message}`);
    } finally {
      setUpBusy(false);
      if (logoRef.current) logoRef.current.value = "";
    }
  };
  const Opt = ({ list }: { list: readonly { v: string; bn: string }[] }) => (
    <>
      {list.map((o) => (
        <option key={o.v} value={o.v}>
          {o.bn}
        </option>
      ))}
    </>
  );
  return (
    <form
      // action= দিলে ভুলের পর ব্রাউজার ঘরগুলো রিসেট করে দেয় (বাছাই বদলে গেছে মনে হয়), তাই নিজে পাঠানো
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="card max-w-4xl space-y-4"
    >
      <input type="hidden" name="payload" value={JSON.stringify({ ...v, books: undefined, manualIds: v.books.map((b) => b.id) })} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label">শিরোনাম (বাংলা) *</label>
          <input value={v.titleBn} onChange={(e) => set({ titleBn: e.target.value })} className="input w-full" placeholder="যেমন: রমযানের বই" autoFocus />
        </div>
        <div>
          <label className="label">শিরোনাম (English)</label>
          <input value={v.titleEn} onChange={(e) => set({ titleEn: e.target.value, ...(slugTouched ? {} : { slug: slugOf(e.target.value) }) })} className="input w-full" placeholder="Ramadan books" />
        </div>
        <div>
          <label className="label">স্লাগ (লিংকে)</label>
          <input
            value={v.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set({ slug: slugOf(e.target.value) });
            }}
            className="input w-full font-mono text-sm"
            placeholder="ramadan-books"
          />
        </div>
      </div>

      <fieldset className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">{items ? "কোন বই দেখাবে" : "সেকশনে কী থাকবে"}</legend>
        <div>
          <label className="label">উৎস</label>
          <select value={v.source} onChange={(e) => set({ source: e.target.value, ...(e.target.value === "manual" ? { sortBy: "manual", itemLimit: String(Math.max(30, Number(v.itemLimit) || 0)) } : v.sortBy === "manual" ? { sortBy: "newest" } : {}) })} className="input w-full">
            <Opt list={SECTION_SOURCES} />
          </select>
        </div>
        {v.source === "hero" && (
          <p className="self-end rounded-lg bg-blue-50 p-3 text-sm text-blue-800 md:col-span-1">
            স্লাইডারের ছবি/লেখা আসবে <Link href="/categories/banners" className="font-semibold underline">🖼 ব্যানার</Link> ট্যাব থেকে — সেখানে যোগ করুন, ক্রম ঠিক করুন, তারিখ দিন।
          </p>
        )}
        {v.source === "trust" && (
          <div className="md:col-span-2">
            <label className="label">প্রতি লাইনে একটা: আইকন | শিরোনাম | নিচের লেখা</label>
            <textarea value={v.trustText} onChange={(e) => set({ trustText: e.target.value })} rows={5} className="input w-full text-sm" placeholder={trustToText(DEFAULT_TRUST)} />
            <p className="mt-1 text-xs text-gray-500">
              আইকনের নাম Bootstrap Icons থেকে (যেমন truck, journals, shield-check, cash-coin, telephone)। খালি রাখলে ডিফল্ট ৪টা দেখাবে।
            </p>
          </div>
        )}
        {v.source === "catgrid" && (
          <>
            <div>
              <label className="label">কোন ক্যাটাগরিগুলো</label>
              <SearchSelect name="_cat" placeholder="খালি = ফিচার্ড টিক দেওয়া সব" options={cats} value={v.categoryId} onChange={(x) => set({ categoryId: x })} />
              <p className="mt-1 text-xs text-gray-500">খালি রাখলে ক্যাটাগরিতে &quot;ফিচার্ড&quot; টিক দেওয়াগুলো; একটা বাছলে তার সাব-ক্যাটাগরিগুলো বক্স হবে।</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">কয়টা বক্স</label>
                <input type="number" min={1} max={30} value={v.itemLimit} onChange={(e) => set({ itemLimit: e.target.value })} className="input w-full" />
              </div>
              <div>
                <label className="label">প্রতি বক্সে সাব</label>
                <input type="number" min={0} max={12} value={v.gridChildren} onChange={(e) => set({ gridChildren: e.target.value })} className="input w-full" />
              </div>
            </div>
          </>
        )}
        {(v.source === "catrank" || v.source === "catbox") && (
          <>
            <div>
              <label className="label">কোন ক্যাটাগরির সাব-ক্যাটাগরিগুলো</label>
              <SearchSelect name="_cat" placeholder="খালি = ফিচার্ড টিক দেওয়া ক্যাটাগরি" options={cats} value={v.categoryId} onChange={(x) => set({ categoryId: x })} />
              <p className="mt-1 text-xs text-gray-500">প্রতিটা সাব-ক্যাটাগরি একটা {v.source === "catrank" ? "কলাম (১, ২, ৩… নম্বরসহ)" : "বাক্স"} হবে; ভেতরে নিচের &quot;সাজানো&quot; অনুযায়ী বই।</p>
              {noSubs && (
                <p role="alert" className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
                  এই ক্যাটাগরির ভেতরে কোনো সাব-ক্যাটাগরি নেই, তাই হোমপেইজে কিছুই আসবে না।{" "}
                  <button type="button" onClick={() => set({ source: "category", itemLimit: "12" })} className="font-semibold underline">
                    এই ক্যাটাগরির বই দেখাও
                  </button>
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">কয়টা {v.source === "catrank" ? "কলাম" : "বাক্স"}</label>
                <input type="number" min={1} max={20} value={v.itemLimit} onChange={(e) => set({ itemLimit: e.target.value })} className="input w-full" />
              </div>
              <div>
                <label className="label">প্রতিটায় বই</label>
                <input type="number" min={2} max={8} value={v.gridChildren} onChange={(e) => set({ gridChildren: e.target.value })} className="input w-full" />
              </div>
            </div>
            <div>
              <label className="label">সাজানো</label>
              <select value={v.sortBy} onChange={(e) => set({ sortBy: e.target.value })} className="input w-full">
                <Opt list={SECTION_SORTS.filter((x) => x.v !== "manual")} />
              </select>
            </div>
          </>
        )}
        {(v.source === "authors" || v.source === "publishers") && (
          <div>
            <label className="label">কয়জন</label>
            <input type="number" min={1} max={60} value={v.itemLimit} onChange={(e) => set({ itemLimit: e.target.value })} className="input w-full" />
            <p className="mt-1 text-xs text-gray-500">
              {v.source === "authors" ? "লেখক" : "প্রকাশনী"}র পাতায় &quot;জনপ্রিয়&quot; টিক দেওয়াগুলো আগে, তারপর যাদের অনলাইনে বই বেশি। ছবি ও পরিচিতিও সেখান থেকে।{" "}
              <Link href={v.source === "authors" ? "/catalog/authors" : "/catalog/publications"} className="text-brand underline">
                তালিকা খুলুন
              </Link>
            </p>
          </div>
        )}
        {items && (
          <>
          {v.source === "category" && (
            <div>
              <label className="label">ক্যাটাগরি *</label>
              <SearchSelect name="_cat" placeholder="খুঁজে বাছুন…" options={cats} value={v.categoryId} onChange={(x) => set({ categoryId: x })} />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={v.includeSub} onChange={(e) => set({ includeSub: e.target.checked })} /> সব সাব-ক্যাটাগরির বইসহ
              </label>
            </div>
          )}
          {v.source === "campaign" && (
            <div>
              <label className="label">ক্যাম্পেইন *</label>
              <SearchSelect name="_camp" placeholder={camps.length ? "বাছুন…" : "আগে ক্যাম্পেইন ট্যাবে বানান"} options={camps} value={v.campaignId} onChange={(x) => set({ campaignId: x })} />
              <p className="mt-1 text-xs text-gray-500">
                হেডারের রং, লেবেল, কাউন্টডাউন আসবে ক্যাম্পেইন থেকে।{" "}
                <Link href="/categories/campaigns" className="text-brand underline">
                  ক্যাম্পেইন ট্যাব
                </Link>
              </p>
            </div>
          )}
          {v.source === "manual" && (
            <div className="md:col-span-2">
              <BookPicker plain lines={v.books.map((book) => ({ book, pct: "" }))} onChange={(l) => set({ books: l.map((x) => x.book) })} />
              {v.books.length > 1 && v.sortBy !== "manual" && (
                <p className="mt-2 text-sm text-amber-800">
                  নিচে &quot;সাজানো&quot; অন্য কিছু বাছা, তাই এই ক্রমে দেখাবে না।{" "}
                  <button type="button" onClick={() => set({ sortBy: "manual" })} className="font-semibold underline">
                    এই ক্রমেই দেখাও
                  </button>
                </p>
              )}
              {v.books.length > many && (
                <p className="mt-2 text-sm text-amber-800">
                  বেছেছেন {v.books.length.toLocaleString("bn-BD")}টা, কিন্তু &quot;কয়টা বই&quot; ঘরে {many.toLocaleString("bn-BD")}, তাই বাকিগুলো হোমপেইজে আসবে না।
                </p>
              )}
            </div>
          )}
          <div>
            <label className="label">সাজানো</label>
            <select value={v.sortBy} onChange={(e) => set({ sortBy: e.target.value })} className="input w-full">
              <Opt list={manual ? SECTION_SORTS : SECTION_SORTS.filter((x) => x.v !== "manual" || v.source === "campaign" || v.sortBy === "manual")} />
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">কয়টা বই</label>
              <input type="number" min={1} max={60} value={v.itemLimit} onChange={(e) => set({ itemLimit: e.target.value })} className="input w-full" />
            </div>
            <label className="mt-6 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={v.inStockOnly} onChange={(e) => set({ inStockOnly: e.target.checked })} className="h-4 w-4" /> শুধু স্টকে থাকা
            </label>
          </div>
          </>
        )}
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">কোথায় ও কীভাবে</legend>
        <div>
          <label className="label">ওয়েবসাইটের কোথায়</label>
          <select value={v.placement} onChange={(e) => set({ placement: e.target.value })} className="input w-full">
            <Opt list={SECTION_PLACEMENTS} />
          </select>
          {v.placement === "category" && <p className="mt-1 text-xs text-gray-500">উপরে বাছাই করা ক্যাটাগরির পাতায় দেখাবে।</p>}
        </div>
        <div className={v.source === "hero" || v.source === "trust" ? "hidden" : ""}>
          <label className="label">দেখতে কেমন</label>
          <select value={v.layout} onChange={(e) => set({ layout: e.target.value })} className="input w-full">
            <Opt list={SECTION_LAYOUTS} />
          </select>
        </div>
        <div className={["hero", "trust", "catgrid", "campaign"].includes(v.source) ? "hidden" : ""}>
          <label className="label">শিরোনামের লোগো/ছবি (ঐচ্ছিক)</label>
          <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
          <div className="flex items-center gap-2">
            {v.bannerUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.bannerUrl} alt="" className="h-10 w-auto rounded border bg-white p-0.5" />
            )}
            <button type="button" onClick={() => logoRef.current?.click()} disabled={upBusy} className="btn-outline text-sm">
              {upBusy ? "আপলোড হচ্ছে…" : v.bannerUrl ? "বদলান" : "📷 ছবি দিন"}
            </button>
            {v.bannerUrl && (
              <button type="button" onClick={() => set({ bannerUrl: "" })} className="btn-outline text-sm text-red-600">
                ✕
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">দিলে শিরোনাম মাঝখানে আসবে: [ছবি] | শিরোনাম — যেমন বইমেলার লোগো।</p>
          {upErr && <p className="mt-1 text-xs text-red-600">{upErr}</p>}
        </div>
        <div>
          <label className="label">&quot;সব দেখুন&quot; লিংক (ঐচ্ছিক)</label>
          <input value={v.linkUrl} onChange={(e) => set({ linkUrl: e.target.value })} className="input w-full" placeholder="খালি থাকলে ক্যাটাগরি পাতা" />
        </div>
        <div>
          <label className="label">শুরু (ঐচ্ছিক)</label>
          <input type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} className="input w-full" />
        </div>
        <div>
          <label className="label">শেষ (ঐচ্ছিক — যেমন ঈদের অফার)</label>
          <input type="date" value={v.endsOn} onChange={(e) => set({ endsOn: e.target.value })} className="input w-full" />
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} className="h-4 w-4" /> সক্রিয়
        </label>
        <Link href="/categories/sections" className="ml-auto text-sm text-gray-500 hover:underline">
          বাতিল
        </Link>
        <button disabled={pending || !v.titleBn.trim()} className="btn-primary px-6 py-2.5 disabled:opacity-50">
          {pending ? "সেভ হচ্ছে…" : "💾 সেভ করুন"}
        </button>
      </div>
    </form>
  );
}
