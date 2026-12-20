"use client";

import { useEffect, useState } from "react";
import { customerBrief } from "@/app/(app)/sales/ship-actions";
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
  recipient = true,
}: {
  value: ShipInfo;
  onChange: (v: ShipInfo) => void;
  lang: "bn" | "en";
  toggle?: boolean;
  sender?: Sender | null;
  /** false = প্রাপকের নাম/মোবাইল/ঠিকানা লুকানো (কাস্টমারের ঠিকানাতেই যাবে) */
  recipient?: boolean;
}) {
  const bn = lang === "bn";
  const set = (p: Partial<ShipInfo>) => onChange({ ...value, ...p });
  const hasFrom = Boolean(
    value.fromName || value.fromPhone || value.fromAddress,
  );
  const [fromOpen, setFromOpen] = useState(hasFrom || !toggle);
  const open = !toggle || value.on;

  return (
    <div
      className={`rounded-xl border p-3 ${open ? "border-teal-300 bg-teal-50/40" : "border-dashed border-gray-300 bg-white"}`}
    >
      {toggle ? (
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
          <input
            type="checkbox"
            checked={value.on}
            onChange={(e) => set({ on: e.target.checked })}
            className="h-4 w-4 accent-teal-600"
          />
          🚚{" "}
          {bn
            ? "ভিন্ন ঠিকানায় পাঠাতে হবে (শিপিং / প্রাপক আলাদা)"
            : "Ship to a different address"}
          {!value.on && (
            <span className="font-normal text-gray-500">
              {bn
                ? "— বিল কাস্টমারের নামেই থাকবে"
                : "— billing stays with the customer"}
            </span>
          )}
        </label>
      ) : (
        <div className="text-sm font-semibold text-gray-800">
          {recipient ? (bn ? "🚚 শিপিং / প্রাপক" : "🚚 Ship to / recipient") : bn ? "ডেলিভারির তথ্য (ঐচ্ছিক)" : "Delivery details (optional)"}
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            {recipient && (
              <>
                <div className="md:col-span-4">
                  <label className="label">
                    {bn ? "প্রাপকের নাম" : "Recipient name"}
                  </label>
                  <input
                    value={value.name}
                    onChange={(e) => set({ name: e.target.value })}
                    maxLength={200}
                    className="input"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="label">{bn ? "মোবাইল" : "Mobile"}</label>
                  <input
                    value={value.phone}
                    onChange={(e) => set({ phone: e.target.value })}
                    maxLength={50}
                    inputMode="tel"
                    className="input"
                    placeholder="01XXXXXXXXX"
                  />
                </div>
              </>
            )}
            <div className={recipient ? "md:col-span-2" : "md:col-span-4"}>
              <label className="label">
                {bn ? "ডেলিভারি তারিখ" : "Delivery date"}
              </label>
              <input
                type="date"
                value={value.date}
                onChange={(e) => set({ date: e.target.value })}
                className="input"
              />
            </div>
            <div className={recipient ? "md:col-span-3" : "md:col-span-8"}>
              <label className="label">
                {bn ? "ডেলিভারি নোট" : "Delivery note"}
              </label>
              <input
                value={value.note}
                onChange={(e) => set({ note: e.target.value })}
                maxLength={300}
                className="input"
                placeholder={
                  bn ? "যেমন: বিকেলে দেবেন" : "e.g. deliver after 4pm"
                }
              />
            </div>
            {recipient && (
              <div className="md:col-span-12">
                <AreaFields
                  value={value.address}
                  onChange={(v) => set({ address: v })}
                  bn={bn}
                  idPrefix="ship-area"
                  addressLabel={bn ? "ঠিকানা" : "Address"}
                  textareaClass="input"
                />
              </div>
            )}
          </div>

          <div className="rounded-lg border border-gray-200 bg-white p-2">
            <button
              type="button"
              onClick={() => setFromOpen((x) => !x)}
              className="text-sm font-semibold text-gray-700"
            >
              {fromOpen ? "▾" : "▸"}{" "}
              {bn
                ? "প্রেরক (চালানে) — খালি রাখলে কোম্পানির তথ্য বসবে"
                : "Sender (on challan) — blank = company"}
              {sender && !hasFrom && (
                <span className="ml-1 font-normal text-gray-500">
                  ({sender.name})
                </span>
              )}
            </button>
            {fromOpen && (
              <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="label">
                    {bn ? "প্রেরকের নাম" : "Sender name"}
                  </label>
                  <input
                    value={value.fromName}
                    onChange={(e) => set({ fromName: e.target.value })}
                    maxLength={200}
                    className="input"
                    placeholder={sender?.name ?? ""}
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="label">{bn ? "মোবাইল" : "Mobile"}</label>
                  <input
                    value={value.fromPhone}
                    onChange={(e) => set({ fromPhone: e.target.value })}
                    maxLength={50}
                    className="input"
                    placeholder={sender?.phone ?? ""}
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="label">{bn ? "ঠিকানা" : "Address"}</label>
                  <input
                    value={value.fromAddress}
                    onChange={(e) => set({ fromAddress: e.target.value })}
                    maxLength={1000}
                    className="input"
                    placeholder={sender?.address ?? ""}
                  />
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
 * সেভ বাটনের উপরে একটাই টিক: "📦 কুরিয়ারে যাবে"। টিক দিলে পপআপ:
 *  "কাস্টমারের ঠিকানাতেই" (আগে থেকে টিক) → কিছু লিখতে হয় না, কুরিয়ার কাস্টমারের ঠিকানা নেয়;
 *  টিক তুললে প্রাপকের নাম/মোবাইল/ঠিকানা; নিচে ঐচ্ছিক "কুরিয়ার নয়, হাতে পৌঁছাবে" (চালানে ঠিকানা যায়, বুক বাকি-তে আসে না)।
 */
export function ShipToggle({
  value,
  onChange,
  lang,
  sender,
  customerId = null,
}: {
  value: ShipInfo;
  onChange: (v: ShipInfo) => void;
  lang: "bn" | "en";
  sender?: Sender | null;
  customerId?: number | null;
}) {
  const bn = lang === "bn";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ShipInfo>(value);
  const [same, setSame] = useState(true);
  const [hand, setHand] = useState(false);
  const [cust, setCust] = useState<{
    id: number;
    name: string;
    phone: string;
    address: string;
  } | null>(null);
  const active = value.courier || value.on;
  const filled = Boolean(value.name || value.phone || value.address);

  useEffect(() => {
    if (!customerId || cust?.id === customerId) return;
    let live = true;
    customerBrief(customerId)
      .then((c) => live && setCust(c ? { id: customerId, ...c } : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [customerId, cust?.id]);
  const c = customerId && cust?.id === customerId ? cust : null;
  const canSame = Boolean(c && c.address.trim());

  const openForm = () => {
    setDraft(value);
    // আগে আলাদা ঠিকানা দেওয়া থাকলে সেটাই খোলে; নইলে "কাস্টমারের ঠিকানাতেই"
    setSame(!(value.on && filled) && Boolean(customerId));
    setHand(value.on && !value.courier);
    setOpen(true);
  };
  const ok = () => {
    const useSame = same && canSame;
    const has = Boolean(
      draft.name.trim() || draft.phone.trim() || draft.address.trim(),
    );
    if (hand) {
      // হাতে পৌঁছানো: চালানে ঠিকানা লাগে, তাই একই ঠিকানা হলে কাস্টমারেরটা বসে
      const v =
        useSame && c
          ? { ...draft, name: c.name, phone: c.phone, address: c.address }
          : draft;
      onChange({ ...v, courier: false, on: useSame || has });
    } else onChange({ ...draft, courier: true, on: !useSame && has });
    setOpen(false);
  };
  const cancel = () => setOpen(false);
  const summary = !active
    ? null
    : value.on && filled
      ? {
          head: value.courier
            ? bn
              ? "📦 কুরিয়ারে যাবে"
              : "📦 By courier"
            : bn
              ? "🚚 হাতে পৌঁছাবে (কুরিয়ার নয়)"
              : "🚚 Hand delivery",
          who: [value.name, value.phone].filter(Boolean).join(" · "),
          addr: value.address,
        }
      : {
          head: bn
            ? "📦 কুরিয়ারে যাবে · কাস্টমারের ঠিকানায়"
            : "📦 By courier · customer's address",
          who: c ? [c.name, c.phone].filter(Boolean).join(" · ") : "",
          addr: c
            ? c.address ||
              (bn
                ? "⚠ কাস্টমারের ঠিকানা নেই, বদলান চেপে লিখুন"
                : "⚠ No customer address")
            : customerId
              ? ""
              : bn
                ? "⚠ সাধারণ কাস্টমার, বদলান চেপে ঠিকানা লিখুন"
                : "⚠ Walk-in: add an address",
        };

  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) =>
            e.target.checked
              ? openForm()
              : onChange({ ...value, courier: false, on: false })
          }
          className="h-4 w-4 accent-orange-600"
        />
        📦 {bn ? "কুরিয়ারে যাবে" : "Send by courier"}
      </label>
      {summary && (
        <div className="mt-1.5 rounded-lg border border-orange-200 bg-orange-50/60 px-2.5 py-1.5 text-xs text-orange-950">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{summary.head}</div>
              {summary.who && <div className="truncate">{summary.who}</div>}
              {summary.addr && (
                <div className="line-clamp-2 text-gray-700">{summary.addr}</div>
              )}
              {(value.date || value.note) && (
                <div className="text-gray-600">
                  {[value.date, value.note].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={openForm}
              className="shrink-0 font-semibold text-brand hover:underline"
            >
              ✏️ {bn ? "বদলান" : "Edit"}
            </button>
          </div>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:items-center"
          onClick={cancel}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={bn ? "কুরিয়ারে পাঠানো" : "Send by courier"}
            className="w-full max-w-3xl space-y-3 rounded-xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
          >
            <div className="flex items-center gap-2">
              <b className="text-base">
                📦{" "}
                {bn
                  ? "কুরিয়ারে পাঠানো (বিল কাস্টমারের নামেই থাকবে)"
                  : "Send by courier (billing stays with the customer)"}
              </b>
              <button
                type="button"
                onClick={cancel}
                className="ml-auto rounded px-2 text-gray-500 hover:bg-gray-100"
                aria-label={bn ? "বন্ধ" : "Close"}
              >
                ✕
              </button>
            </div>
            <label
              className={`flex items-start gap-2 rounded-lg border p-3 ${same && canSame ? "border-orange-300 bg-orange-50/60" : "border-gray-200"} ${canSame ? "cursor-pointer" : "opacity-70"}`}
            >
              <input
                type="checkbox"
                checked={same && canSame}
                disabled={!canSame}
                onChange={(e) => setSame(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-orange-600"
              />
              <span className="text-sm">
                <b>
                  {bn
                    ? "কাস্টমারের ঠিকানাতেই পাঠাবেন (বিলিং ও শিপিং ঠিকানা একই)"
                    : "Ship to the customer's own address"}
                </b>
                {c ? (
                  <span className="block text-gray-700">
                    {[c.name, c.phone].filter(Boolean).join(" · ")}
                    {c.address ? (
                      <span className="block">{c.address}</span>
                    ) : (
                      <span className="block text-amber-800">
                        {bn
                          ? "এই কাস্টমারের ঠিকানা সেভ নেই, নিচে লিখুন"
                          : "No saved address, type below"}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="block text-amber-800">
                    {customerId
                      ? bn
                        ? "কাস্টমারের তথ্য আনা হচ্ছে…"
                        : "Loading…"
                      : bn
                        ? "সাধারণ (নগদ) কাস্টমার, তাই নিচে প্রাপকের ঠিকানা লিখুন"
                        : "Walk-in customer: type the address below"}
                  </span>
                )}
              </span>
            </label>
            <ShipFields
              value={draft}
              onChange={setDraft}
              lang={lang}
              toggle={false}
              sender={sender}
              recipient={!(same && canSame)}
            />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={hand}
                onChange={(e) => setHand(e.target.checked)}
                className="h-4 w-4"
              />
              {bn
                ? 'কুরিয়ার নয়, হাতে পৌঁছাবে (চালানে ঠিকানা যাবে, "বুক বাকি" তালিকায় আসবে না)'
                : "Not by courier, hand delivery"}
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={cancel} className="btn-outline">
                {bn ? "বাতিল" : "Cancel"}
              </button>
              <button type="button" onClick={ok} className="btn-primary">
                ✓ {bn ? "ঠিক আছে" : "OK"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
