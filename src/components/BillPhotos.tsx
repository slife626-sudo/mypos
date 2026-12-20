"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";

export type BillFile = { id?: number; url: string; name: string; size: number };

/** বড় ছবি ছোট করে JPEG (বিল পড়তে ১৬০০px যথেষ্ট, ফাইল ছোট থাকে) */
async function shrink(f: Blob, name: string): Promise<File> {
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const b: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
    if (b) return new File([b], name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    /* ব্রাউজার না পারলে আসলটাই */
  }
  return new File([f], name, { type: f.type });
}

async function send(f: Blob, name: string): Promise<BillFile> {
  const file = f.type === "application/pdf" ? new File([f], name, { type: f.type }) : await shrink(f, name);
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-50) || "bill.jpg";
  const r = await upload(`bills/${safe}`, file, { access: "public", handleUploadUrl: "/api/blob/upload" });
  return { url: r.url, name: file.name.slice(0, 120), size: file.size };
}

/** ওয়েবক্যাম / ফোনের ক্যামেরা দিয়ে সরাসরি ছবি */
function Camera({ onShot, onClose }: { onShot: (b: Blob) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [cam, setCam] = useState<string>("");
  const [shot, setShot] = useState<Blob | null>(null);
  const shotUrl = shot ? URL.createObjectURL(shot) : "";
  useEffect(() => () => void (shotUrl && URL.revokeObjectURL(shotUrl)), [shotUrl]);
  useEffect(() => {
    if (shot) return;
    let stream: MediaStream | null = null, live = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("none");
        stream = await navigator.mediaDevices.getUserMedia({ video: cam ? { deviceId: { exact: cam }, width: { ideal: 1920 } } : { facingMode: "environment", width: { ideal: 1920 } }, audio: false });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        if (live) setCams(all);
        setErr("");
      } catch (e) {
        const n = (e as Error).name;
        setErr(n === "NotAllowedError" ? "ক্যামেরা চালুর অনুমতি দেওয়া হয়নি। ব্রাউজারের ঠিকানার পাশের 🔒 চিহ্নে চেপে Camera → Allow করুন।" : n === "NotFoundError" || (e as Error).message === "none" ? "এই ডিভাইসে কোনো ক্যামেরা পাওয়া যায়নি। \"ফাইল থেকে\" দিয়ে ছবি দিন।" : "ক্যামেরা চালু করা যায়নি। অন্য কোনো অ্যাপ ক্যামেরা ব্যবহার করছে কি না দেখুন।");
      }
    })();
    return () => {
      live = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cam, shot]);
  const take = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => b && setShot(b), "image/jpeg", 0.9);
  };
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="ক্যামেরা" className="w-full max-w-2xl space-y-3 rounded-xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="flex items-center gap-2">
          <b>📷 বিলের ছবি তুলুন</b>
          {cams.length > 1 && !shot && (
            <select value={cam} onChange={(e) => setCam(e.target.value)} className="input ml-auto w-auto" aria-label="কোন ক্যামেরা">
              <option value="">নিজে থেকে</option>
              {cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `ক্যামেরা ${i + 1}`}</option>)}
            </select>
          )}
          <button type="button" onClick={onClose} className={`${cams.length > 1 && !shot ? "" : "ml-auto"} rounded px-2 text-gray-500 hover:bg-gray-100`} aria-label="বন্ধ">✕</button>
        </div>
        {err ? (
          <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{err}</p>
        ) : shot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shotUrl} alt="তোলা ছবি" className="max-h-[60vh] w-full rounded-lg bg-gray-100 object-contain" />
        ) : (
          <video ref={video} playsInline muted className="max-h-[60vh] w-full rounded-lg bg-gray-900 object-contain" />
        )}
        <div className="flex justify-end gap-2">
          {shot ? (
            <>
              <button type="button" onClick={() => setShot(null)} className="btn-outline">↺ আবার তুলুন</button>
              <button type="button" onClick={() => onShot(shot)} className="btn-primary px-5">✓ এটাই রাখুন</button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} className="btn-outline">বাতিল</button>
              {!err && <button type="button" onClick={take} className="btn-primary px-5">📸 ছবি তুলুন</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * বিল/রশিদের ছবি: ক্যামেরায় তোলা বা ফাইল থেকে। ফর্মে `name` দিলে লুকানো ঘরে যায়;
 * নইলে onAdd/onRemove দিয়ে সাথে সাথে সেভ (দেখার পাতায়)।
 */
export function BillPhotos({ name, initial = [], onAdd, onRemove, canEdit = true, compact = false }: { name?: string; initial?: BillFile[]; onAdd?: (f: BillFile[]) => Promise<BillFile[] | { error: string }>; onRemove?: (f: BillFile) => Promise<{ error?: string }>; canEdit?: boolean; compact?: boolean }) {
  const [list, setList] = useState<BillFile[]>(initial);
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState("");
  const [cam, setCam] = useState(false);
  const [view, setView] = useState<BillFile | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const add = async (items: { b: Blob; n: string }[]) => {
    setErr("");
    const big = items.find((x) => x.b.size > 15 * 1024 * 1024);
    if (big) return setErr("ফাইল ১৫ MB-এর বেশি");
    setBusy((n) => n + items.length);
    try {
      const up = await Promise.all(items.map((x) => send(x.b, x.n)));
      if (onAdd) {
        const r = await onAdd(up);
        if ("error" in r) return setErr(r.error);
        setList((l) => [...l, ...r]);
      } else setList((l) => [...l, ...up]);
    } catch (e) {
      setErr("আপলোড হয়নি: " + (e as Error).message);
    } finally {
      setBusy((n) => Math.max(0, n - items.length));
    }
  };
  const remove = async (f: BillFile) => {
    if (onRemove) {
      if (!confirm("এই ছবিটা মুছবেন?")) return;
      const r = await onRemove(f);
      if (r.error) return setErr(r.error);
    }
    setList((l) => l.filter((x) => x.url !== f.url));
  };
  const pdf = (f: BillFile) => /\.pdf$/i.test(f.url);
  return (
    <div className="space-y-2">
      {name && <input type="hidden" name={name} value={JSON.stringify(list)} />}
      {!compact && <div className="text-sm font-semibold text-gray-800">🧾 বিল / রশিদের ছবি {list.length > 0 && <span className="font-normal text-gray-500">({list.length})</span>}</div>}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((f) => (
            <li key={f.url} className="group relative">
              <button type="button" onClick={() => (pdf(f) ? window.open(f.url, "_blank") : setView(f))} className="block h-20 w-20 overflow-hidden rounded-lg border border-gray-200 bg-gray-50 hover:border-brand" title={f.name}>
                {pdf(f) ? (
                  <span className="grid h-full place-items-center text-xs text-gray-700">📄 PDF</span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.url} alt={f.name || "বিলের ছবি"} className="h-full w-full object-cover" loading="lazy" />
                )}
              </button>
              {canEdit && (
                <button type="button" onClick={() => remove(f)} className="absolute -top-2 -right-2 grid h-6 w-6 place-items-center rounded-full border border-gray-300 bg-white text-sm text-red-700 shadow hover:bg-red-50" aria-label="ছবি মুছুন">
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCam(true)} className="btn-outline">📷 ক্যামেরায় তুলুন</button>
          <button type="button" onClick={() => file.current?.click()} className="btn-outline">📁 ফাইল থেকে</button>
          <input
            ref={file}
            type="file"
            accept="image/*,application/pdf"
            multiple
            hidden
            onChange={(e) => {
              const fs = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (fs.length) add(fs.map((f) => ({ b: f, n: f.name })));
            }}
          />
          {busy > 0 && <span className="text-sm text-gray-600">আপলোড হচ্ছে…</span>}
        </div>
      )}
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      {cam && (
        <Camera
          onClose={() => setCam(false)}
          onShot={(b) => {
            setCam(false);
            add([{ b, n: `bill-${new Date().toISOString().slice(0, 19).replace(/\D/g, "")}.jpg` }]);
          }}
        />
      )}
      {view && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3" onClick={() => setView(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={view.url} alt={view.name || "বিলের ছবি"} className="max-h-[92vh] max-w-full rounded-lg bg-white object-contain" />
          <div className="fixed top-3 right-3 flex gap-2">
            <a href={view.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="btn-outline">বড় করে খুলুন</a>
            <button type="button" onClick={() => setView(null)} className="btn-outline">✕ বন্ধ</button>
          </div>
        </div>
      )}
    </div>
  );
}
