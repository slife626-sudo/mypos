"use client";

import { useActionState, useState } from "react";
import { BUILTIN_FIELDS, FIELD_TYPES, type FieldDef, type FieldType } from "@/lib/category-fields-shared";

type State = { error?: string; ok?: string } | null;
type Row = {
  key: string;
  labelBn: string;
  labelEn: string;
  type: FieldType;
  options: string;
  unit: string;
  placeholder: string;
  help: string;
  required: boolean;
  showOnWeb: boolean;
  filterable: boolean;
  active: boolean;
  /** নতুন যোগ করা (key নিজে থেকে বানানো যাবে) */
  fresh?: boolean;
};

const toKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);

/** ক্যাটাগরির ফিল্ড-সেটআপ: কোন বিল্ট-ইন ফিল্ড দেখাবে + নিজস্ব বাড়তি ফিল্ড; উপরের ক্যাটাগরি থেকে পাওয়াগুলোও দেখায় */
export function FieldConfigEditor({
  catName,
  own,
  inherited,
  ownBuiltin,
  parentBuiltin,
  parentBuiltinFrom,
  action,
}: {
  catName: string;
  own: FieldDef[];
  inherited: FieldDef[];
  /** null = উপরের ক্যাটাগরি থেকে */
  ownBuiltin: string[] | null;
  parentBuiltin: string[];
  parentBuiltinFrom: string | null;
  action: (prev: State, fd: FormData) => Promise<State>;
}) {
  const [inherit, setInherit] = useState(ownBuiltin === null);
  const [builtin, setBuiltin] = useState<string[]>(ownBuiltin ?? parentBuiltin);
  const [rows, setRows] = useState<Row[]>(
    own.map((f) => ({
      key: f.key,
      labelBn: f.labelBn,
      labelEn: f.labelEn ?? "",
      type: f.type,
      options: f.options.join("\n"),
      unit: f.unit ?? "",
      placeholder: f.placeholder ?? "",
      help: f.help ?? "",
      required: f.required,
      showOnWeb: f.showOnWeb,
      filterable: f.filterable,
      active: f.active,
    })),
  );
  const [open, setOpen] = useState<number | null>(null);
  const [state, formAction, pending] = useActionState(action, null);
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const n = [...rs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const effBuiltin = inherit ? parentBuiltin : builtin;
  const inheritedKeys = new Set(inherited.map((f) => f.key));
  const payload = JSON.stringify({ builtin: inherit ? null : builtin, fields: rows });

  const PRESETS: [string, string[]][] = [
    ["📚 বই (সব)", BUILTIN_FIELDS.map((b) => b.key)],
    ["📦 সাধারণ পণ্য", ["weightGm", "country"]],
    ["🚫 কোনোটাই না", []],
  ];

  return (
    <form action={formAction} className="card space-y-5">
      <input type="hidden" name="payload" value={payload} />
      <div>
        <h2 className="text-lg font-bold">🧩 আইটেম ফর্মের ফিল্ড — {catName}</h2>
        <p className="text-sm text-gray-500">
          এই ক্যাটাগরির (আর এর সব সাব-ক্যাটাগরির) পণ্য যোগ করার সময় আইটেম ফর্মে কোন কোন ঘর আসবে, তা এখানে ঠিক করুন। সাব-ক্যাটাগরি চাইলে নিজের ফিল্ড আরও যোগ করতে পারে।
        </p>
      </div>
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">✓ {state.ok}</p>}

      {/* বিল্ট-ইন */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">১) তৈরি ফিল্ড (বইয়ের)</h3>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={inherit} onChange={(e) => setInherit(e.target.checked)} className="h-4 w-4" />
            উপরের ক্যাটাগরি থেকে নিন{parentBuiltinFrom ? ` (${parentBuiltinFrom})` : " (সব দেখাবে)"}
          </label>
          {!inherit && (
            <div className="ml-auto flex flex-wrap gap-1">
              {PRESETS.map(([l, v]) => (
                <button key={l} type="button" onClick={() => setBuiltin(v)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-gray-50">
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={`grid grid-cols-2 gap-2 md:grid-cols-4 ${inherit ? "pointer-events-none opacity-60" : ""}`}>
          {BUILTIN_FIELDS.map((b) => {
            const on = effBuiltin.includes(b.key);
            return (
              <label key={b.key} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-blue-300 bg-blue-50" : "border-gray-200"}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => setBuiltin((x) => (e.target.checked ? [...x, b.key] : x.filter((k) => k !== b.key)))}
                  className="h-4 w-4"
                />
                {b.bn}
              </label>
            );
          })}
        </div>
      </section>

      {/* উত্তরাধিকার */}
      {inherited.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">২) উপরের ক্যাটাগরি থেকে পাওয়া ফিল্ড</h3>
          <div className="flex flex-wrap gap-2">
            {inherited.map((f) => (
              <span key={f.key} className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs" title={`${f.fromName} থেকে`}>
                {f.labelBn} <span className="text-gray-400">· {FIELD_TYPES.find((t) => t.v === f.type)?.bn} · {f.fromName}</span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* নিজস্ব */}
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold">{inherited.length ? "৩" : "২"}) এই ক্যাটাগরির নিজস্ব ফিল্ড</h3>
          <span className="text-xs text-gray-500">যেমন কাপড়ে: সাইজ, রং, কাপড়ের ধরন · কাগজে: GSM, সাইজ</span>
        </div>
        {rows.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-gray-400">এখনো কোনো নিজস্ব ফিল্ড নেই</p>}
        <div className="space-y-2">
          {rows.map((r, i) => {
            const clash = inheritedKeys.has(r.key);
            const isOpen = open === i;
            return (
              <div key={i} className={`rounded-lg border ${r.active ? "border-gray-200" : "border-dashed border-gray-300 bg-gray-50"}`}>
                <div className="flex flex-wrap items-center gap-2 p-2">
                  <span className="w-6 text-center text-xs text-gray-400">{i + 1}</span>
                  <input
                    value={r.labelBn}
                    onChange={(e) => set(i, { labelBn: e.target.value })}
                    placeholder="ঘরের নাম (বাংলা) — যেমন: সাইজ"
                    className="input w-52"
                  />
                  <input
                    value={r.labelEn}
                    onChange={(e) => set(i, { labelEn: e.target.value, ...(r.fresh ? { key: toKey(e.target.value) } : {}) })}
                    placeholder="English — e.g. Size"
                    className="input w-40"
                  />
                  <select value={r.type} onChange={(e) => set(i, { type: e.target.value as FieldType })} className="input w-44">
                    {FIELD_TYPES.map((t) => (
                      <option key={t.v} value={t.v}>
                        {t.bn}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} /> আবশ্যক
                  </label>
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={r.filterable} onChange={(e) => set(i, { filterable: e.target.checked })} /> ওয়েবে ফিল্টার
                  </label>
                  <div className="ml-auto flex gap-1">
                    <button type="button" onClick={() => setOpen(isOpen ? null : i)} className="rounded border px-2 py-1 text-xs hover:bg-gray-50">
                      {isOpen ? "▴ কম" : "▾ আরও"}
                    </button>
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="h-7 w-7 rounded border text-xs disabled:opacity-30">
                      ↑
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="h-7 w-7 rounded border text-xs disabled:opacity-30">
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => confirm(`"${r.labelBn || "ফিল্ড"}" মুছবেন? আগের আইটেমে এর মান থাকলে তা আর দেখাবে না।`) && setRows((rs) => rs.filter((_, j) => j !== i))}
                      className="h-7 w-7 rounded border border-red-200 text-xs text-red-600 hover:bg-red-50"
                    >
                      ✕
                    </button>
                  </div>
                </div>
                {(r.type === "select" || r.type === "multiselect") && (
                  <div className="px-10 pb-2">
                    <textarea
                      value={r.options}
                      onChange={(e) => set(i, { options: e.target.value })}
                      rows={3}
                      placeholder={"পছন্দগুলো — প্রতি লাইনে একটা\nS\nM\nL\nXL"}
                      className="input w-full max-w-md font-mono text-sm"
                    />
                  </div>
                )}
                {isOpen && (
                  <div className="grid gap-2 border-t bg-gray-50/60 p-3 pl-10 md:grid-cols-4">
                    <label className="text-xs">
                      key (ওয়েবসাইটে/ডাটায়)
                      <input value={r.key} onChange={(e) => set(i, { key: toKey(e.target.value), fresh: false })} className={`input mt-0.5 w-full font-mono ${clash ? "border-amber-400" : ""}`} />
                      {clash && <span className="text-[11px] text-amber-700">উপরের ক্যাটাগরির একই key-কে বদলে দেবে</span>}
                    </label>
                    <label className="text-xs">
                      একক (যেমন সেমি, GSM)
                      <input value={r.unit} onChange={(e) => set(i, { unit: e.target.value })} className="input mt-0.5 w-full" />
                    </label>
                    <label className="text-xs">
                      ঘরে আবছা লেখা (placeholder)
                      <input value={r.placeholder} onChange={(e) => set(i, { placeholder: e.target.value })} className="input mt-0.5 w-full" />
                    </label>
                    <label className="text-xs">
                      নিচের ছোট নির্দেশনা
                      <input value={r.help} onChange={(e) => set(i, { help: e.target.value })} className="input mt-0.5 w-full" />
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={r.showOnWeb} onChange={(e) => set(i, { showOnWeb: e.target.checked })} /> ওয়েবসাইটের পণ্য-পাতায় দেখাবে
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} /> সক্রিয় (ফর্মে আসবে)
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            setRows((rs) => [...rs, { key: "", labelBn: "", labelEn: "", type: "text", options: "", unit: "", placeholder: "", help: "", required: false, showOnWeb: true, filterable: false, active: true, fresh: true }]);
          }}
          className="rounded-lg border border-dashed border-green-400 px-3 py-2 text-sm text-green-700 hover:bg-green-50"
        >
          ＋ নতুন ফিল্ড
        </button>
      </section>

      {/* প্রিভিউ */}
      <section className="rounded-lg bg-indigo-50/60 p-3">
        <div className="mb-1 text-xs font-semibold text-indigo-800">👁 এই ক্যাটাগরির আইটেম ফর্মে যা আসবে</div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {BUILTIN_FIELDS.filter((b) => effBuiltin.includes(b.key)).map((b) => (
            <span key={b.key} className="rounded bg-white px-2 py-0.5 text-gray-700 shadow-sm">
              {b.bn}
            </span>
          ))}
          {[...inherited.filter((f) => !rows.some((r) => r.key === f.key)), ...rows.filter((r) => r.active && r.labelBn.trim())].map((f) => (
            <span key={`x-${f.key || f.labelBn}`} className="rounded bg-indigo-600 px-2 py-0.5 text-white">
              {f.labelBn}
              {f.required ? " *" : ""}
            </span>
          ))}
          <span className="rounded bg-white px-2 py-0.5 text-gray-400">বিবরণ (সবসময়)</span>
        </div>
      </section>

      <div className="flex justify-end border-t pt-3">
        <button disabled={pending} className="btn-primary px-6 py-2.5 disabled:opacity-50">
          {pending ? "সেভ হচ্ছে…" : "💾 ফিল্ড সেটআপ সেভ"}
        </button>
      </div>
    </form>
  );
}
