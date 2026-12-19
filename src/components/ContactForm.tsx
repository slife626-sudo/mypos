"use client";

import { useEffect, useRef, useState } from "react";
import { AreaFields } from "./AreaFields";
import { saveContact } from "@/app/(app)/contacts/actions";
import type { ContactInput, ContactResult } from "@/lib/contact-types";
import { TIERS } from "@/lib/tiers";

type Ok = Extract<ContactResult, { ok: true }>;

const T = {
  bn: {
    titleNew: "নতুন কাস্টমার / সাপ্লায়ার", titleEdit: "কাস্টমার / সাপ্লায়ার এডিট", name: "নাম", mobile: "মোবাইল নম্বর", email: "ইমেইল", address: "ঠিকানা",
    type: "ধরন", customer: "কাস্টমার", supplier: "সাপ্লায়ার", custHint: "আমরা যার কাছে বিক্রি করি", suppHint: "যার কাছ থেকে কিনি (প্রকাশনী ইত্যাদি)",
    tier: "দামের ক্যাটাগরি (ডিফল্ট)", full: "পূর্ণ দাম (MRP)", tierHint: "এই কাস্টমারকে বিক্রির সময় আইটেমের এই প্রাইস লিস্টের দাম নিজে থেকে বসবে",
    more: "আরও তথ্য", code: "কোড", custOpening: "প্রারম্ভিক বকেয়া (কাস্টমার)", creditLimit: "ক্রেডিট লিমিট", suppOpening: "প্রারম্ভিক পাওনা (সাপ্লায়ার)", active: "সক্রিয়",
    save: "সেভ করুন", saving: "সেভ হচ্ছে…", cancel: "বাতিল", locked: "আগে থেকেই আছে — সরানো যায় না", pick: "অন্তত একটা বাছুন",
  },
  en: {
    titleNew: "New customer / supplier", titleEdit: "Edit customer / supplier", name: "Name", mobile: "Mobile", email: "Email", address: "Address",
    type: "Type", customer: "Customer", supplier: "Supplier", custHint: "We sell to them", suppHint: "We buy from them (publishers etc.)",
    tier: "Default price category", full: "Full price (MRP)", tierHint: "Prices from this price list are used automatically when selling to this customer",
    more: "More details", code: "Code", custOpening: "Opening due (customer)", creditLimit: "Credit limit", suppOpening: "Opening payable (supplier)", active: "Active",
    save: "Save", saving: "Saving…", cancel: "Cancel", locked: "Already exists — cannot remove", pick: "Pick at least one",
  },
};

function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} flex-none fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]`} aria-hidden>
      <path d={d} />
    </svg>
  );
}
const I = {
  user: "M20 21a8 8 0 0 0-16 0M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  tag: "M3 12V3h9l9 9-9 9zM7.5 7.5h.01",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12M18 6 6 18",
};

/**
 * কাস্টমার/সাপ্লায়ারের ফর্ম — পপআপ (বিক্রয়/ক্রয় ফর্ম থেকে) বা পূর্ণ পেইজ (হিসাব → কাস্টমার / সাপ্লায়ার)
 */
export function ContactForm({
  initial,
  lang,
  mode,
  onSaved,
  onCancel,
}: {
  initial: ContactInput;
  lang: "bn" | "en";
  mode: "popup" | "page";
  onSaved: (r: Ok) => void;
  onCancel: () => void;
}) {
  const t = T[lang];
  const [f, setF] = useState<ContactInput>(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const up = (p: Partial<ContactInput>) => {
    setF((x) => ({ ...x, ...p }));
    setErr("");
  };
  const lockC = initial.customerId != null;
  const lockS = initial.supplierId != null;
  const editing = lockC || lockS;

  useEffect(() => {
    if (!f.name) nameRef.current?.focus();
    if (mode !== "popup") return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!f.name.trim()) {
      setErr(t.name + " *");
      nameRef.current?.focus();
      return;
    }
    if (!f.isCustomer && !f.isSupplier) {
      setErr(t.pick);
      return;
    }
    setBusy(true);
    try {
      const r = await saveContact(f, mode === "popup");
      if (!r.ok) setErr(r.error);
      else onSaved(r);
    } catch {
      setErr(lang === "bn" ? "সেভ করা যায়নি, আবার চেষ্টা করুন" : "Could not save, try again");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded-lg border border-gray-300 bg-white py-2 pr-3 pl-9 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none";
  const lbl = "mb-1 block text-xs font-semibold text-gray-600";
  const withIcon = (icon: string, el: React.ReactNode) => (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400">
        <Icon d={icon} />
      </span>
      {el}
    </div>
  );

  const RoleCard = ({ on, locked, title, hint, toggle }: { on: boolean; locked: boolean; title: string; hint: string; toggle: () => void }) => (
    <button
      type="button"
      onClick={() => !locked && toggle()}
      title={locked ? t.locked : undefined}
      className={`flex items-start gap-3 rounded-xl border-2 p-3 text-left transition ${on ? "border-brand bg-blue-50" : "border-gray-200 bg-white hover:border-gray-300"} ${locked ? "cursor-default" : ""}`}
    >
      <span className={`mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md border-2 ${on ? "border-brand bg-brand text-white" : "border-gray-300"}`}>
        {on && <Icon d={I.check} className="h-3.5 w-3.5" />}
      </span>
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
    </button>
  );

  const body = (
    <div className="space-y-4">
      <div>
        <label className={lbl}>{t.name} *</label>
        {withIcon(I.user, <input ref={nameRef} value={f.name} onChange={(e) => up({ name: e.target.value })} maxLength={200} className={field} />)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={lbl}>{t.mobile}</label>
          {withIcon(I.phone, <input value={f.phone} onChange={(e) => up({ phone: e.target.value })} inputMode="tel" placeholder="01XXXXXXXXX" maxLength={50} className={field} />)}
        </div>
        <div>
          <label className={lbl}>{t.email}</label>
          {withIcon(I.mail, <input type="email" value={f.email} onChange={(e) => up({ email: e.target.value })} placeholder="name@example.com" maxLength={200} className={field} />)}
        </div>
      </div>
      <AreaFields
        value={f.address}
        onChange={(v) => up({ address: v })}
        bn={lang === "bn"}
        idPrefix="ct-area"
        addressLabel={t.address}
        labelClass={lbl}
        textareaClass={field + " resize-y"}
        icon={
          <span className="pointer-events-none absolute top-2.5 left-3 text-gray-400">
            <Icon d={I.pin} />
          </span>
        }
      />
      <div>
        <label className={lbl}>{t.type}</label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <RoleCard on={f.isCustomer} locked={lockC} title={t.customer} hint={t.custHint} toggle={() => up({ isCustomer: !f.isCustomer })} />
          <RoleCard on={f.isSupplier} locked={lockS} title={t.supplier} hint={t.suppHint} toggle={() => up({ isSupplier: !f.isSupplier })} />
        </div>
      </div>
      {f.isCustomer && (
        <div>
          <label className={lbl}>{t.tier}</label>
          {withIcon(
            I.tag,
            <select value={f.priceTier} onChange={(e) => up({ priceTier: e.target.value })} className={field}>
              <option value="">{t.full}</option>
              {TIERS.map((x) => (
                <option key={x.key} value={x.key}>{x.label}</option>
              ))}
            </select>,
          )}
          <p className="mt-1 text-xs text-gray-500">{t.tierHint}</p>
        </div>
      )}
      {mode === "page" && (
        <details className="rounded-xl border border-gray-200 p-3" open={editing}>
          <summary className="cursor-pointer text-sm font-semibold text-gray-700">{t.more}</summary>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={lbl}>{t.code}</label>
              <input value={f.code ?? ""} onChange={(e) => up({ code: e.target.value })} maxLength={32} className="input" />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.active ?? true} onChange={(e) => up({ active: e.target.checked })} className="h-4 w-4" />
              {t.active}
            </label>
            {f.isCustomer && (
              <>
                <div>
                  <label className={lbl}>{t.custOpening}</label>
                  <input value={f.custOpening ?? "0"} onChange={(e) => up({ custOpening: e.target.value })} inputMode="decimal" className="input text-right" />
                </div>
                <div>
                  <label className={lbl}>{t.creditLimit}</label>
                  <input value={f.creditLimit ?? "0"} onChange={(e) => up({ creditLimit: e.target.value })} inputMode="decimal" className="input text-right" />
                </div>
              </>
            )}
            {f.isSupplier && (
              <div>
                <label className={lbl}>{t.suppOpening}</label>
                <input value={f.suppOpening ?? "0"} onChange={(e) => up({ suppOpening: e.target.value })} inputMode="decimal" className="input text-right" />
              </div>
            )}
          </div>
        </details>
      )}
      {err && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );

  const footer = (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="btn-outline">{t.cancel}</button>
      <button type="button" onClick={submit} disabled={busy} className="btn-primary min-w-28 justify-center disabled:opacity-60">
        {busy ? t.saving : t.save}
      </button>
    </div>
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.defaultPrevented && (e.target as HTMLElement).tagName === "INPUT") {
      e.preventDefault();
      submit();
    }
  };

  if (mode === "page") {
    return (
      <div className="card max-w-2xl space-y-5" onKeyDown={onKey}>
        {body}
        <div className="border-t pt-4">{footer}</div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[8vh] backdrop-blur-[1px]" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="dialog" aria-modal="true" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" onKeyDown={onKey}>
        <div className="flex items-center gap-3 border-b bg-gradient-to-r from-blue-50 to-white px-5 py-4">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white">
            <Icon d={I.user} />
          </span>
          <h2 className="text-base font-bold text-gray-900">{editing ? t.titleEdit : t.titleNew}</h2>
          <button type="button" onClick={onCancel} aria-label={t.cancel} className="ml-auto rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
            <Icon d={I.x} />
          </button>
        </div>
        <div className="max-h-[65vh] overflow-y-auto px-5 py-4">{body}</div>
        <div className="border-t bg-gray-50 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}
