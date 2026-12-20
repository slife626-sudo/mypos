"use client";

import { useState } from "react";
import type { ShipInfo } from "@/lib/shipping";
import { AreaFields } from "./AreaFields";

type Sender = { name: string; phone?: string | null; address?: string | null };

/**
 * শিপিং / প্রাপক ও প্রেরকের ঘর।
 *  toggle=true → "ভিন্ন ঠিকানায় পাঠাতে হবে" চেকবক্স দিয়ে খোলে (বিক্রয় ফর্ম)
 *  toggle=false → সব সময় খোলা (চালান এডিট)
 */
export function ShipFields({
  value,
  onChange,
  lang,
  toggle = true,
  sender,
}: {
  value: ShipInfo;
  onChange: (v: ShipInfo) => void;
  lang: "bn" | "en";
  toggle?: boolean;
  sender?: Sender | null;
}) {
  const bn = lang === "bn";
  const set = (p: Partial<ShipInfo>) => onChange({ ...value, ...p });
  const hasFrom = Boolean(value.fromName || value.fromPhone || value.fromAddress);
  const [fromOpen, setFromOpen] = useState(hasFrom || !toggle);
  const open = !toggle || value.on;

  return (
    <div className={`rounded-xl border p-3 ${open ? "border-teal-300 bg-teal-50/40" : "border-dashed border-gray-300 bg-white"}`}>
      {toggle ? (
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
          <input type="checkbox" checked={value.on} onChange={(e) => set({ on: e.target.checked })} className="h-4 w-4 accent-teal-600" />
          🚚 {bn ? "ভিন্ন ঠিকানায় পাঠাতে হবে (শিপিং / প্রাপক আলাদা)" : "Ship to a different address"}
          {!value.on && <span className="font-normal text-gray-500">{bn ? "— বিল কাস্টমারের নামেই থাকবে" : "— billing stays with the customer"}</span>}
        </label>
      ) : (
        <div className="text-sm font-semibold text-gray-800">🚚 {bn ? "শিপিং / প্রাপক" : "Ship to / recipient"}</div>
      )}

      {open && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4">
              <label className="label">{bn ? "প্রাপকের নাম" : "Recipient name"}</label>
              <input value={value.name} onChange={(e) => set({ name: e.target.value })} maxLength={200} className="input" />
            </div>
            <div className="md:col-span-3">
              <label className="label">{bn ? "মোবাইল" : "Mobile"}</label>
              <input value={value.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={50} inputMode="tel" className="input" placeholder="01XXXXXXXXX" />
            </div>
            <div className="md:col-span-2">
              <label className="label">{bn ? "ডেলিভারি তারিখ" : "Delivery date"}</label>
              <input type="date" value={value.date} onChange={(e) => set({ date: e.target.value })} className="input" />
            </div>
            <div className="md:col-span-3">
              <label className="label">{bn ? "ডেলিভারি নোট / কুরিয়ার" : "Delivery note / courier"}</label>
              <input value={value.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} className="input" placeholder={bn ? "যেমন: সুন্দরবন কুরিয়ার" : "e.g. courier name"} />
            </div>
            <div className="md:col-span-12">
              <AreaFields value={value.address} onChange={(v) => set({ address: v })} bn={bn} idPrefix="ship-area" addressLabel={bn ? "ঠিকানা" : "Address"} textareaClass="input" />
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white p-2">
            <button type="button" onClick={() => setFromOpen((x) => !x)} className="text-sm font-semibold text-gray-700">
              {fromOpen ? "▾" : "▸"} {bn ? "প্রেরক (চালানে) — খালি রাখলে কোম্পানির তথ্য বসবে" : "Sender (on challan) — blank = company"}
              {sender && !hasFrom && <span className="ml-1 font-normal text-gray-500">({sender.name})</span>}
            </button>
            {fromOpen && (
              <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="label">{bn ? "প্রেরকের নাম" : "Sender name"}</label>
                  <input value={value.fromName} onChange={(e) => set({ fromName: e.target.value })} maxLength={200} className="input" placeholder={sender?.name ?? ""} />
                </div>
                <div className="md:col-span-3">
                  <label className="label">{bn ? "মোবাইল" : "Mobile"}</label>
                  <input value={value.fromPhone} onChange={(e) => set({ fromPhone: e.target.value })} maxLength={50} className="input" placeholder={sender?.phone ?? ""} />
                </div>
                <div className="md:col-span-4">
                  <label className="label">{bn ? "ঠিকানা" : "Address"}</label>
                  <input value={value.fromAddress} onChange={(e) => set({ fromAddress: e.target.value })} maxLength={1000} className="input" placeholder={sender?.address ?? ""} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ছোট রূপ (সেভ বাটনের উপরে): "🚚 ভিন্ন ঠিকানায় পাঠাতে" চেকবক্স —
 * টিক দিলে পপআপে প্রাপক/প্রেরকের ফর্ম; দেওয়া হলে নিচে ছোট সারাংশ ও "বদলান"।
 */
export function ShipToggle({
  value,
  onChange,
  lang,
  sender,
}: {
  value: ShipInfo;
  onChange: (v: ShipInfo) => void;
  lang: "bn" | "en";
  sender?: Sender | null;
}) {
  const bn = lang === "bn";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ShipInfo>(value);
  const filled = Boolean(value.name || value.phone || value.address);

  const openForm = () => {
    setDraft({ ...value, on: true });
    setOpen(true);
  };
  const ok = () => {
    const has = Boolean(draft.name.trim() || draft.phone.trim() || draft.address.trim());
    onChange({ ...draft, on: has });
    setOpen(false);
  };
  const cancel = () => {
    setOpen(false);
    if (!filled) onChange({ ...value, on: false });
  };

  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
        <input type="checkbox" checked={value.courier} onChange={(e) => onChange({ ...value, courier: e.target.checked })} className="h-4 w-4 accent-orange-600" />
        📦 {bn ? "কুরিয়ারে যাবে" : "Send by courier"}
        <span className="font-normal text-gray-500">{bn ? "(কুরিয়ারের \"বুক বাকি\" তালিকায় আসবে)" : "(shows in courier to-book list)"}</span>
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
        <input
          type="checkbox"
          checked={value.on}
          onChange={(e) => (e.target.checked ? openForm() : onChange({ ...value, on: false }))}
          className="h-4 w-4 accent-teal-600"
        />
        🚚 {bn ? "ভিন্ন ঠিকানায় পাঠাতে" : "Ship to another address"}
      </label>
      {value.on && filled && (
        <div className="mt-1.5 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1.5 text-xs text-teal-900">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{[value.name, value.phone].filter(Boolean).join(" · ")}</div>
              {value.address && <div className="line-clamp-2 text-gray-700">{value.address}</div>}
              {(value.date || value.note) && <div className="text-gray-600">{[value.date, value.note].filter(Boolean).join(" · ")}</div>}
            </div>
            <button type="button" onClick={openForm} className="shrink-0 font-semibold text-brand hover:underline">
              ✏️ {bn ? "বদলান" : "Edit"}
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:items-center" onClick={cancel}>
          <div className="w-full max-w-3xl space-y-3 rounded-xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && cancel()}>
            <div className="flex items-center gap-2">
              <b className="text-base">🚚 {bn ? "শিপিং / প্রাপক (বিল কাস্টমারের নামেই থাকবে)" : "Ship to (billing stays with the customer)"}</b>
              <button type="button" onClick={cancel} className="ml-auto rounded px-2 text-gray-500 hover:bg-gray-100" aria-label={bn ? "বন্ধ" : "Close"}>
                ✕
              </button>
            </div>
            <ShipFields value={draft} onChange={setDraft} lang={lang} toggle={false} sender={sender} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={cancel} className="btn-outline">
                {bn ? "বাতিল" : "Cancel"}
              </button>
              <button type="button" onClick={ok} className="btn-primary bg-teal-600 hover:bg-teal-700">
                ✓ {bn ? "ঠিক আছে" : "OK"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
