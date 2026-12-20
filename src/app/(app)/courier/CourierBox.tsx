"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Draft, Parcel } from "@/lib/courier";
import { GROUP_COLOR, REBOOK, bdPhone, statusBn, statusGroup, trackUrl } from "@/lib/courier-shared";
import { bookAction, refreshAction, setCourierAction } from "./actions";

const tk = (n: number) => `৳ ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** বিলের পাতায়: Steadfast-এ পাঠানো, ট্র্যাকিং ও অবস্থা */
export function CourierBox({ draft, parcels, ready, keys, canBook, start = false, flag = false }: { flag?: boolean; draft: Draft; parcels: Parcel[]; ready: boolean; keys: boolean; canBook: boolean; start?: boolean }) {
  const router = useRouter();
  const active0 = parcels.some((p) => !REBOOK.includes(p.status));
  // কুরিয়ার পাতা থেকে "ঠিকানা লিখুন" চাপলে ফর্ম খোলা অবস্থায় আসে
  const [open, setOpen] = useState(start && !active0 && canBook && ready && keys && draft.status === "posted");
  const [f, setF] = useState({ name: draft.name, phone: draft.phone, address: draft.address, cod: String(draft.cod), note: draft.note });
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const active = parcels.find((p) => !REBOOK.includes(p.status));
  const last = parcels[0];
  const can = canBook && ready && keys && !active && draft.status === "posted";
  const phoneOk = Boolean(bdPhone(f.phone));
  const submit = () =>
    go(async () => {
      const r = await bookAction([{ saleId: draft.saleId, name: f.name, phone: f.phone, address: f.address, cod: Number(f.cod.replace(/,/g, "")), note: f.note }]).catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন", res: undefined }));
      const x = r.res?.[0];
      if (r.error || !x?.ok) return setErr(r.error ?? x?.text ?? "বুক হয়নি");
      setOpen(false);
      setErr("");
      router.refresh();
    });
  const [on, setOn] = useState(draft.courier);
  const toggle = () =>
    go(async () => {
      const r = await setCourierAction([draft.saleId], !on).catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন" }));
      if (r.error) return setErr(r.error);
      setOn(!on);
      setErr("");
      router.refresh();
    });
  const refresh = (id: number) =>
    go(async () => {
      const r = await refreshAction([id]).catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন" }));
      setErr(r.error ?? "");
      router.refresh();
    });
  if (!ready && !parcels.length) return null;
  return (
    <section id="courier" className="no-print card scroll-mt-4 space-y-3" aria-label="কুরিয়ার">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-bold">কুরিয়ার (Steadfast)</h2>
        {can && !open && (
          <button type="button" onClick={() => setOpen(true)} className="btn-primary">
            {last ? "আবার পাঠান" : "Steadfast-এ পাঠান"}
          </button>
        )}
      </div>
      {flag && !active && draft.status === "posted" && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className={on ? "text-orange-800" : "text-gray-600"}>{on ? "📦 কুরিয়ারে যাবে: এই বিল \"বুক বাকি\" তালিকায় আছে" : "এই বিল কুরিয়ারের তালিকায় নেই"}</span>
          {canBook && (
            <button type="button" disabled={busy} onClick={toggle} className="text-brand underline disabled:opacity-50">
              {on ? "তালিকা থেকে সরান" : "তালিকায় তুলুন"}
            </button>
          )}
        </p>
      )}
      {!keys && ready && <p className="text-sm text-amber-800">Steadfast-এর চাবি বসানো হয়নি, তাই পাঠানো যাচ্ছে না।</p>}
      {parcels.map((p) => {
        const g = statusGroup(p.status);
        return (
          <div key={p.id} data-parcel={p.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 border-t border-gray-100 pt-2 text-sm">
            <span className={`rounded-md px-2 py-0.5 ${GROUP_COLOR[g]}`}>{statusBn(p.status)}</span>
            {p.tracking_code && (
              <a href={trackUrl(p.tracking_code)} target="_blank" rel="noreferrer" className="font-mono text-brand hover:underline">
                {p.tracking_code}
              </a>
            )}
            <span>COD {tk(Number(p.cod_amount))}</span>
            <span className="text-gray-600">{p.recipient_name}, {p.recipient_phone}</span>
            {keys && !["delivered", "partial_delivered", "failed", "cancelled_return_received", "partial_delivered_return_received"].includes(p.status) && (
              <button type="button" onClick={() => refresh(p.id)} disabled={busy} className="text-brand hover:underline">
                অবস্থা দেখুন
              </button>
            )}
            {p.message && <p className="w-full text-gray-700">{p.message}</p>}
          </div>
        );
      })}
      {open && (
        <form
          className="space-y-3 border-t border-gray-100 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">প্রাপকের নাম</span>
              <input name="cname" value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} className="input" required />
            </label>
            <label>
              <span className="label">মোবাইল</span>
              <input name="cphone" value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} className={`input ${f.phone && !phoneOk ? "border-red-400" : ""}`} required />
              {f.phone && !phoneOk && <span className="text-sm text-red-700">০১ দিয়ে শুরু ১১ সংখ্যার নম্বর দিন</span>}
            </label>
            <label className="sm:col-span-2">
              <span className="label">পুরো ঠিকানা (এলাকা, থানা, জেলা)</span>
              <textarea name="caddr" autoFocus={start} value={f.address} maxLength={490} rows={2} onChange={(e) => setF({ ...f, address: e.target.value })} className="input" required />
            </label>
            <label>
              <span className="label">COD: কুরিয়ার কত টাকা তুলবে</span>
              <input name="ccod" value={f.cod} inputMode="decimal" onChange={(e) => setF({ ...f, cod: e.target.value })} className="input text-right tabular-nums" />
              <span className="text-xs text-gray-600">বিলের বাকি {tk(draft.cod)}। টাকা আগেই নিয়ে থাকলে ০ দিন।</span>
            </label>
            <label>
              <span className="label">কুরিয়ারের জন্য নোট (ঐচ্ছিক)</span>
              <input name="cnote" value={f.note} maxLength={480} onChange={(e) => setF({ ...f, note: e.target.value })} className="input" placeholder="যেমন: বিকেলে দেবেন" />
            </label>
          </div>
          {draft.items && <p className="text-sm text-gray-600">পার্সেলে: {draft.items}</p>}
          {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
          <div className="flex gap-2">
            <button disabled={busy || !phoneOk} className="btn-primary px-5 py-2.5 disabled:opacity-50">{busy ? "পাঠানো হচ্ছে…" : "বুক করুন"}</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-outline">বাতিল</button>
          </div>
        </form>
      )}
      {!open && err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </section>
  );
}
