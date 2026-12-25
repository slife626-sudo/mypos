"use client";

import { useActionState } from "react";
import { addWhatsApp } from "../actions";

export function WhatsAppForm({ en }: { en: boolean }) {
  const L = (b: string, e: string) => (en ? e : b);
  const [state, act, busy] = useActionState(addWhatsApp, null);
  return (
    <form action={act} autoComplete="off" className="card space-y-4 p-4">
      {state?.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <label className="block text-sm font-medium">
        Phone number ID
        <input name="phoneId" required inputMode="numeric" autoComplete="off" className="input mt-1" />
        <span className="mt-1 block text-xs font-normal text-gray-600">{L("মোবাইল নম্বর নয়, তার নিচে লেখা লম্বা নম্বরটা", "Not the phone number itself, the long ID shown below it")}</span>
      </label>
      <label className="block text-sm font-medium">
        WhatsApp Business Account ID
        <input name="wabaId" required inputMode="numeric" autoComplete="off" className="input mt-1" />
      </label>
      <label className="block text-sm font-medium">
        Access token
        <input name="token" type="password" required autoComplete="new-password" className="input mt-1" />
        <span className="mt-1 block text-xs font-normal text-gray-600">{L("টেস্ট টোকেন ২৪ ঘণ্টা চলে। শেষ হলে একই ফর্মে নতুনটা দিলেই হবে।", "A test token lasts 24 hours. Submit this form again with a new one when it expires.")}</span>
      </label>
      <button disabled={busy} className="btn-primary min-h-11 disabled:opacity-50">{busy ? L("যাচাই হচ্ছে…", "Checking…") : L("যুক্ত করুন", "Connect")}</button>
    </form>
  );
}
