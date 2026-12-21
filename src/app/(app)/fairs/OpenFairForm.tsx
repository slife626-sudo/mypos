"use client";

import { useActionState, useEffect } from "react";
import { TIERS } from "@/lib/tiers";
import { openFair, reopenFair, updateFair } from "./actions";

type Init = { name: string; place: string; start: string; end: string; tier: string; manager: string; note: string };

/** মেলা খোলা বা এডিট: দুই সারিতে সব ঘর */
export function FairForm({ warehouses = [], today, edit, reopen, onDone }: { warehouses?: { id: number; name: string }[]; today: string; edit?: { id: number } & Init; reopen?: { id: number; series: string } & Init; onDone?: () => void }) {
  const [st, act, busy] = useActionState(reopen ? reopenFair : edit ? updateFair : openFair, undefined);
  useEffect(() => {
    if (st && "ok" in st && st.ok) onDone?.();
  }, [st, onDone]);
  const d: Init = reopen ?? edit ?? { name: "", place: "", start: today, end: "", tier: "", manager: "", note: "" };
  const fixed = Boolean(edit || reopen);
  return (
    <form action={act} className="card grid grid-cols-2 gap-3 md:grid-cols-12">
      {!fixed && <h2 className="col-span-2 font-semibold md:col-span-12">🎪 নতুন মেলা খুলুন</h2>}
      {reopen && <h2 className="col-span-2 font-semibold md:col-span-12">🔁 নতুন বছরে আবার শুরু (একই গুদাম ও কাস্টমার)</h2>}
      {(edit || reopen) && <input type="hidden" name="fairId" value={(edit ?? reopen)!.id} />}
      <div className="col-span-2 md:col-span-3">
        <label className="label">মেলার নাম *</label>
        <input name="name" required maxLength={120} defaultValue={d.name} className="input" placeholder="যেমন: রাজশাহী বইমেলা ২০২৬" />
      </div>
      <div className="col-span-2 md:col-span-3">
        <label className="label">জায়গা</label>
        <input name="place" maxLength={200} defaultValue={d.place} className="input" placeholder="যেমন: শিল্পকলা মাঠ, স্টল ১২" />
      </div>
      <div className="md:col-span-2">
        <label className="label">শুরু *</label>
        <input type="date" name="start" required defaultValue={d.start} className="input" />
      </div>
      <div className="md:col-span-2">
        <label className="label">শেষ</label>
        <input type="date" name="end" defaultValue={d.end} className="input" />
      </div>
      <div className="col-span-2 md:col-span-2">
        <label className="label">ছাড়ের প্রাইস লিস্ট</label>
        <select name="tier" defaultValue={d.tier} className="input">
          <option value="">ছাড় নেই (মুদ্রিত দাম)</option>
          {TIERS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      {reopen && (
        <div className="col-span-2 md:col-span-3">
          <label className="label">প্রতি বছরের একই নাম (সাল ছাড়া)</label>
          <input name="series" maxLength={120} defaultValue={reopen.series} className="input" placeholder="যেমন: তাবলীগী ইজতেমা" />
        </div>
      )}
      {!fixed && (
        <div className="col-span-2 md:col-span-3">
          <label className="label">বই যাবে কোন গুদাম থেকে *</label>
          <select name="home" className="input" defaultValue={warehouses[0]?.id}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className={`col-span-2 ${edit ? "md:col-span-4" : "md:col-span-3"}`}>
        <label className="label">দায়িত্বে কে</label>
        <input name="manager" maxLength={120} defaultValue={d.manager} className="input" placeholder="নাম ও মোবাইল" />
      </div>
      <div className={`col-span-2 ${edit ? "md:col-span-5" : "md:col-span-4"}`}>
        <label className="label">নোট</label>
        <input name="note" maxLength={1000} defaultValue={d.note} className="input" />
      </div>
      <div className={`col-span-2 flex items-end gap-2 ${edit ? "md:col-span-3" : "md:col-span-2"}`}>
        <button disabled={busy} className="btn-primary h-10 w-full">
          {busy ? "…" : reopen ? "শুরু করুন" : edit ? "সেভ" : "মেলা খুলুন"}
        </button>
        {fixed && (
          <button type="button" onClick={onDone} className="btn-outline h-10">
            বাতিল
          </button>
        )}
      </div>
      {st?.error && (
        <p role="alert" className="col-span-2 text-sm text-red-700 md:col-span-12">
          {st.error}
        </p>
      )}
      <p className="col-span-2 text-sm text-gray-600 md:col-span-12">
        প্রতিটা বইয়ে তার প্রাইস লিস্টে এই ক্যাটাগরির যত % ছাড় দেওয়া আছে, মেলায় সেটাই ধরা হবে। {!fixed && "মেলার জন্য আলাদা একটা গুদাম আর মেলার নামে একটা কাস্টমার তৈরি হবে। পরের বছর একই মেলা \"আবার শুরু\" করলে এগুলোই আবার কাজে লাগবে।"}
        {reopen && "আগের বছরের গুদাম আর কাস্টমারই থাকবে, শুধু এই বছরের হিসাবের পাতা নতুন হবে। গুদাম ও কাস্টমারের নাম হবে উপরের \"প্রতি বছরের একই নাম\"।"}
      </p>
    </form>
  );
}
