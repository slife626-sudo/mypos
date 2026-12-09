"use client";

import { useState } from "react";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";

/** লেখক/প্রকাশনী মিলিয়ে দেওয়া: কোনটার সাথে মেলাবেন বাছাই → সব বই সেখানে যায়, এটা মুছে যায় */
export function MergeForm({ action, options, lang, name }: { action: (fd: FormData) => Promise<void>; options: SelOpt[]; lang: "bn" | "en"; name: string }) {
  const bn = lang === "bn";
  const [target, setTarget] = useState("");
  const tName = options.find((o) => String(o.id) === target)?.name ?? "";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!target || !confirm(bn ? `"${name}"-এর সব বই "${tName}"-এর নামে যাবে, আর "${name}" মুছে যাবে। ঠিক আছে?` : `Move all books to "${tName}" and delete "${name}"?`)) e.preventDefault();
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="min-w-[260px] flex-1">
        <label className="label">{bn ? "কোনটার সাথে মিলিয়ে দেবেন (সঠিক নামটা বাছুন)" : "Merge into (pick the correct one)"}</label>
        <SearchSelect name="target" placeholder={bn ? "খুঁজে বাছুন…" : "Search…"} options={options} value={target} onChange={setTarget} />
      </div>
      <button disabled={!target} className="btn-primary bg-amber-600 hover:bg-amber-700 disabled:opacity-50">
        ⇢ {bn ? "মিলিয়ে দিন ও এটা মুছুন" : "Merge & delete this"}
      </button>
    </form>
  );
}
