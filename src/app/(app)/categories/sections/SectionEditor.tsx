"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { SECTION_LAYOUTS, SECTION_PLACEMENTS, SECTION_SORTS, SECTION_SOURCES } from "@/lib/web-sections-shared";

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
  manualCodes: string;
};
const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);

/** ওয়েবসাইট সেকশনের ফর্ম: কোথায় দেখাবে, কোন বই, কীভাবে সাজানো, কত দিন */
export function SectionEditor({ initial, cats, action }: { initial: SectionValues; cats: SelOpt[]; action: (p: State, fd: FormData) => Promise<State> }) {
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [state, formAction, pending] = useActionState(action, null);
  const set = (p: Partial<SectionValues>) => setV((x) => ({ ...x, ...p }));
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
    <form action={formAction} className="card max-w-4xl space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify(v)} />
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
        <legend className="px-1 text-sm font-semibold">কোন বই দেখাবে</legend>
        <div>
          <label className="label">উৎস</label>
          <select value={v.source} onChange={(e) => set({ source: e.target.value })} className="input w-full">
            <Opt list={SECTION_SOURCES} />
          </select>
        </div>
        {v.source === "category" && (
          <div>
            <label className="label">ক্যাটাগরি *</label>
            <SearchSelect name="_cat" placeholder="খুঁজে বাছুন…" options={cats} value={v.categoryId} onChange={(x) => set({ categoryId: x })} />
            <label className="mt-1 flex items-center gap-2 text-xs">
              <input type="checkbox" checked={v.includeSub} onChange={(e) => set({ includeSub: e.target.checked })} /> সব সাব-ক্যাটাগরির বইসহ
            </label>
          </div>
        )}
        {v.source === "manual" && (
          <div className="md:col-span-2">
            <label className="label">বইয়ের কোড বা বারকোড — প্রতি লাইনে একটা (যে ক্রমে লিখবেন সেভাবেই দেখাবে)</label>
            <textarea value={v.manualCodes} onChange={(e) => set({ manualCodes: e.target.value })} rows={6} className="input w-full font-mono text-sm" placeholder={"MYB4020\nMYB2983\n9789849..."} />
          </div>
        )}
        <div>
          <label className="label">সাজানো</label>
          <select value={v.sortBy} onChange={(e) => set({ sortBy: e.target.value })} className="input w-full">
            <Opt list={SECTION_SORTS} />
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
        <div>
          <label className="label">দেখতে কেমন</label>
          <select value={v.layout} onChange={(e) => set({ layout: e.target.value })} className="input w-full">
            <Opt list={SECTION_LAYOUTS} />
          </select>
        </div>
        <div>
          <label className="label">ব্যানার ছবির লিংক (ঐচ্ছিক)</label>
          <input value={v.bannerUrl} onChange={(e) => set({ bannerUrl: e.target.value })} className="input w-full" placeholder="https://…" />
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
