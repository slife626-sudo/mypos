"use client";

import { useActionState, useState } from "react";
import { closeFair } from "../../actions";

const tk = (x: number) => `৳ ${Math.round(x).toLocaleString("bn-BD")}`;

export function CloseForm({ fairId, today, start, expected, methods, blocked }: { fairId: number; today: string; start: string; expected: number; methods: { v: string; label: string }[]; blocked: string }) {
  const [st, act, busy] = useActionState(closeFair, undefined);
  const [pays, setPays] = useState<{ m: string; a: string }[]>([{ m: methods[0]?.v ?? "cash", a: "" }]);
  const got = pays.reduce((s, p) => s + (Math.round(Number(p.a)) || 0), 0);
  const diff = got - Math.round(expected);
  const used = new Set(pays.map((p) => p.m));
  return (
    <form action={act} className="card space-y-4" onSubmit={(e) => !confirm("মেলা বন্ধ করবেন? বাকি বই প্রধান গুদামে ফেরত যাবে, আর বিক্রির বিল তৈরি হবে। এটা আর ফেরানো যাবে না।") && e.preventDefault()}>
      <input type="hidden" name="fairId" value={fairId} />
      <input type="hidden" name="pays" value={JSON.stringify(pays.map((p) => ({ m: p.m, a: Math.round(Number(p.a)) || 0 })))} />
      <h2 className="font-semibold">💰 মেলা থেকে হাতে কত টাকা এসেছে</h2>
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label">বন্ধের তারিখ</label>
          <input type="date" name="date" defaultValue={today} min={start} max={today} className="input" />
        </div>
      </div>
      <div className="space-y-2">
        {pays.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              value={p.m}
              onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)))}
              className="input w-56"
              aria-label="কোথায় এসেছে"
            >
              {methods.map((m) => (
                <option key={m.v} value={m.v} disabled={m.v !== p.m && used.has(m.v)}>
                  {m.label}
                </option>
              ))}
            </select>
            <input
              value={p.a}
              onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, a: e.target.value.replace(/[^\d]/g, "") } : x)))}
              inputMode="numeric"
              placeholder="টাকা"
              className="input w-40 text-right tabular-nums"
              aria-label="টাকার অংক"
            />
            {pays.length > 1 && (
              <button type="button" onClick={() => setPays(pays.filter((_, j) => j !== i))} className="text-sm text-red-700 hover:underline">
                মুছুন
              </button>
            )}
          </div>
        ))}
        {pays.length < methods.length && (
          <button type="button" onClick={() => setPays([...pays, { m: methods.find((m) => !used.has(m.v))?.v ?? "cash", a: "" }])} className="text-sm text-brand hover:underline">
            + আরেক মাধ্যম (যেমন নগদ + বিকাশ)
          </button>
        )}
      </div>
      <div className="grid gap-2 rounded-lg bg-gray-50 p-3 text-sm md:grid-cols-3">
        <div>
          আসার কথা <b className="block text-lg tabular-nums">{tk(expected)}</b>
        </div>
        <div>
          হাতে এসেছে <b className="block text-lg tabular-nums">{tk(got)}</b>
        </div>
        <div className={diff < 0 ? "text-red-700" : diff > 0 ? "text-green-700" : "text-gray-700"}>
          {diff < 0 ? "কম" : diff > 0 ? "বেশি" : "মিলেছে"}
          <b className="block text-lg tabular-nums">{diff ? tk(Math.abs(diff)) : "✓"}</b>
        </div>
      </div>
      {diff < 0 && <p className="text-sm text-gray-700">কম টাকাটা বিলে "বাড়তি ছাড়" হিসেবে লেখা হবে, যাতে বিক্রির হিসাব হাতে আসা টাকার সাথে মেলে। কারণ জানা থাকলে নিচের নোটে লিখে রাখুন।</p>}
      {diff > 0 && <p className="text-sm text-gray-700">বেশি টাকাটা বিলে "সার্ভিস চার্জ" হিসেবে আয়ে যোগ হবে।</p>}
      <div>
        <label className="label">নোট (ঐচ্ছিক, বিক্রির বিলে যাবে)</label>
        <input name="note" maxLength={300} className="input" placeholder="যেমন: ভাংতির জন্য ২৫ টাকা কম" />
      </div>
      {blocked && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">⚠ {blocked}</p>}
      {st?.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {st.error}
        </p>
      )}
      <button disabled={busy || Boolean(blocked)} className="btn-primary px-6">
        {busy ? "বন্ধ হচ্ছে…" : "✅ মেলা বন্ধ করুন"}
      </button>
    </form>
  );
}
