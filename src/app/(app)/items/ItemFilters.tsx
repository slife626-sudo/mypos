"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { bs, Icon } from "@/components/bs";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";

type Init = {
  q: string;
  publisher_id: string;
  author_id: string;
  category_id: string;
  ecommerce: string;
  look_inside: string;
  min_price: string;
  max_price: string;
  stat: string;
};

async function load(level: string, pub: string, aut: string): Promise<SelOpt[]> {
  const p = new URLSearchParams({ level });
  if (pub) p.set("publisher_id", pub);
  if (level === "category" && aut) p.set("author_id", aut);
  try {
    const r = await fetch(`/api/items/filter-options?${p}`);
    return r.ok ? r.json() : [];
  } catch {
    return [];
  }
}

/** সার্চ ও ফিল্টার — প্রকাশনী বাছলে লেখক, লেখক বাছলে ক্যাটাগরির তালিকা ছোট হয় */
export function ItemFilters({ init }: { init: Init }) {
  const router = useRouter();
  const [pub, setPub] = useState(init.publisher_id);
  const [aut, setAut] = useState(init.author_id);
  const [cat, setCat] = useState(init.category_id);
  const [pubs, setPubs] = useState<SelOpt[]>([]);
  const [auts, setAuts] = useState<SelOpt[]>([]);
  const [cats, setCats] = useState<SelOpt[]>([]);

  useEffect(() => {
    load("publisher", "", "").then(setPubs);
  }, []);
  useEffect(() => {
    load("author", pub, "").then((l) => {
      setAuts(l);
      if (aut && !l.some((o) => String(o.id) === aut)) setAut("");
    });
  }, [pub]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load("category", pub, aut).then((l) => {
      setCats(l);
      if (cat && !l.some((o) => String(o.id) === cat)) setCat("");
    });
  }, [pub, aut]); // eslint-disable-line react-hooks/exhaustive-deps

  const lbl = "mb-2 block truncate text-[.95rem] font-semibold";

  return (
    <form
      className="mb-3 rounded-lg bg-white shadow-[0_.125rem_.25rem_rgba(0,0,0,.075)]"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const p = new URLSearchParams();
        for (const [k, v] of fd.entries()) if (String(v).trim()) p.set(k, String(v).trim());
        router.push(`/items${p.size ? "?" + p : ""}`);
      }}
    >
      <div className="p-4">
        {init.stat && <input type="hidden" name="stat" value={init.stat} />}
        <div className="grid grid-cols-12 items-end gap-2 xl:grid-cols-[minmax(0,2.3fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,.85fr)_minmax(0,.85fr)_minmax(0,1.5fr)]">
          <div className="col-span-12 lg:col-span-6 xl:col-span-1">
            <label className={lbl}>বই / লেখক / অনুবাদক / সম্পাদক / প্রকাশক</label>
            <div className="flex">
              <span className={`${bs.addon} rounded-r-none border-r-0`}>
                <Icon name="search" />
              </span>
              <input name="q" defaultValue={init.q} placeholder="নাম, লেখক, প্রকাশক বা কোড" className={`${bs.input} rounded-l-none`} />
            </div>
          </div>
          <div className="col-span-12 md:col-span-4 lg:col-span-2 xl:col-span-1">
            <label className={lbl}>প্রকাশনী</label>
            <SearchSelect name="publisher_id" placeholder="সব প্রকাশনী" options={pubs} value={pub} onChange={setPub} />
          </div>
          <div className="col-span-12 md:col-span-4 lg:col-span-2 xl:col-span-1">
            <label className={lbl}>লেখক</label>
            <SearchSelect name="author_id" placeholder="সব লেখক" options={auts} value={aut} onChange={setAut} />
          </div>
          <div className="col-span-12 md:col-span-4 lg:col-span-2 xl:col-span-1">
            <label className={lbl}>ক্যাটাগরি</label>
            <SearchSelect name="category_id" placeholder="সব ক্যাটাগরি" options={cats} value={cat} onChange={setCat} />
          </div>
          <div className="col-span-6 md:col-span-3 xl:col-span-1">
            <label className={lbl}>ইকমার্স</label>
            <select name="ecommerce" defaultValue={init.ecommerce} className={bs.select}>
              <option value="">সব</option>
              <option value="1">Yes</option>
              <option value="0">No</option>
            </select>
          </div>
          <div className="col-span-6 md:col-span-3 xl:col-span-1">
            <label className={lbl}>Look inside</label>
            <select name="look_inside" defaultValue={init.look_inside} className={bs.select}>
              <option value="">সব</option>
              <option value="1">Yes</option>
              <option value="0">No</option>
            </select>
          </div>
          <div className="col-span-12 md:col-span-6 xl:col-span-1">
            <label className={lbl}>দাম (Min – Max)</label>
            <div className="flex items-center gap-1">
              <input type="number" step="0.01" name="min_price" defaultValue={init.min_price} placeholder="Min" aria-label="Min Price" className={`${bs.input} min-w-0 px-2 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`} />
              <span className="text-[#6c757d]">–</span>
              <input type="number" step="0.01" name="max_price" defaultValue={init.max_price} placeholder="Max" aria-label="Max Price" className={`${bs.input} min-w-0 px-2 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`} />
            </div>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <button className={`${bs.btn} ${bs.primary}`}>
            <Icon name="search" /> Search
          </button>
          <button type="button" onClick={() => router.push("/items")} className={`${bs.btn} ${bs.secondary}`}>
            <Icon name="reset" /> Reset
          </button>
        </div>
      </div>
    </form>
  );
}
