"use client";

import { useEffect, useId, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { defaults, hexOf, pixelId, TOKENS, type Fld, type LpDoc, type Props } from "@/lib/landing-shared";
import { ItemPicker } from "./ItemPicker";
import { secName } from "./ops";

export type FieldCtx = { doc: LpDoc; cats: SelOpt[]; camps: SelOpt[]; images: string[] };

/** ঘরের তালিকা থেকে ফর্ম — কোন ঘর কেমন, তা landing-shared.ts-এ */
export function FieldList({ fields, p, set, ctx }: { fields: readonly Fld[]; p: Props; set: (k: string, v: unknown) => void; ctx: FieldCtx }) {
  return (
    <div className="space-y-4">
      {fields
        .filter((f) => !f.on || f.on(p))
        .map((f) => (
          <Field key={f.k} f={f} v={p[f.k]} set={(v) => set(f.k, v)} ctx={ctx} />
        ))}
    </div>
  );
}

function Field({ f, v, set, ctx }: { f: Fld; v: unknown; set: (v: unknown) => void; ctx: FieldCtx }) {
  const id = useId();
  if (f.t === "bool")
    return (
      <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-700">
        <input type="checkbox" checked={Boolean(v)} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 flex-none accent-brand" />
        {f.l}
      </label>
    );
  return (
    <div>
      <label htmlFor={id} className="mb-1 flex items-baseline justify-between gap-2 text-sm font-medium text-gray-700">
        {f.l}
      </label>
      <Control id={id} f={f} v={v} set={set} ctx={ctx} />
      {f.hint && <p className="mt-1 text-xs leading-snug text-gray-500">{f.hint}</p>}
    </div>
  );
}

const seg = (on: boolean) => `flex-1 rounded-md px-2 py-1.5 text-sm whitespace-nowrap ${on ? "bg-white font-semibold text-brand shadow-sm" : "text-gray-600 hover:text-gray-900"}`;

function Control({ id, f, v, set, ctx }: { id: string; f: Fld; v: unknown; set: (v: unknown) => void; ctx: FieldCtx }) {
  const s = String(v ?? "");
  switch (f.t) {
    case "text":
      return <input id={id} value={s} onChange={(e) => set(e.target.value)} maxLength={f.max} placeholder={f.ph} className="input" />;
    case "area":
      return <textarea id={id} value={s} onChange={(e) => set(e.target.value)} maxLength={f.max} placeholder={f.ph} rows={s.length > 120 ? 5 : 3} className="input" />;
    case "link": {
      const bad = s && !/^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)[^\s"'<>\\]*$/i.test(s);
      return (
        <>
          <input id={id} value={s} onChange={(e) => set(e.target.value.trim())} placeholder={f.ph ?? "https://…"} className="input" inputMode="url" />
          {bad && <p className="mt-1 text-xs text-red-600">লিংক / বা https:// দিয়ে শুরু হতে হবে, না হলে সেভ হবে না</p>}
        </>
      );
    }
    case "pixel":
      return (
        <>
          <input id={id} value={s} onChange={(e) => set(e.target.value)} maxLength={24} inputMode="numeric" placeholder={f.ph} className="input" />
          {pixelId(s) === null && <p className="mt-1 text-xs text-red-600">শুধু সংখ্যার ID দিন (সাধারণত ১৫-১৬ অঙ্ক), না হলে সেভ হবে না</p>}
        </>
      );
    case "num":
      return <Num id={id} f={f} v={Number(v) || 0} set={set} />;
    case "sel":
      return (
        <select id={id} value={s} onChange={(e) => set(e.target.value)} className="input">
          {f.opts!.map(([o, l]) => (
            <option key={o} value={o}>
              {l}
            </option>
          ))}
        </select>
      );
    case "seg":
      return (
        <div className="flex flex-wrap gap-0.5 rounded-lg bg-gray-100 p-0.5" role="group">
          {f.opts!.map(([o, l]) => (
            <button key={o} type="button" aria-pressed={s === o} onClick={() => set(o)} className={seg(s === o)}>
              {l}
            </button>
          ))}
        </div>
      );
    case "align":
      return (
        <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5" role="group">
          {(
            [
              ["left", "text-left", "বাঁয়ে"],
              ["center", "text-center", "মাঝে"],
              ["right", "text-right", "ডানে"],
            ] as const
          ).map(([o, ic, l]) => (
            <button key={o} type="button" aria-pressed={s === o} title={l} aria-label={l} onClick={() => set(s === o ? "" : o)} className={seg(s === o)}>
              <i className={`bi bi-${ic}`} />
            </button>
          ))}
        </div>
      );
    case "color":
      return <Color id={id} v={s} set={set} ctx={ctx} clear={f.d === "" || f.k === "bg"} />;
    case "img":
      return <Image v={s} set={set} images={ctx.images} />;
    case "icon":
      return <Icon v={s} set={set} />;
    case "date":
      return <input id={id} type="datetime-local" value={s} onChange={(e) => set(e.target.value)} className="input" />;
    case "section":
      return (
        <select id={id} value={s} onChange={(e) => set(e.target.value)} className="input">
          <option value="">বাছুন…</option>
          {ctx.doc.secs.map((x, i) => (
            <option key={x.id} value={x.id}>
              {secName(x, i)}
            </option>
          ))}
        </select>
      );
    case "cat":
      return <SearchSelect name="_cat" placeholder="ক্যাটাগরি খুঁজুন…" options={ctx.cats} value={Number(v) ? s : ""} onChange={(x) => set(Number(x) || 0)} />;
    case "camp":
      return ctx.camps.length ? (
        <select id={id} value={Number(v) ? s : ""} onChange={(e) => set(Number(e.target.value) || 0)} className="input">
          <option value="">বাছুন…</option>
          {ctx.camps.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">আগে 🏷 ক্যাম্পেইন ট্যাবে একটা ক্যাম্পেইন বানান।</p>
      );
    case "item":
      return <ItemPicker value={Number(v) ? [Number(v)] : []} onChange={(l) => set(l[0] ?? 0)} />;
    case "items":
      return <ItemPicker many value={(v as number[]) ?? []} onChange={set} />;
    case "rich":
      return <Rich v={s} set={set} />;
    case "list":
      return <List f={f} v={(v as Props[]) ?? []} set={set} ctx={ctx} />;
    default:
      return null;
  }
}

function Num({ id, f, v, set }: { id: string; f: Fld; v: number; set: (v: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const min = f.min ?? 0;
  const max = f.max ?? 100;
  const clamp = (x: number) => Math.max(min, Math.min(max, x));
  return (
    <div className="flex items-center gap-2">
      {max - min <= 400 && <input type="range" min={min} max={max} step={f.step ?? 1} value={v} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-brand" aria-label={f.l} />}
      <span className={`flex items-center rounded-lg border border-gray-300 bg-white pr-2 text-sm ${max - min <= 400 ? "w-[5.4rem] flex-none" : "w-full"}`}>
        <input
          id={id}
          inputMode="decimal"
          value={txt ?? String(v)}
          onChange={(e) => {
            const t = e.target.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
            setTxt(t);
            if (t.trim() !== "" && Number.isFinite(Number(t)) && Number(t) >= min) set(clamp(Number(t)));
          }}
          onBlur={() => setTxt(null)}
          className="w-full min-w-0 bg-transparent py-1.5 pl-2 outline-none"
        />
        {f.unit && <span className="text-xs text-gray-500">{f.unit}</span>}
      </span>
    </div>
  );
}

function Color({ id, v, set, ctx, clear }: { id: string; v: string; set: (v: string) => void; ctx: FieldCtx; clear: boolean }) {
  const th = ctx.doc.theme;
  const token = TOKENS.some(([t]) => t === v);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {TOKENS.map(([t, l]) => (
        <button key={t} type="button" title={`থিমের রং: ${l}`} aria-label={l} aria-pressed={v === t} onClick={() => set(t)} className={`h-7 w-7 rounded-full border ${v === t ? "border-white ring-2 ring-brand" : "border-gray-300"}`} style={{ background: th[t as "pr"] }} />
      ))}
      <label className={`relative flex h-7 cursor-pointer items-center gap-1 overflow-hidden rounded-full border px-2 text-xs ${v && !token ? "border-white ring-2 ring-brand" : "border-gray-300"}`} title="অন্য রং">
        <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: v && !token ? v : "conic-gradient(red,yellow,lime,aqua,blue,magenta,red)" }} />
        অন্য
        <input id={id} type="color" value={(hexOf(v, th) || "#888888").slice(0, 7)} onChange={(e) => set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      {clear && v && (
        <button type="button" onClick={() => set("")} className="px-1 text-xs text-gray-500 hover:text-red-600">
          ✕ বাদ
        </button>
      )}
    </div>
  );
}

async function shrink(file: File, max: number): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const b: Blob | null = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
    return b ? new File([b], `${file.name.replace(/\.\w+$/, "")}.webp`, { type: "image/webp" }) : file;
  } catch {
    return file;
  }
}
function Image({ v, set, images }: { v: string; set: (v: string) => void; images: string[] }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const put = async (f?: File) => {
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const small = await shrink(f, 1800);
      const r = await upload(`banners/lp-${small.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`, small, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set(r.url);
    } catch (e) {
      setErr(`আপলোড হয়নি: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };
  const others = images.filter((x) => x !== v).slice(0, 8);
  return (
    <div
      className="space-y-1.5"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        put(e.dataTransfer.files[0]);
      }}
    >
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => put(e.target.files?.[0])} />
      {v && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={v} alt="" className="max-h-36 w-full rounded-lg border border-gray-200 bg-gray-50 object-contain" />
      )}
      <div className="flex gap-1.5">
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="btn-outline flex-1 justify-center">
          {busy ? "আপলোড হচ্ছে…" : v ? "ছবি বদলান" : "📷 ছবি আপলোড"}
        </button>
        {v && (
          <button type="button" onClick={() => set("")} className="btn-outline text-red-600" aria-label="ছবি সরান">
            ✕
          </button>
        )}
      </div>
      <input value={v} onChange={(e) => set(e.target.value.trim())} placeholder="অথবা ছবির লিংক দিন" className="input py-1.5 text-xs" aria-label="ছবির লিংক" />
      {others.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="এই পেইজের অন্য ছবি">
          {others.map((x) => (
            <button key={x} type="button" onClick={() => set(x)} title="এই ছবিটা ব্যবহার করুন">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x} alt="" className="h-10 w-10 rounded border border-gray-200 object-cover hover:border-brand" />
            </button>
          ))}
        </div>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

const ICONS =
  "check-circle-fill check2-circle check-lg check2-square patch-check patch-check-fill shield-check star star-fill stars heart heart-fill hand-thumbs-up award trophy gem book book-half journal-text journals bookmark-star bookmark-heart pencil pen eyeglasses translate mortarboard lightbulb moon-stars sun flower1 tree truck box-seam gift gift-fill bag-check cart-plus cart-check cash-coin credit-card wallet2 percent tag-fill tags lightning-charge-fill fire rocket-takeoff bell megaphone clock stopwatch calendar-event hourglass-split telephone-fill whatsapp messenger facebook youtube envelope geo-alt globe house-heart people person-heart person-check emoji-smile emoji-heart-eyes palette puzzle balloon headphones mic camera play-circle image download printer search eye chat-quote chat-heart quote question-circle info-circle exclamation-triangle x-circle arrow-right arrow-down arrow-right-circle-fill chevron-right dot circle-fill diamond-fill asterisk infinity lock key flag pin-angle hand-index-thumb arrow-counterclockwise".split(" ");
function Icon({ v, set }: { v: string; set: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-outline flex-1 justify-center">
          {v ? (
            <>
              <i className={`bi bi-${v} text-lg leading-none`} /> বদলান
            </>
          ) : (
            "আইকন বাছুন"
          )}
        </button>
        {v && (
          <button type="button" onClick={() => set("")} className="btn-outline text-red-600" aria-label="আইকন সরান">
            ✕
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1.5 rounded-lg border border-gray-200 bg-white p-2">
          <div className="grid max-h-48 grid-cols-7 gap-0.5 overflow-auto">
            {ICONS.map((x) => (
              <button
                key={x}
                type="button"
                title={x}
                aria-label={x}
                onClick={() => {
                  set(x);
                  setOpen(false);
                }}
                className={`grid h-9 place-items-center rounded text-lg ${v === x ? "bg-brand text-white" : "hover:bg-gray-100"}`}
              >
                <i className={`bi bi-${x}`} />
              </button>
            ))}
          </div>
          <input value={v} onChange={(e) => set(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="icons.getbootstrap.com-এর যেকোনো নাম" className="input mt-2 py-1.5 text-xs" />
        </div>
      )}
    </div>
  );
}

const firstText = (f: Fld, x: Props) => {
  for (const o of f.of!) if ((o.t === "text" || o.t === "area") && String(x[o.k] ?? "").trim()) return String(x[o.k]);
  return "";
};
function List({ f, v, set, ctx }: { f: Fld; v: Props[]; set: (v: Props[]) => void; ctx: FieldCtx }) {
  const [open, setOpen] = useState<number | null>(null);
  const flip = (i: number, j: number) => {
    if (j < 0 || j >= v.length) return;
    const l = [...v];
    [l[i], l[j]] = [l[j], l[i]];
    set(l);
    setOpen(open === i ? j : open === j ? i : open);
  };
  // একটাই লেখার ঘর হলে সরাসরি সারিতেই লেখা যায়
  return (
    <div className="space-y-1.5">
      {v.map((x, i) => (
        <div key={i} className="rounded-lg border border-gray-200 bg-white">
          <div className="flex items-center gap-1 pr-1">
            <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-sm">
              <i className={`bi bi-chevron-${open === i ? "down" : "right"} text-xs text-gray-400`} />
              {typeof x.src === "string" && x.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={x.src} alt="" className="h-8 w-8 rounded object-cover" />
              ) : null}
              <span className="truncate">{firstText(f, x) || `${(i + 1).toLocaleString("bn-BD")} নম্বর`}</span>
            </button>
            <button type="button" onClick={() => flip(i, i - 1)} disabled={!i} className="px-1 text-gray-500 disabled:opacity-25" aria-label="উপরে">
              ↑
            </button>
            <button type="button" onClick={() => flip(i, i + 1)} disabled={i === v.length - 1} className="px-1 text-gray-500 disabled:opacity-25" aria-label="নিচে">
              ↓
            </button>
            <button
              type="button"
              onClick={() => {
                set(v.filter((_, k) => k !== i));
                setOpen(null);
              }}
              className="px-1.5 text-gray-400 hover:text-red-600"
              aria-label="মুছুন"
            >
              ✕
            </button>
          </div>
          {open === i && (
            <div className="border-t border-gray-100 bg-gray-50 p-2.5">
              <FieldList fields={f.of!} p={x} set={(k, val) => set(v.map((y, n) => (n === i ? { ...y, [k]: val } : y)))} ctx={ctx} />
            </div>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          set([...v, defaults(f.of!)]);
          setOpen(v.length);
        }}
        disabled={v.length >= 40}
        className="btn-outline w-full justify-center border-dashed"
      >
        ＋ আরেকটা যোগ
      </button>
    </div>
  );
}

/** ছোট লেখার এডিটর: মোটা, বাঁকা, রং, মাপ, তালিকা, লিংক। বাইরে থেকে কপি করলে শুধু লেখাটুকু আসে */
function Rich({ v, set }: { v: string; set: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const own = useRef<string | null>(null);
  useEffect(() => {
    // নিজের লেখা ফেরত এলে ঘর ছোঁয়া হয় না (কার্সর লাফায় না); Undo বা অন্য কোথাও বদলালে বসে
    if (ref.current && own.current !== v) {
      ref.current.innerHTML = v;
      own.current = v;
    }
  }, [v]);
  const emit = () => {
    own.current = ref.current!.innerHTML;
    set(own.current);
  };
  const run = (cmd: string, val?: string) => {
    ref.current?.focus();
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand(cmd, false, val);
    emit();
  };
  const size = (px: string) => {
    ref.current?.focus();
    // execCommand-এর মাপ ১–৭; ৭ দিয়ে চিহ্নিত করে আসল মাপ বসানো
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand("fontSize", false, "7");
    ref.current?.querySelectorAll('font[size="7"]').forEach((n) => {
      const s = document.createElement("span");
      if (px) s.style.fontSize = px;
      s.append(...n.childNodes);
      n.replaceWith(s);
    });
    emit();
  };
  const btn = (icon: string, l: string, f: () => void) => (
    <button key={icon} type="button" title={l} aria-label={l} onMouseDown={(e) => e.preventDefault()} onClick={f} className="grid h-8 w-8 place-items-center rounded hover:bg-gray-200">
      <i className={`bi bi-${icon}`} />
    </button>
  );
  return (
    <div className="rounded-lg border border-gray-300 bg-white focus-within:border-brand">
      <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-gray-200 bg-gray-50 p-1">
        {btn("type-bold", "মোটা", () => run("bold"))}
        {btn("type-italic", "বাঁকা", () => run("italic"))}
        {btn("type-underline", "নিচে দাগ", () => run("underline"))}
        <label className="relative grid h-8 w-8 cursor-pointer place-items-center rounded hover:bg-gray-200" title="লেখার রং">
          <i className="bi bi-palette" />
          <input type="color" className="absolute inset-0 cursor-pointer opacity-0" aria-label="লেখার রং" onChange={(e) => run("foreColor", e.target.value)} />
        </label>
        <select aria-label="লেখার মাপ" value="" onChange={(e) => size(e.target.value === "n" ? "" : e.target.value)} className="h-8 rounded border border-gray-200 bg-white px-1 text-xs">
          <option value="" disabled>
            মাপ
          </option>
          <option value="0.85em">ছোট</option>
          <option value="n">সাধারণ</option>
          <option value="1.25em">বড়</option>
          <option value="1.6em">আরও বড়</option>
        </select>
        {btn("list-ul", "তালিকা", () => run("insertUnorderedList"))}
        {btn("list-ol", "নম্বর তালিকা", () => run("insertOrderedList"))}
        {btn("link-45deg", "লিংক", () => {
          const u = window.prompt("লিংক (https://… বা /offers)");
          if (u && /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(u)) run("createLink", u);
        })}
        {btn("eraser", "সব সাজ মুছুন", () => {
          run("removeFormat");
          run("unlink");
        })}
      </div>
      <div
        ref={ref}
        id="lp-rich"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="লেখা"
        onInput={emit}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }}
        className="min-h-32 px-3 py-2 text-sm leading-relaxed outline-none [&_a]:text-brand [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5"
      />
    </div>
  );
}
