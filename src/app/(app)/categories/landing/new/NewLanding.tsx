"use client";

import { useActionState, useMemo, useState } from "react";
import { PAGE_TEMPLATES } from "@/lib/landing-presets";
import type { LpDoc } from "@/lib/landing-shared";
import { createLanding } from "../../landing-actions";
import { ItemPicker } from "../builder/ItemPicker";
import { MiniPage } from "../builder/Mini";

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 110);

export function NewLanding({ mine, shopUrl }: { mine: { id: number; name: string; doc: LpDoc }[]; shopUrl: string }) {
  const [state, action, pending] = useActionState(createLanding, null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const [tpl, setTpl] = useState("book");
  const [item, setItem] = useState(0);
  const cards = useMemo(
    () => [
      ...PAGE_TEMPLATES.map((t) => ({ key: t.key, bn: t.bn, desc: t.desc, doc: t.make(null), book: t.book })),
      ...mine.map((m) => ({ key: `my-${m.id}`, bn: m.name, desc: "আপনার রাখা টেমপ্লেট", doc: m.doc, book: false })),
    ],
    [mine],
  );
  const cur = cards.find((c) => c.key === tpl);
  return (
    <form action={action} className="space-y-4">
      {state?.error && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <div className="card grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="lp-title" className="label">
            পেইজের নাম *
          </label>
          <input
            id="lp-title"
            name="title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!touched) setSlug(slugOf(e.target.value));
            }}
            required
            maxLength={150}
            autoFocus
            className="input"
            placeholder="যেমন: রমজান অফার"
          />
        </div>
        <div>
          <label htmlFor="lp-slug" className="label">
            লিংকের নাম (ইংরেজিতে)
          </label>
          <input
            id="lp-slug"
            name="slug"
            value={slug}
            onChange={(e) => {
              setTouched(true);
              setSlug(slugOf(e.target.value));
            }}
            className="input font-mono"
            placeholder="ramadan-offer"
          />
          <p className="mt-1 text-xs break-all text-gray-500">
            {shopUrl}/lp/{slug || "…"} {!slug && "(খালি রাখলে নিজে একটা বসবে, পরে বদলানো যায়)"}
          </p>
        </div>
      </div>
      <fieldset>
        <legend className="mb-2 font-semibold">কোনটা দিয়ে শুরু করবেন</legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {cards.map((c) => (
            <label key={c.key} className={`flex cursor-pointer flex-col overflow-hidden rounded-lg border-2 bg-white ${tpl === c.key ? "border-brand" : "border-gray-200 hover:border-gray-400"}`}>
              <input type="radio" name="tpl" value={c.key} checked={tpl === c.key} onChange={() => setTpl(c.key)} className="sr-only" />
              <span className="block h-44 overflow-hidden border-b border-gray-200 bg-gray-50">{c.doc.secs.length ? <MiniPage doc={c.doc} /> : <span className="grid h-full place-items-center text-3xl text-gray-300">＋</span>}</span>
              <span className="p-2.5">
                <span className="block text-sm font-semibold">{c.bn}</span>
                <span className="block text-xs leading-snug text-gray-500">{c.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {cur?.book && (
        <div className="card max-w-xl">
          <p className="label">কোন বই (ঐচ্ছিক)</p>
          <ItemPicker value={item ? [item] : []} onChange={(l) => setItem(l[0] ?? 0)} />
          <p className="mt-1.5 text-xs text-gray-500">বাছলে নাম, প্রচ্ছদ, দাম আর অর্ডার ফর্ম নিজে থেকেই বসে যাবে।</p>
        </div>
      )}
      <input type="hidden" name="item" value={cur?.book ? item : 0} />
      <button disabled={pending || !title.trim()} className="btn-primary px-6 py-2.5 disabled:opacity-50">
        {pending ? "বানানো হচ্ছে…" : "পেইজ বানান ও সাজাতে যান"}
      </button>
    </form>
  );
}
