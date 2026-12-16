"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { bs, Floating, FloatingSelect, floatingInput, floatingSelect, Icon, Switch } from "@/components/bs";
import { TIERS } from "@/lib/tiers";
import { DescEditor } from "./DescEditor";
import { PackageCard } from "./PackageCard";
import { VariantsCard } from "./VariantsCard";
import { BINDINGS, COUNTRIES, LANGUAGES, UNITS, type ItemFormData, type ItemFormOptions, type SaveResult } from "./types";
import type { FieldDef } from "@/lib/category-fields-shared";
import { CustomFields } from "./CustomFields";

type ToastT = { msg: string; type: "success" | "warning" | "danger" } | null;

const todayStr = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const fileName = (u: string | null) => (u ? decodeURIComponent(u.split("/").pop() ?? u) : "");

/** বড় ছবি ছোট করে WEBP বানানো (সর্বোচ্চ ১২০০px) */
async function shrinkImage(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" }) : file;
  } catch {
    return file;
  }
}

const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";

/* ───── চিপ ইনপুট (ক্যাটাগরি, ট্যাগ) ───── */
/** "বই › ইসলামী বই › হাদীস" → "হাদীস" */
const leafName = (path: string) => path.split("›").pop()?.trim() || path;

/** দ্বিতীয়, তৃতীয়… নাম (লেখক/অনুবাদক/সম্পাদক/প্রকাশনী) — প্রথম ঘরের নিচে */
function MoreNames({ list, set, dl, label }: { list: string[]; set: (l: string[]) => void; dl: string; label: string }) {
  return (
    <div className="mt-1 space-y-1">
      {list.map((v, i) => (
        <div key={i} className="flex gap-1">
          <input
            value={v}
            onChange={(e) => set(list.map((x, k) => (k === i ? e.target.value : x)))}
            list={dl}
            placeholder={`আরেকজন ${label}`}
            className={`${bs.inputSm} flex-1`}
            autoFocus={!v}
          />
          <button type="button" onClick={() => set(list.filter((_, k) => k !== i))} className="px-2 text-[#dc3545]" title="সরান">
            ×
          </button>
        </div>
      ))}
      {list.length < 8 && (
        <button type="button" onClick={() => set([...list, ""])} className="text-xs text-[#0d6efd] hover:underline">
          ＋ আরও {label}
        </button>
      )}
    </div>
  );
}

function Chips({
  list,
  setList,
  placeholder,
  color,
  datalist,
  leaf = false,
}: {
  list: string[];
  setList: (l: string[]) => void;
  placeholder: string;
  color: string;
  datalist?: string;
  /** ক্যাটাগরি: চিপে শুধু শেষ নাম (হাদীস), পুরো পথ মাউস রাখলে */
  leaf?: boolean;
}) {
  const [v, setV] = useState("");
  const add = () => {
    const t = v.trim();
    if (t && !list.includes(t)) setList([...list, t]);
    setV("");
  };
  return (
    <>
      <div className="mb-2 flex">
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          list={datalist}
          className={`${bs.input} rounded-r-none`}
        />
        <button type="button" onClick={add} className={`${bs.btn} ${bs.outSecondary} rounded-l-none whitespace-nowrap`}>
          <Icon name="plus" /> Add
        </button>
      </div>
      <div>
        {list.map((t, i) => (
          <span key={t} title={t} className={`mr-1 mb-[.35rem] inline-flex items-center gap-[.3rem] rounded-[.3rem] px-[.45rem] py-[.15rem] text-[.8rem] font-medium text-white ${color}`}>
            {leaf ? leafName(t) : t}
            <button type="button" onClick={() => setList(list.filter((_, j) => j !== i))} aria-label="Remove" className="leading-none opacity-80 hover:opacity-100">
              ×
            </button>
          </span>
        ))}
      </div>
    </>
  );
}

function OptRow({ title, desc, children, first }: { title: React.ReactNode; desc: string; children: React.ReactNode; first?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-[.6rem] ${first ? "" : "border-t border-[#eceef1]"}`}>
      <div>
        <div className="text-[.9rem] font-medium">{title}</div>
        <div className="text-[.75rem] text-[#6b7280]">{desc}</div>
      </div>
      {children}
    </div>
  );
}

function CardHead({ icon, title, sub }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; sub?: string }) {
  return (
    <div className={bs.cardHeader}>
      <p className={bs.cardTitle}>
        <Icon name={icon} className="mr-[.4rem] text-[#0d6efd]" />
        {title}
      </p>
      {sub && <p className={bs.cardSub}>{sub}</p>}
    </div>
  );
}

export function ItemEditor({
  initial,
  options,
  save,
  remove,
  canDelete = true,
  shopUrl = "",
  copiedFrom,
}: {
  initial: ItemFormData;
  options: ItemFormOptions;
  /** ওয়েবসাইটের ঠিকানা (SHOP_HOSTS) — "Online" চাপলে সেখানে বইয়ের পাতা */
  shopUrl?: string;
  /** ডুপ্লিকেট: কোন আইটেম থেকে কপি */
  copiedFrom?: { id: number; name: string };
  save: (prev: SaveResult, fd: FormData) => Promise<SaveResult>;
  remove: (id: number) => Promise<{ deleted: boolean; archived: boolean }>;
  /** ডিলিটের পারমিশন না থাকলে মোছার বাটন লুকানো */
  canDelete?: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<ItemFormData>(initial);
  const up = (patch: Partial<ItemFormData>) => setF((s) => ({ ...s, ...patch }));
  const isNew = f.id === null;

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initial.imageUrl);
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [ebookFile, setEbookFile] = useState<File | null>(null);
  const [applyVariants, setApplyVariants] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toastV, setToastV] = useState<ToastT>(null);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial));
  const [state, formAction, pending] = useActionState(save, null);
  const formRef = useRef<HTMLFormElement>(null);

  const toast = (msg: string, type: "success" | "warning" | "danger" = "success") => setToastV({ msg, type });
  useEffect(() => {
    if (!toastV) return;
    const t = setTimeout(() => setToastV(null), 3500);
    return () => clearTimeout(t);
  }, [toastV]);

  const dirty = useMemo(() => JSON.stringify(f) !== baseline || !!photoFile || !!sampleFile || !!ebookFile, [f, baseline, photoFile, sampleFile, ebookFile]);

  // সেভের ফলাফল
  useEffect(() => {
    if (!state) return;
    if ("error" in state) toast(state.error, "danger");
    else {
      toast(state.created ? "নতুন আইটেম সেভ হয়েছে" : "সেভ হয়েছে");
      setPhotoFile(null);
      setSampleFile(null);
      setEbookFile(null);
      if (state.created) router.replace(`/items/${state.id}`);
      else {
        setBaseline(JSON.stringify(f));
        router.refresh();
      }
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // পেইজ ছাড়ার আগে সতর্কতা
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // Ctrl+S = সেভ
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // তালিকায় ফেরার ঠিকানা: আগের ফিল্টার/পেইজ + এই আইটেম হাইলাইট
  const [listUrl, setListUrl] = useState("/items");
  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem("wil_list_qs") ?? "";
    } catch {}
    const p = new URLSearchParams(saved.replace(/^\?/, ""));
    if (!isNew && f.sku) p.set("hl", f.sku);
    setListUrl("/items" + (p.size ? "?" + p : ""));
  }, [isNew, f.sku]);

  const onBack = (e: React.MouseEvent) => {
    if (dirty && !confirm("সেভ না করা পরিবর্তন আছে। তবুও Items তালিকায় ফিরে যাবেন?")) e.preventDefault();
  };

  const putFile = async (file: File, kind: string) => {
    const r = await upload(`items/${kind}_${safeName(file.name)}`, file, { access: "public", handleUploadUrl: "/api/blob/upload" });
    return r.url;
  };

  const [galleryBusy, setGalleryBusy] = useState(false);
  /** গ্যালারির ছবি সাথে সাথে আপলোড (ছোট করে) */
  const addGallery = async (files: FileList | null) => {
    if (!files?.length) return;
    setGalleryBusy(true);
    try {
      const room = 5 - f.gallery.length;
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, room)) urls.push(await putFile(await shrinkImage(file), "gallery"));
      setF((x) => ({ ...x, gallery: [...x.gallery, ...urls].slice(0, 5) }));
    } catch (err) {
      toast("ছবি আপলোড হয়নি: " + (err as Error).message, "danger");
    } finally {
      setGalleryBusy(false);
    }
  };
  const moveGallery = (i: number, d: number) => {
    const g = [...f.gallery];
    [g[i], g[i + d]] = [g[i + d], g[i]];
    up({ gallery: g });
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending || uploading) return;
    const data: ItemFormData = { ...f };
    if (applyVariants) {
      const price = Number(f.salePrice) || 0;
      data.variants = f.variants.map((v) => ({ ...v, price, tiers: { ...f.tiers } }));
      up({ variants: data.variants });
    }
    try {
      if (photoFile || sampleFile || ebookFile) {
        setUploading(true);
        if (photoFile) data.imageUrl = await putFile(await shrinkImage(photoFile), "photo");
        if (sampleFile) data.samplePdfUrl = await putFile(sampleFile, "sample");
        if (ebookFile && data.ebook === "YES") data.ebookUrl = await putFile(ebookFile, "ebook");
        up({ imageUrl: data.imageUrl, samplePdfUrl: data.samplePdfUrl, ebookUrl: data.ebookUrl });
      }
    } catch (err) {
      setUploading(false);
      toast("ফাইল আপলোড হয়নি — Vercel-এ Blob স্টোর যুক্ত আছে কিনা দেখুন। " + (err as Error).message, "danger");
      return;
    }
    setUploading(false);
    const fd = new FormData();
    fd.set("payload", JSON.stringify(data));
    startTransition(() => formAction(fd));
  };

  const onDelete = async () => {
    if (!f.id || !confirm("এই আইটেমটি মুছে ফেলবেন? এটা ফেরত আনা যাবে না।")) return;
    const r = await remove(f.id);
    toast(r.archived ? "এই আইটেমে লেনদেন আছে, তাই মুছে না ফেলে বন্ধ (Closed) করা হয়েছে" : "আইটেম মুছে ফেলা হয়েছে", r.archived ? "warning" : "danger");
    setBaseline(JSON.stringify(f));
    setTimeout(() => router.push(listUrl.replace(/([?&])hl=[^&]*&?/, "$1").replace(/[?&]$/, "")), 1200);
  };

  const ebookOn = f.ebook === "YES";
  // মূল ক্যাটাগরি অনুযায়ী কোন ঘর দেখাবে (পূর্ণ পথ, না হলে শেষ নামের মিল)
  const catCfg = useMemo(() => {
    const t = f.mainCategory.replace(/\s+/g, " ").trim();
    const all = options.catConfigs ?? {};
    const hit = all[t] ?? Object.entries(all).find(([k]) => k.endsWith(` › ${t}`))?.[1];
    if (hit) return hit;
    // কনফিগ নেই এমন ক্যাটাগরি = সব বই-ফিল্ড, বাড়তি ফিল্ড নেই; তবে উপরের কোনো ধাপের সেটআপ থাকলে সেটা
    const parts = t.split("›").map((x) => x.trim());
    for (let n = parts.length - 1; n > 0; n--) {
      const up2 = all[parts.slice(0, n).join(" › ")];
      if (up2) return { builtin: up2.builtin, fields: up2.fields };
    }
    return { builtin: null as string[] | null, fields: [] as FieldDef[] };
  }, [f.mainCategory, options.catConfigs]);
  const show = (k: string) => !catCfg.builtin || catCfg.builtin.includes(k);
  const busy = pending || uploading;
  const cats = [f.mainCategory, ...f.extraCategories].filter(Boolean);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="-mx-4 -mt-4 text-[.95rem] text-[#212529] md:-mt-6">
      <datalist id="dlPersons">
        {options.persons.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <datalist id="dlPublishers">
        {options.publishers.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <datalist id="dlCategories">
        {options.categories.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* ───── PAGE HEADER ───── */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[#e5e7eb] bg-white px-3 py-[.55rem]">
        <Link href={listUrl} onClick={onBack} className="text-[.85rem] text-[#6b7280] no-underline">
          <Icon name="back" /> Items
        </Link>
        <div>
          <h1 className="m-0 text-[1.15rem] font-semibold">{isNew ? (copiedFrom ? "Duplicate Item" : "Add New Item") : f.name || "—"}</h1>
          {copiedFrom && (
            <div className="mt-1 inline-block rounded-full bg-[#d1e7dd] px-[.7em] py-[.25em] text-[.75rem] font-semibold text-[#0f5132]">
              ⧉ কপি:{" "}
              <a href={`/items/${copiedFrom.id}`} className="text-inherit underline">
                {copiedFrom.name}
              </a>{" "}
              — নাম, নতুন বারকোড আর ছবি দেখে সেভ করুন
            </div>
          )}
          {!isNew && (
            <div className="flex flex-wrap items-center gap-[.45rem] text-[.78rem] text-[#6b7280]">
              <span>
                Code <code className="rounded-[3px] bg-[#f1f3f5] px-[.35rem] py-[.05rem] text-[.72rem] text-[#495057]">{initial.sku}</code>
              </span>
              <span>
                <Icon name="folder" /> {cats[0] ? leafName(cats[0]) : "—"}
              </span>
              {initial.isEcommerce && initial.id && (
                <a
                  href={shopUrl ? `${shopUrl}/product/${initial.id}` : `/shop/product/${initial.id}`}
                  target="_blank"
                  rel="noopener"
                  title="ওয়েবসাইটে এই বইয়ের পাতা খুলুন"
                  className="inline-flex items-center gap-1 rounded-full bg-[#4c8dff] px-[.65em] py-[.35em] text-[.68rem] font-bold text-white no-underline hover:bg-[#2f6fe0]"
                >
                  <Icon name="globe" /> Online ↗
                </a>
              )}
              <a href="#variants" className="text-[#0d6efd] no-underline">
                <Icon name="barcode" /> Variants &amp; barcodes
              </a>
            </div>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[.72rem] text-[#6b7280]">
            <kbd className="rounded bg-[#212529] px-[.3rem] py-[.12rem] text-[.62rem] text-white">Ctrl</kbd>+
            <kbd className="rounded bg-[#212529] px-[.3rem] py-[.12rem] text-[.62rem] text-white">S</kbd> saves
          </span>
          {!isNew && canDelete && (
            <button type="button" onClick={onDelete} className={`${bs.btn} ${bs.outDanger}`} title="Delete item">
              <Icon name="trash" />
            </button>
          )}
          <Link href={listUrl} onClick={onBack} className={`${bs.btn} ${bs.light}`}>
            Cancel
          </Link>
          <button type="submit" disabled={busy} className={`${bs.btn} ${bs.primary}`}>
            <Icon name="check" /> {uploading ? "আপলোড হচ্ছে…" : pending ? "সেভ হচ্ছে…" : isNew ? "Save item" : "Save changes"}
          </button>
        </div>
      </div>

      <div className="px-3 py-4">
        <div className="grid grid-cols-12 gap-4">
          {/* ═════════ LEFT ═════════ */}
          <div className="col-span-12 lg:col-span-8">
            {/* Basic information */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="doc" title="Basic information" />
              <div className="p-4">
                <div className="mb-3">
                  <label className={bs.label} htmlFor="item_name">
                    Item name <span className="text-[#dc3545]">*</span>
                  </label>
                  <input id="item_name" value={f.name} onChange={(e) => up({ name: e.target.value })} required maxLength={300} className={bs.input} />
                </div>
                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-6 lg:col-span-3">
                    <label className={bs.label} htmlFor="item_code">
                      Item code {!isNew && <span className="text-[#dc3545]">*</span>}
                    </label>
                    {isNew ? (
                      <>
                        <input id="item_code" value={f.sku} readOnly className={`${bs.input} bg-[#e9ecef] font-mono`} title="অটোমেটিক তৈরি হয়" />
                        <div className="mt-1 text-[.72rem] text-[#6b7280]">অটোমেটিক — সেভের সময় চূড়ান্ত হবে</div>
                      </>
                    ) : (
                      <input id="item_code" value={f.sku} onChange={(e) => up({ sku: e.target.value })} required maxLength={64} className={`${bs.input} font-mono`} />
                    )}
                  </div>
                  <div className="col-span-6 lg:col-span-3">
                    <label className={bs.label}>Main category</label>
                    <div className="flex">
                      <span className="flex items-center rounded-l-[.375rem] border border-r-0 border-[#dee2e6] bg-white px-3">
                        <Icon name="folder" />
                      </span>
                      <input value={f.mainCategory} onChange={(e) => up({ mainCategory: e.target.value })} list="dlCategories" className={`${bs.input} rounded-l-none`} />
                    </div>
                  </div>
                  <div className="col-span-6 lg:col-span-3">
                    <label className={bs.label}>Type</label>
                    <select value={f.itemType} onChange={(e) => up({ itemType: e.target.value as "product" | "service" })} className={bs.select}>
                      <option value="product">Product</option>
                      <option value="service">Service</option>
                    </select>
                  </div>
                  <div className="col-span-6 lg:col-span-3">
                    <label className={bs.label}>Unit</label>
                    <select value={f.unit} onChange={(e) => up({ unit: e.target.value })} className={bs.select}>
                      {UNITS.map((u) => (
                        <option key={u} value={u}>{u[0].toUpperCase() + u.slice(1)}{u === "ream" ? " (রিম)" : u === "sheet" ? " (শিট)" : ""}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Pricing */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="tag" title="Pricing" sub="Price lists marked % are a percent commission off the sale price." />
              <div className="p-4">
                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-6 md:col-span-4 xl:col-span-2">
                    <label className={bs.label} htmlFor="sale_price">Sale price</label>
                    <input
                      id="sale_price"
                      type="number"
                      step="1"
                      min={0}
                      value={f.salePrice}
                      onChange={(e) => up({ salePrice: e.target.value })}
                      className={`${bs.input} text-right text-[1.1rem] font-semibold`}
                    />
                  </div>
                  {TIERS.map((t) => (
                    <div key={t.key} className="col-span-6 md:col-span-4 xl:col-span-2">
                      <label className={bs.label}>{t.label}</label>
                      <div className="flex">
                        <input
                          type="number"
                          step="1"
                          min={0}
                          max={100}
                          value={f.tiers[t.key] ?? 0}
                          onChange={(e) => up({ tiers: { ...f.tiers, [t.key]: Number(e.target.value) || 0 } })}
                          className={`${bs.input} rounded-r-none text-right`}
                        />
                        <span className={`${bs.addon} rounded-l-none border-l-0`}>%</span>
                      </div>
                    </div>
                  ))}
                </div>
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={applyVariants} onChange={(e) => setApplyVariants(e.target.checked)} className="h-4 w-4" />
                  Also apply these prices to every variant (barcode) of this item
                </label>
              </div>
            </div>

            {/* Package components */}
            {f.isPackage && (
              <PackageCard
                lines={f.packageItems}
                setLines={(l) => up({ packageItems: l })}
                selfId={f.id}
                toast={toast}
                onUsePrice={(t) => {
                  up({ salePrice: String(t) });
                  toast("Sale Price = ৳ " + t.toLocaleString("en-IN"));
                }}
              />
            )}

            {/* Categories & tags */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="tree" title="Categories & tags" />
              <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
                <div>
                  <label className={bs.label}>Additional categories</label>
                  <Chips list={f.extraCategories} setList={(l) => up({ extraCategories: l })} placeholder="Type to search category…" color="bg-[#0d6efd]" datalist="dlCategories" leaf />
                </div>
                <div>
                  <label className={bs.label}>Tags</label>
                  <Chips list={f.tags} setList={(l) => up({ tags: l })} placeholder="Type a tag, press Enter…" color="bg-[#6c757d]" />
                </div>
              </div>
            </div>

            {/* Additional fields */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="grid" title="Additional fields" />
              <div className="grid grid-cols-12 gap-4 p-4">
                <div className={`col-span-12 md:col-span-4 ${show("author") ? "" : "hidden"}`}>
                  <Floating label="Author">
                    <input value={f.author} onChange={(e) => up({ author: e.target.value })} list="dlPersons" placeholder=" " className={floatingInput} />
                  </Floating>
                  <MoreNames list={f.moreAuthors} set={(l) => up({ moreAuthors: l })} dl="dlPersons" label="লেখক" />
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("publisher") ? "" : "hidden"}`}>
                  <Floating label="Publisher">
                    <input value={f.publisher} onChange={(e) => up({ publisher: e.target.value })} list="dlPublishers" placeholder=" " className={floatingInput} />
                  </Floating>
                  <MoreNames list={f.morePublishers} set={(l) => up({ morePublishers: l })} dl="dlPublishers" label="প্রকাশনী" />
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("translator") ? "" : "hidden"}`}>
                  <Floating label="Translator">
                    <input value={f.translator} onChange={(e) => up({ translator: e.target.value })} list="dlPersons" placeholder=" " className={floatingInput} />
                  </Floating>
                  <MoreNames list={f.moreTranslators} set={(l) => up({ moreTranslators: l })} dl="dlPersons" label="অনুবাদক" />
                </div>

                <div className={`col-span-12 md:col-span-4 ${show("editor") ? "" : "hidden"}`}>
                  <Floating label="Editor">
                    <input value={f.editor} onChange={(e) => up({ editor: e.target.value })} list="dlPersons" placeholder=" " className={floatingInput} />
                  </Floating>
                  <MoreNames list={f.moreEditors} set={(l) => up({ moreEditors: l })} dl="dlPersons" label="সম্পাদক" />
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("language") ? "" : "hidden"}`}>
                  <FloatingSelect label="Language">
                    <select value={f.language} onChange={(e) => up({ language: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      {LANGUAGES.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </FloatingSelect>
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("binding") ? "" : "hidden"}`}>
                  <FloatingSelect label="Binding">
                    <select value={f.binding} onChange={(e) => up({ binding: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      {BINDINGS.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </FloatingSelect>
                </div>

                <div className={`col-span-12 md:col-span-4 ${show("pageCount") ? "" : "hidden"}`}>
                  <Floating label="Page Number">
                    <input type="number" min={1} value={f.pageCount} onChange={(e) => up({ pageCount: e.target.value })} placeholder=" " className={floatingInput} />
                  </Floating>
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("country") ? "" : "hidden"}`}>
                  <FloatingSelect label="Country">
                    <select value={f.country} onChange={(e) => up({ country: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      {COUNTRIES.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </FloatingSelect>
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("pubYear") ? "" : "hidden"}`}>
                  <Floating label="year">
                    <input type="number" min={1900} max={2100} value={f.pubYear} onChange={(e) => up({ pubYear: e.target.value })} placeholder=" " className={floatingInput} />
                  </Floating>
                </div>

                <div className={`col-span-12 md:col-span-4 ${show("weightGm") ? "" : "hidden"}`}>
                  <Floating label="Weight (gm)">
                    <input type="number" min={0} value={f.weightGm} onChange={(e) => up({ weightGm: e.target.value })} placeholder=" " className={floatingInput} />
                  </Floating>
                </div>
                {/* ক্যাটাগরির নিজস্ব ঘর */}
                <CustomFields fields={catCfg.fields} values={f.attributes ?? {}} onChange={(k, v) => up({ attributes: { ...(f.attributes ?? {}), [k]: v } })} />

                {/* sampleBook + description */}
                <div className={`col-span-12 md:col-span-4 ${show("samplePdf") ? "" : "hidden"}`}>
                  <div className="mb-[.4rem] text-[.95rem] text-[#495057] italic">sampleBook</div>
                  <input type="file" accept="application/pdf" onChange={(e) => setSampleFile(e.target.files?.[0] ?? null)} className={`${bs.input} file:mr-2 file:rounded file:border file:border-[#ced4da] file:bg-[#f8f9fa] file:px-2`} />
                  {f.samplePdfUrl && !sampleFile && (
                    <div className="mt-1 text-sm">
                      Current:{" "}
                      <a href={f.samplePdfUrl} target="_blank" rel="noopener noreferrer" className="text-[#0d6efd] no-underline">
                        {fileName(f.samplePdfUrl)}
                      </a>{" "}
                      <button type="button" onClick={() => up({ samplePdfUrl: null })} className="text-[#dc3545]" title="সরান">
                        ×
                      </button>
                    </div>
                  )}
                </div>
                <div className={`col-span-12 md:col-span-4 ${show("samplePdf") ? "" : "hidden"}`}>
                  <div className="mb-[.4rem] text-[.95rem] text-[#495057] italic">অথবা Google Drive লিংক</div>
                  <input
                    value={f.sampleDriveUrl}
                    onChange={(e) => up({ sampleDriveUrl: e.target.value })}
                    placeholder="https://drive.google.com/file/d/…/view"
                    className={`${bs.input} text-sm`}
                  />
                  <p className="mt-1 text-xs text-[#6c757d]">
                    Drive-এ ফাইলটার Share → &quot;Anyone with the link&quot; দিন। PDF আপলোড করা থাকলে সেটাই আগে দেখাবে।
                  </p>
                </div>
                <div className="col-span-12">
                  <div className="mb-[.4rem] text-[.95rem] text-[#495057] italic">description</div>
                  <DescEditor key={f.id ?? "new"} initial={initial.description} onChange={(html) => up({ description: html })} />
                </div>

                {/* E-book */}
                <div className={`col-span-6 lg:col-span-3 ${show("ebook") ? "" : "hidden"}`}>
                  <FloatingSelect label="E-book">
                    <select value={f.ebook} onChange={(e) => up({ ebook: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      <option value="YES">YES</option>
                      <option value="NO">NO</option>
                    </select>
                  </FloatingSelect>
                </div>
                <div className={`col-span-6 lg:col-span-3 ${show("ebook") ? "" : "hidden"} ${ebookOn ? "" : "pointer-events-none opacity-45"}`}>
                  <FloatingSelect label="Free e-book">
                    <select value={f.freeEbook} disabled={!ebookOn} onChange={(e) => up({ freeEbook: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      <option value="YES">YES</option>
                      <option value="NO">NO</option>
                    </select>
                  </FloatingSelect>
                </div>
                <div className={`col-span-6 lg:col-span-3 ${show("ebook") ? "" : "hidden"} ${ebookOn ? "" : "pointer-events-none opacity-45"}`}>
                  <FloatingSelect label="E-book format">
                    <select value={f.ebookFormat} disabled={!ebookOn} onChange={(e) => up({ ebookFormat: e.target.value })} className={floatingSelect}>
                      <option value="">— Select —</option>
                      <option>PDF</option>
                      <option>EPUB</option>
                    </select>
                  </FloatingSelect>
                </div>
                <div className={`col-span-6 lg:col-span-3 ${show("ebook") ? "" : "hidden"} ${ebookOn ? "" : "pointer-events-none opacity-45"}`}>
                  <label className="m-0 flex h-[calc(3.5rem+2px)] w-full cursor-pointer flex-col justify-center rounded-[.375rem] border border-[#dee2e6] bg-white px-3 py-1 focus-within:border-[#86b7fe] focus-within:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)]">
                    <span className="truncate text-[.75rem] leading-tight text-[#6b7280]">
                      E-book PDF file (full book){f.ebookUrl && !ebookFile ? ` · ${fileName(f.ebookUrl)}` : ""}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.epub"
                      disabled={!ebookOn}
                      onChange={(e) => setEbookFile(e.target.files?.[0] ?? null)}
                      className="min-w-0 bg-transparent text-[.85rem] file:mr-2 file:rounded file:border file:border-[#ced4da] file:bg-[#f8f9fa] file:px-[.55rem]"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* ═════════ RIGHT ═════════ */}
          <div className="col-span-12 lg:col-span-4">
            {/* Photo */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="image" title="Photo" />
              <div className="p-4">
                <label
                  htmlFor="photoInput"
                  className="mb-2 flex h-[238px] cursor-pointer items-center justify-center overflow-hidden rounded-[.4rem] border border-dashed border-[#cfd4da] bg-[#f8f9fa] text-[#9ca3af]"
                >
                  {photoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoPreview} alt="" className="h-full w-auto" />
                  ) : (
                    <span className="text-center text-sm">
                      <Icon name="upload" className="mx-auto mb-1 block text-2xl" />
                      ছবি দিন
                    </span>
                  )}
                </label>
                <input
                  id="photoInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPhotoFile(file);
                    setPhotoPreview(URL.createObjectURL(file));
                  }}
                  className={`${bs.inputSm} file:mr-2 file:rounded file:border file:border-[#ced4da] file:bg-[#f8f9fa] file:px-2`}
                />
                <div className="mt-2 text-sm text-[#6c757d]">JPG, PNG or WEBP; large photos are shrunk automatically.</div>
              </div>
            </div>

            {/* Gallery + video */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="image" title="Gallery & video (ওয়েবসাইটে)" />
              <div className="p-4">
                <div className="grid grid-cols-5 gap-1.5">
                  {f.gallery.map((g, i) => (
                    <div key={g} className="group relative aspect-square overflow-hidden rounded border border-[#dee2e6] bg-[#f8f9fa]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={g} alt="" className="h-full w-full object-cover" />
                      <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 text-[11px] text-white opacity-0 group-hover:opacity-100">
                        <button type="button" disabled={i === 0} onClick={() => moveGallery(i, -1)} className="px-1 disabled:opacity-30" title="বামে">
                          ◀
                        </button>
                        <button type="button" onClick={() => up({ gallery: f.gallery.filter((_, k) => k !== i) })} className="px-1 text-red-300" title="সরান">
                          ✕
                        </button>
                        <button type="button" disabled={i === f.gallery.length - 1} onClick={() => moveGallery(i, 1)} className="px-1 disabled:opacity-30" title="ডানে">
                          ▶
                        </button>
                      </div>
                    </div>
                  ))}
                  {f.gallery.length < 5 && (
                    <label className="flex aspect-square cursor-pointer items-center justify-center rounded border border-dashed border-[#cfd4da] bg-[#f8f9fa] text-xl text-[#9ca3af] hover:bg-[#eef0f2]" title="ছবি যোগ করুন">
                      {galleryBusy ? <span className="text-[10px]">আপলোড…</span> : "+"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" disabled={galleryBusy} onChange={(e) => addGallery(e.target.files)} />
                    </label>
                  )}
                </div>
                <div className="mt-1 text-xs text-[#6c757d]">বইয়ের ভেতরের পাতা/বাঁধাইয়ের ছবি — সর্বোচ্চ ৫টি। ছবির উপর মাউস রাখলে ◀ ✕ ▶।</div>
                <div className="mt-3 mb-1 text-sm text-[#495057]">YouTube ভিডিও লিংক</div>
                <input value={f.videoUrl} onChange={(e) => up({ videoUrl: e.target.value })} placeholder="https://youtu.be/…" className={`${bs.inputSm} w-full`} />
                <div className="mt-1 text-xs text-[#6c757d]">গ্যালারির শেষে দেখাবে; ক্লিক করলে ওয়েবসাইটেই চলবে।</div>
              </div>
            </div>

            {/* Options */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="toggle" title="Options" />
              <div className="px-4 py-1">
                <OptRow first title="Show on ecommerce site" desc="List this item in the online shop.">
                  <Switch checked={f.isEcommerce} onChange={(v) => up({ isEcommerce: v })} label="Show on ecommerce site" />
                </OptRow>

                <fieldset disabled={!f.isEcommerce} className={f.isEcommerce ? "" : "opacity-50"}>
                  <div className="border-t border-[#eceef1] py-[.6rem]">
                    <div className={`rounded-lg border px-[.7rem] py-[.55rem] ${f.pinNew ? "border-[#0d6efd]" : "border-[#e5e7eb]"}`}>
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-semibold">
                          <Icon name="pin" /> নতুন বই হিসেবে প্রথমে দেখাও
                        </div>
                        <Switch checked={f.pinNew} disabled={!f.isEcommerce} onChange={(v) => up({ pinNew: v, pinUntil: v ? f.pinUntil : "" })} label="Pin" />
                      </div>
                      <div className={`${bs.hint} mt-1`}>
                        {f.pinNew
                          ? 'চালু: এই বইটি "নতুন বই" সারির ১ম স্থানে থাকবে, এরপর সিস্টেমের নতুন এন্ট্রিগুলো দেখাবে।'
                          : 'বন্ধ থাকলে: সিস্টেমের নিয়মে নতুন এন্ট্রিগুলোই "নতুন বই" সারিতে দেখাবে।'}
                      </div>
                      {f.pinNew && (
                        <div className="mt-2">
                          <FloatingSelect label="কত তারিখ পর্যন্ত (ঐচ্ছিক)">
                            <input type="date" min={todayStr()} value={f.pinUntil} onChange={(e) => up({ pinUntil: e.target.value })} className={floatingSelect} />
                          </FloatingSelect>
                          <div className={`${bs.hint} mt-1`}>খালি রাখলে চেক মার্ক না তোলা পর্যন্ত প্রথমে থাকবে।</div>
                        </div>
                      )}
                    </div>
                  </div>
                  <OptRow
                    title={
                      <>
                        <Icon name="star" className="text-[#ffc107]" /> Featured
                      </>
                    }
                    desc="হোমপেইজের Featured সারিতে দেখাবে।"
                  >
                    <Switch checked={f.isFeatured} disabled={!f.isEcommerce} onChange={(v) => up({ isFeatured: v })} label="Featured" />
                  </OptRow>
                  <OptRow
                    title={
                      <>
                        <Icon name="flame" className="text-[#dc3545]" /> বেস্ট সেলার ব্যাজ
                      </>
                    }
                    desc='বইয়ের কার্ডে "বেস্ট সেলার" লেখা দেখাবে।'
                  >
                    <Switch checked={f.isBestseller} disabled={!f.isEcommerce} onChange={(v) => up({ isBestseller: v })} label="Bestseller" />
                  </OptRow>
                </fieldset>
                {!f.isEcommerce && (
                  <div className={`${bs.hint} pb-2`}>
                    <Icon name="info" /> ইকমার্সে দেখানো বন্ধ থাকায় উপরের অপশনগুলো কাজ করবে না।
                  </div>
                )}

                <OptRow title="Package (bundle)" desc="Sold as one item made of other items.">
                  <Switch
                    checked={f.isPackage}
                    onChange={(v) => {
                      up({ isPackage: v });
                      if (v) setTimeout(() => document.getElementById("pkgSection")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
                    }}
                    label="Package"
                  />
                </OptRow>
              </div>
            </div>

            {/* Companies */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="building" title="Companies" sub="Tick the companies that sell / buy this item. None ticked = every company." />
              <div className="max-h-[200px] overflow-y-auto px-4 py-[.4rem]">
                {options.companies.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 py-[.18rem] text-[.95rem]">
                    <input
                      type="checkbox"
                      checked={f.companyIds.includes(c.id)}
                      onChange={(e) => up({ companyIds: e.target.checked ? [...f.companyIds, c.id] : f.companyIds.filter((x) => x !== c.id) })}
                      className="h-4 w-4"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>

            {/* Reorder level */}
            <div className={`${bs.card} mb-4`}>
              <CardHead icon="bell" title="Reorder level" sub="When stock falls to this quantity or below, the item shows on the Low Stock / Reorder report." />
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#dee2e6] text-[.75rem] font-semibold text-[#6b7280]">
                    <th className="py-1 pl-4 text-left">Warehouse</th>
                    <th className="w-[130px] py-1 pr-4 text-right">Reorder at</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[#dee2e6] bg-[#f8f9fa]">
                    <td className="py-[.55rem] pl-4">
                      <div className="font-semibold">Default</div>
                      <div className="text-sm text-[#6c757d]">Used by every warehouse left blank</div>
                    </td>
                    <td className="py-[.55rem] pr-4">
                      <div className="flex">
                        <input type="number" min={0} value={f.reorderDefault} onChange={(e) => up({ reorderDefault: e.target.value })} className={`${bs.inputSm} rounded-r-none text-right font-semibold`} />
                        <span className="flex items-center rounded-r-[.25rem] border border-l-0 border-[#dee2e6] bg-[#e9ecef] px-2 text-sm">{f.unit}</span>
                      </div>
                    </td>
                  </tr>
                  {options.warehouses.map((w) => (
                    <tr key={w.id} className="border-b border-[#dee2e6]">
                      <td className="py-[.55rem] pl-4">
                        <Icon name="store" className="mr-1 text-[#6c757d]" />
                        {w.name}
                      </td>
                      <td className="py-[.55rem] pr-4">
                        <div className="flex">
                          <input
                            type="number"
                            min={0}
                            value={f.reorderWh[String(w.id)] ?? ""}
                            placeholder={f.reorderDefault || "0"}
                            onChange={(e) => up({ reorderWh: { ...f.reorderWh, [String(w.id)]: e.target.value } })}
                            className={`${bs.inputSm} rounded-r-none text-right`}
                          />
                          <span className="flex items-center rounded-r-[.25rem] border border-l-0 border-[#dee2e6] bg-[#e9ecef] px-2 text-sm">{f.unit}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-2 text-sm text-[#6c757d]">
                <div>
                  <span className="inline-block min-w-[44px] rounded border border-[#dee2e6] bg-[#f8f9fa] px-1 text-center text-[.75rem] font-semibold text-[#495057]">Blank</span> uses the Default
                  above
                </div>
                <div className="mt-1">
                  <span className="inline-block min-w-[44px] rounded border border-[#dee2e6] bg-[#f8f9fa] px-1 text-center text-[.75rem] font-semibold text-[#495057]">0</span> never reports this item
                  as low in that warehouse
                </div>
              </div>
            </div>
          </div>

          {/* ═════════ VARIANTS (পুরো চওড়া) ═════════ */}
          <VariantsCard
            variants={f.variants}
            setVariants={(v) => up({ variants: v })}
            itemName={f.name}
            salePrice={Number(f.salePrice) || 0}
            itemTiers={f.tiers}
            toast={toast}
          />
        </div>
      </div>

      {/* টোস্ট */}
      {toastV && (
        <div className="fixed top-0 right-0 z-[1090] p-4">
          <div
            role="status"
            className={`flex max-w-sm items-center gap-3 rounded-[.375rem] px-4 py-3 text-white shadow-lg ${
              toastV.type === "success" ? "bg-[#198754]" : toastV.type === "warning" ? "bg-[#ffc107] text-black" : "bg-[#dc3545]"
            }`}
          >
            <div className="flex-1">{toastV.msg}</div>
            <button type="button" onClick={() => setToastV(null)} className="text-xl leading-none opacity-80 hover:opacity-100" aria-label="Close">
              ×
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
