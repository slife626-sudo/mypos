"use client";

import { useActionState, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import type { SitePage, SiteSettings } from "@/lib/shop";

type State = { error?: string } | null;

/** ওয়েবসাইটের নাম, যোগাযোগ, রং, ফুটার, আলাদা পাতা */
const TRUST_ICONS: [string, string][] = [
  ["truck", "🚚 ডেলিভারি গাড়ি"],
  ["arrow-counterclockwise", "↺ ফেরত"],
  ["bookmark", "🔖 বুকমার্ক"],
  ["gift", "🎁 উপহার"],
  ["shield-check", "🛡 নিরাপদ"],
  ["cash-coin", "💵 ক্যাশ অন ডেলিভারি"],
  ["patch-check", "✔ আসল বই"],
  ["telephone", "📞 ফোন"],
  ["clock-history", "⏱ দ্রুত"],
  ["box-seam", "📦 প্যাকেজিং"],
  ["award", "🏅 মান"],
  ["heart", "❤ ভালোবাসা"],
  ["check2-circle", "✅ টিক"],
];

export function SiteEditor({ site, pages, action, shopUrl }: { site: SiteSettings; pages: SitePage[]; action: (p: State, fd: FormData) => Promise<State>; shopUrl: string }) {
  const [v, setV] = useState({ ...site, footerLinksText: site.footerLinks.map((l) => `${l.label} | ${l.url}`).join("\n"), shipZonesText: site.shipZones.map((z) => `${z.name} | ${z.charge}`).join("\n") });
  const [pg, setPg] = useState<SitePage[]>(pages);
  const [state, formAction, pending] = useActionState(action, null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const T = ({ k, label, ph, wide }: { k: keyof SiteSettings; label: string; ph?: string; wide?: boolean }) => (
    // সাধারণ ফাংশন হিসেবে ডাকা হয় (কম্পোনেন্ট নয়) — না হলে প্রতি অক্ষরে ঘর নতুন হয়ে কার্সর হারায়
    <div key={k} className={wide ? "md:col-span-2" : ""}>
      <label className="label">{label}</label>
      <input value={String(v[k] ?? "")} onChange={(e) => set({ [k]: e.target.value } as Partial<typeof v>)} className="input w-full" placeholder={ph} />
    </div>
  );
  const onLogo = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const r = await upload(`banners/logo-${f.name.replace(/[^\w.\-]+/g, "_").slice(-50)}`, f, { access: "public", handleUploadUrl: "/api/blob/upload" });
      set({ logoUrl: r.url });
    } catch (e) {
      setErr(`লোগো আপলোড হয়নি: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  return (
    <form action={formAction} className="max-w-4xl space-y-4">
      <input type="hidden" name="payload" value={JSON.stringify({ ...v, pages: pg })} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {err && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      <fieldset className="card grid gap-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">সাইটের পরিচয়</legend>
        {T({ k: "name", label: "সাইটের নাম *" })}
        {T({ k: "shortName", label: "ছোট নাম", ph: "ওয়াহীদিয়া" })}
        {T({ k: "tagline", label: "এক লাইনের পরিচয় (সার্চ/শেয়ারে দেখায়)", wide: true })}
        <div className="md:col-span-2">
          <label className="label">লোগো</label>
          <div className="flex flex-wrap items-center gap-3">
            {v.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.logoUrl} alt="" className="h-12 w-auto rounded border bg-white p-1" />
            ) : (
              <span className="grid h-12 w-12 place-items-center rounded-full text-xl font-bold text-white" style={{ background: v.primaryColor }}>
                {(v.shortName || v.name).trim()[0]}
              </span>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn-outline text-sm">
              {busy ? "আপলোড হচ্ছে…" : v.logoUrl ? "লোগো বদলান" : "📷 লোগো দিন"}
            </button>
            {v.logoUrl && (
              <button type="button" onClick={() => set({ logoUrl: "" })} className="btn-outline text-sm text-red-600">
                ✕ সরান
              </button>
            )}
          </div>
        </div>
        <div className="flex items-end gap-4">
          <label className="text-sm">
            মূল রং <input type="color" value={v.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} className="ml-1 h-8 w-12 align-middle" />
          </label>
          <label className="text-sm">
            বাটনের রং <input type="color" value={v.accentColor} onChange={(e) => set({ accentColor: e.target.value })} className="ml-1 h-8 w-12 align-middle" />
          </label>
        </div>
      </fieldset>

      <fieldset className="card grid gap-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">যোগাযোগ</legend>
        {T({ k: "hotline", label: "হটলাইন (উপরের সবুজ বারে)", ph: "01978 841 840" })}
        {T({ k: "whatsapp", label: "WhatsApp নম্বর (দেশের কোডসহ)", ph: "8801978841840" })}
        {T({ k: "email", label: "ইমেইল" })}
        {T({ k: "address", label: "ঠিকানা" })}
        {T({ k: "facebook", label: "Facebook পেজের লিংক", ph: "https://www.facebook.com/…" })}
        {T({ k: "youtube", label: "YouTube চ্যানেলের লিংক", ph: "https://www.youtube.com/@…" })}
      </fieldset>

      <fieldset className="card grid gap-3">
        <legend className="px-1 text-sm font-semibold">বইয়ের পাতার ৩টা কার্ড (বিবরণের নিচে)</legend>
        {[0, 1, 2].map((i) => {
          const c = v.productTrust[i] ?? { icon: "check2-circle", top: "", title: "" };
          const put = (p: Partial<typeof c>) => {
            const l = [0, 1, 2].map((k) => v.productTrust[k] ?? { icon: "check2-circle", top: "", title: "" });
            l[i] = { ...c, ...p };
            set({ productTrust: l });
          };
          return (
            <div key={i} className="grid gap-2 md:grid-cols-[180px_1fr_1fr]">
              <select value={c.icon} onChange={(e) => put({ icon: e.target.value })} className="input">
                {TRUST_ICONS.map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
              <input value={c.top} onChange={(e) => put({ top: e.target.value })} className="input" placeholder="ছোট লেখা — যেমন: সারা বাংলাদেশে" />
              <input value={c.title} onChange={(e) => put({ title: e.target.value })} className="input" placeholder="বড় লেখা — যেমন: হোম ডেলিভারি (খালি = কার্ড দেখাবে না)" />
            </div>
          );
        })}
      </fieldset>

      <fieldset className="card grid gap-3 md:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">অর্ডার ও ডেলিভারি</legend>
        <div className="md:col-span-2">
          <label className="label">ডেলিভারি এলাকা ও চার্জ — প্রতি লাইনে: এলাকা | টাকা</label>
          <textarea value={v.shipZonesText} onChange={(e) => set({ shipZonesText: e.target.value })} rows={3} className="input w-full font-mono text-sm" placeholder={"রাজশাহী সিটির ভেতরে | 60\nরাজশাহীর বাইরে (সারাদেশ) | 120"} />
          <p className="mt-1 text-xs text-gray-500">কাস্টমার অর্ডারের সময় এখান থেকে একটা এলাকা বেছে নেবে; চার্জটা বিক্রয়ের সার্ভিস চার্জে বসবে।</p>
        </div>
        <div>
          <label className="label">এত টাকা বা বেশির অর্ডারে ডেলিভারি ফ্রি (0 = বন্ধ)</label>
          <input type="number" min={0} value={v.freeShipOver} onChange={(e) => set({ freeShipOver: Number(e.target.value) || 0 })} className="input w-full" />
        </div>
        {T({ k: "bkash", label: "বিকাশ/নগদ নম্বর (খালি = শুধু ক্যাশ অন ডেলিভারি)", ph: "01XXXXXXXXX (পার্সোনাল)" })}
        {T({ k: "freeShipNote", label: "কার্ট/চেকআউটে ছোট নোট (ঐচ্ছিক)", ph: "১০০০ টাকার বেশি অর্ডারে ডেলিভারি ফ্রি", wide: true })}
        <div className="md:col-span-2">
          <label className="label">অর্ডার হওয়ার পর কাস্টমারকে যা দেখাবে</label>
          <textarea value={v.orderNote} onChange={(e) => set({ orderNote: e.target.value })} rows={2} className="input w-full" />
        </div>
      </fieldset>

      <fieldset className="card grid gap-3">
        <legend className="px-1 text-sm font-semibold">Facebook বিজ্ঞাপন</legend>
        {T({ k: "fbPixel", label: "Facebook Pixel ID (খালি = বন্ধ)", ph: "123456789012345" })}
        <p className="-mt-2 text-xs text-gray-500">Meta Events Manager → আপনার Pixel (Dataset) → Settings থেকে ID-টা কপি করুন। সব ল্যান্ডিং পেইজে চলবে; চাইলে বিল্ডারের &quot;পেইজ&quot; ট্যাবে কোনো পেইজে আলাদা ID দেওয়া যায়।</p>
      </fieldset>

      <fieldset className="card grid gap-3">
        <legend className="px-1 text-sm font-semibold">ফুটার</legend>
        <div>
          <label className="label">ফুটারের লেখা (খালি থাকলে এক লাইনের পরিচয়)</label>
          <textarea value={v.footerAbout} onChange={(e) => set({ footerAbout: e.target.value })} rows={2} className="input w-full" />
        </div>
        <div>
          <label className="label">ফুটারের লিংক — প্রতি লাইনে: লেখা | লিংক</label>
          <textarea value={v.footerLinksText} onChange={(e) => set({ footerLinksText: e.target.value })} rows={4} className="input w-full font-mono text-sm" />
          <p className="mt-1 text-xs text-gray-500">নিচের পাতাগুলোর লিংক হবে /page/স্লাগ — যেমন /page/privacy-policy</p>
        </div>
      </fieldset>

      <fieldset className="card space-y-3">
        <legend className="px-1 text-sm font-semibold">আলাদা লেখার পাতা (গোপনীয়তা নীতি, শর্তাবলী, যোগাযোগ…)</legend>
        {pg.map((x, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap gap-2">
              <input value={x.title} onChange={(e) => setPg(pg.map((y, k) => (k === i ? { ...y, title: e.target.value } : y)))} className="input flex-1" placeholder="শিরোনাম" />
              <input value={x.slug} onChange={(e) => setPg(pg.map((y, k) => (k === i ? { ...y, slug: e.target.value } : y)))} className="input w-48 font-mono text-sm" placeholder="slug (ইংরেজিতে)" />
              <a href={`${shopUrl}/page/${x.slug}`} target="_blank" className="btn-outline text-sm">
                দেখুন ↗
              </a>
              <button type="button" onClick={() => setPg(pg.filter((_, k) => k !== i))} className="btn-outline text-sm text-red-600">
                ✕
              </button>
            </div>
            <textarea value={x.body} onChange={(e) => setPg(pg.map((y, k) => (k === i ? { ...y, body: e.target.value } : y)))} rows={6} className="input w-full text-sm" placeholder="লেখা — ফাঁকা লাইন দিলে নতুন অনুচ্ছেদ" />
          </div>
        ))}
        <button type="button" onClick={() => setPg([...pg, { slug: "", title: "", body: "" }])} className="btn-outline text-sm">
          ＋ নতুন পাতা
        </button>
      </fieldset>

      <div className="flex items-center gap-3">
        <a href={shopUrl || "/shop"} target="_blank" className="text-sm text-brand hover:underline">
          🌐 ওয়েবসাইট খুলুন ↗
        </a>
        <button disabled={pending || busy} className="btn-primary ml-auto px-6 py-2.5 disabled:opacity-50">
          {pending ? "সেভ হচ্ছে…" : "💾 সেভ করুন"}
        </button>
      </div>
    </form>
  );
}
