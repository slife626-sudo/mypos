"use client";

import { useActionState, useState } from "react";
import { closeFair } from "../../actions";

const tk = (x: number) => `৳ ${Math.round(x).toLocaleString("bn-BD")}`;
const pc = (x: number) => `${(Math.round(x * 10) / 10).toLocaleString("bn-BD")}%`;
type Exp = { id: number; amount: number; label: string; from: string; date: string };

export function CloseForm({ fairId, today, start, expected, gross, expenses, deposited = 0, methods, blocked }: { fairId: number; today: string; start: string; expected: number; gross: number; expenses: Exp[]; deposited?: number; methods: { v: string; label: string }[]; blocked: string }) {
  const [st, act, busy] = useActionState(closeFair, undefined);
  const [pays, setPays] = useState<{ m: string; a: string }[]>([{ m: methods[0]?.v ?? "cash", a: "" }]);
  // মেলা শুরুর আগের খরচ (অগ্রিম, স্টল ভাড়া) সাধারণত দোকানের টাকা থেকে যায়, তাই সেগুলোতে আগে থেকে টিক থাকে না
  const [picked, setPicked] = useState<Set<number>>(new Set(expenses.filter((e) => e.date >= start).map((e) => e.id)));
  const fromFair = true;
  const brought = pays.reduce((s, p) => s + (Math.round(Number(p.a)) || 0), 0);
  const addBack = fromFair ? expenses.filter((e) => picked.has(e.id)).reduce((s, e) => s + e.amount, 0) : 0;
  const sale = brought + addBack + deposited;
  const diff = sale - expected;
  const used = new Set(pays.map((p) => p.m));
  const avg = (v: number) => (gross ? (100 * (gross - Math.min(v, gross))) / gross : 0);
  return (
    <form action={act} className="card space-y-4" onSubmit={(e) => !confirm(`মেলা বন্ধ করবেন? বিক্রি ধরা হবে ${tk(sale)}। বাকি বই প্রধান গুদামে ফেরত যাবে। এটা আর ফেরানো যাবে না।`) && e.preventDefault()}>
      <input type="hidden" name="fairId" value={fairId} />
      <input type="hidden" name="pays" value={JSON.stringify(pays.map((p) => ({ m: p.m, a: Math.round(Number(p.a)) || 0 })))} />
      <input type="hidden" name="addBack" value={JSON.stringify(fromFair ? [...picked] : [])} />
      <h2 className="font-semibold">💰 মেলা থেকে হাতে কত টাকা আনলেন{deposited > 0 && " (আগে জমা দেওয়া টাকা বাদে)"}</h2>
      {deposited > 0 && <p className="text-sm text-gray-600">মেলা চলার সময় প্রতিদিন জমা দেওয়া {tk(deposited)} নিজে থেকেই বিক্রিতে যোগ হবে। এখানে শুধু তার পরে যা হাতে আছে সেটা লিখুন (না থাকলে ফাঁকা রাখুন)।</p>}
      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <label className="label">বন্ধের তারিখ</label>
          <input type="date" name="date" defaultValue={today} min={start} max={today} className="input" />
        </div>
      </div>
      <div className="space-y-2">
        {pays.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select value={p.m} onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)))} className="input w-56" aria-label="কোথায় এসেছে">
              {methods.map((m) => (
                <option key={m.v} value={m.v} disabled={m.v !== p.m && used.has(m.v)}>
                  {m.label}
                </option>
              ))}
            </select>
            <input value={p.a} onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, a: e.target.value.replace(/[^\d]/g, "") } : x)))} inputMode="numeric" placeholder="টাকা" className="input w-40 text-right tabular-nums" aria-label="টাকার অংক" />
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

      {expenses.length > 0 && (
        <div className="rounded-lg border border-gray-200 p-3">
          <p className="text-sm">
            <b>মেলার বিক্রির টাকা থেকে যে খরচগুলো দেওয়া হয়েছে, সেগুলোতে টিক দিন</b>
            <span className="block text-gray-600">টিক দেওয়া খরচ হাতে আনা টাকার সাথে যোগ করে আসল বিক্রি ধরা হবে। খরচ খরচের খাতেই থাকবে, দুবার কাটবে না। মেলা শুরুর আগের খরচ (অগ্রিম, স্টল ভাড়া) সাধারণত দোকানের টাকা থেকে যায়, তাই সেগুলোতে টিক দেওয়া থাকে না।</span>
          </p>
          {fromFair && (
            <ul className="mt-2 divide-y divide-gray-100 text-sm">
              {expenses.map((e) => (
                <li key={e.id}>
                  <label className="flex cursor-pointer items-center gap-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={picked.has(e.id)}
                      onChange={(x) => {
                        const n = new Set(picked);
                        if (x.target.checked) n.add(e.id);
                        else n.delete(e.id);
                        setPicked(n);
                      }}
                      className="h-4 w-4"
                    />
                    <span className="w-20 shrink-0 text-gray-500 tabular-nums">{new Date(e.date + "T00:00:00").toLocaleDateString("bn-BD", { day: "numeric", month: "short" })}</span>
                    <span className="mr-auto">
                      {e.label}
                      {e.date < start && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-900">মেলা শুরুর আগে</span>}
                      {e.from && <span className="text-gray-500"> · {e.from} থেকে</span>}
                    </span>
                    <span className="tabular-nums">{tk(e.amount)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className={`grid gap-2 rounded-lg bg-gray-50 p-3 text-sm ${deposited > 0 ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
        {deposited > 0 && (
          <div>
            আগে জমা দেওয়া <b className="block text-lg tabular-nums">{tk(deposited)}</b>
          </div>
        )}
        <div>
          {deposited > 0 && "+ "}হাতে আনা <b className="block text-lg tabular-nums">{tk(brought)}</b>
        </div>
        <div>
          + মেলার টাকা থেকে খরচ <b className="block text-lg tabular-nums">{tk(addBack)}</b>
        </div>
        <div>
          = আসল বিক্রি <b className="block text-lg text-green-800 tabular-nums">{tk(sale)}</b>
        </div>
        <div>
          প্রাইস লিস্টে আসার কথা <b className="block text-lg tabular-nums">{tk(expected)}</b>
          <span className={diff < 0 ? "text-red-700" : diff > 0 ? "text-green-700" : "text-gray-600"}>{Math.abs(diff) < 1 ? "মিলেছে ✓" : `${diff < 0 ? "কম" : "বেশি"} ${tk(Math.abs(diff))}`}</span>
        </div>
      </div>
      {Math.abs(diff) >= 1 && (
        <p className="text-sm text-gray-700">
          পার্থক্যটা সব বইয়ের ছাড়ে দাম অনুপাতে ভাগ হবে। প্রাইস লিস্টে গড় ছাড় ছিল {pc(avg(expected))}, আসলে হবে {pc(avg(sale))}।{sale > gross && ` মুদ্রিত দামের চেয়েও বেশি ${tk(sale - gross)} আলাদা আয়ে যাবে।`}
        </p>
      )}
      <div>
        <label className="label">নোট (ঐচ্ছিক, বিক্রির বিলে যাবে)</label>
        <input name="note" maxLength={300} className="input" placeholder="যেমন: অনেক বই পাইকারি দামে গেছে" />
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
