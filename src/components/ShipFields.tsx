"use client";

import { useState } from "react";
import type { ShipInfo } from "@/lib/shipping";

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
              <label className="label">{bn ? "ঠিকানা" : "Address"}</label>
              <textarea value={value.address} onChange={(e) => set({ address: e.target.value })} rows={2} maxLength={1000} className="input" />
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
