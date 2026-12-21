"use client";

import { useActionState } from "react";
import { openFair } from "./actions";

export function OpenFairForm({ warehouses, today }: { warehouses: { id: number; name: string }[]; today: string }) {
  const [st, act, busy] = useActionState(openFair, undefined);
  return (
    <form action={act} className="card grid gap-3 md:grid-cols-6">
      <h2 className="font-semibold md:col-span-6">🎪 নতুন মেলা খুলুন</h2>
      <div className="md:col-span-3">
        <label className="label">মেলার নাম *</label>
        <input name="name" required maxLength={120} className="input" placeholder="যেমন: রাজশাহী বিভাগীয় বইমেলা ২০২৬" />
      </div>
      <div className="md:col-span-3">
        <label className="label">জায়গা</label>
        <input name="place" maxLength={200} className="input" placeholder="যেমন: শিল্পকলা একাডেমি মাঠ, স্টল ১২" />
      </div>
      <div className="md:col-span-2">
        <label className="label">শুরু *</label>
        <input type="date" name="start" required defaultValue={today} className="input" />
      </div>
      <div className="md:col-span-2">
        <label className="label">শেষ</label>
        <input type="date" name="end" className="input" />
      </div>
      <div className="md:col-span-2">
        <label className="label">মেলায় ছাড় (%)</label>
        <input name="discount" inputMode="decimal" defaultValue="25" className="input" />
      </div>
      <div className="md:col-span-3">
        <label className="label">বই যাবে কোন গুদাম থেকে *</label>
        <select name="home" className="input" defaultValue={warehouses[0]?.id}>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </div>
      <div className="md:col-span-3">
        <label className="label">দায়িত্বে কে</label>
        <input name="manager" maxLength={120} className="input" placeholder="নাম ও মোবাইল" />
      </div>
      <div className="md:col-span-6">
        <label className="label">নোট</label>
        <input name="note" maxLength={1000} className="input" />
      </div>
      {st?.error && <p role="alert" className="text-sm text-red-700 md:col-span-6">{st.error}</p>}
      <div className="flex items-center gap-3 md:col-span-6">
        <button disabled={busy} className="btn-primary px-6">{busy ? "খোলা হচ্ছে…" : "মেলা খুলুন"}</button>
        <span className="text-sm text-gray-600">মেলার জন্য আলাদা একটা অস্থায়ী গুদাম তৈরি হবে। মেলা বন্ধ হলে সেটা আপনা থেকে বন্ধ হয়ে যাবে।</span>
      </div>
    </form>
  );
}
