"use client";

import { bs, Floating, FloatingSelect, floatingInput, floatingSelect } from "@/components/bs";
import type { FieldDef } from "@/lib/category-fields-shared";

/** ক্যাটাগরির নিজস্ব ঘরগুলো (সাইজ, রং, GSM …) — ক্যাটাগরি পেইজের "ফিল্ড সেটআপ" থেকে আসে */
export function CustomFields({ fields, values, onChange }: { fields: FieldDef[]; values: Record<string, unknown>; onChange: (key: string, v: unknown) => void }) {
  if (!fields.length) return null;
  return (
    <>
      <div className="col-span-12 -mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-700">
        <span className="h-px flex-1 bg-indigo-100" />
        এই ক্যাটাগরির বাড়তি তথ্য
        <span className="h-px flex-1 bg-indigo-100" />
      </div>
      {fields.map((f) => {
        const v = values[f.key];
        const label = `${f.labelBn}${f.unit ? ` (${f.unit})` : ""}${f.required ? " *" : ""}`;
        const wide = f.type === "textarea" || f.type === "multiselect";
        return (
          <div key={f.key} className={`col-span-12 ${wide ? "" : "md:col-span-4"}`} title={f.fromName ? `${f.fromName} ক্যাটাগরির ফিল্ড` : undefined}>
            {f.type === "select" ? (
              <FloatingSelect label={label}>
                <select value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)} className={floatingSelect}>
                  <option value="">— বাছুন —</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                  {Boolean(v) && !f.options.includes(String(v)) ? <option>{String(v)}</option> : null}
                </select>
              </FloatingSelect>
            ) : f.type === "multiselect" ? (
              <div className="rounded-[.375rem] border border-[#dee2e6] bg-white px-3 py-2">
                <div className="mb-1 text-[.75rem] text-[#6b7280]">{label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {f.options.map((o) => {
                    const arr = Array.isArray(v) ? (v as string[]) : [];
                    const on = arr.includes(o);
                    return (
                      <button
                        key={o}
                        type="button"
                        onClick={() => onChange(f.key, on ? arr.filter((x) => x !== o) : [...arr, o])}
                        className={`rounded-full border px-2.5 py-0.5 text-sm ${on ? "border-[#0d6efd] bg-[#0d6efd] text-white" : "border-[#ced4da] text-[#495057] hover:bg-[#f8f9fa]"}`}
                      >
                        {on ? "✓ " : ""}
                        {o}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : f.type === "boolean" ? (
              <label className="flex h-[calc(3.5rem+2px)] items-center gap-3 rounded-[.375rem] border border-[#dee2e6] bg-white px-3">
                <input type="checkbox" checked={v === true} onChange={(e) => onChange(f.key, e.target.checked)} className="h-5 w-5" />
                <span className="text-[.95rem]">{label}</span>
              </label>
            ) : f.type === "textarea" ? (
              <div>
                <div className="mb-1 text-[.85rem] text-[#6b7280]">{label}</div>
                <textarea value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)} rows={3} placeholder={f.placeholder ?? ""} className={bs.input} />
              </div>
            ) : f.type === "color" ? (
              <div className="flex gap-2">
                <Floating label={label}>
                  <input value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)} placeholder=" " className={floatingInput} />
                </Floating>
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(String(v ?? "")) ? String(v) : "#000000"}
                  onChange={(e) => onChange(f.key, e.target.value)}
                  className="h-[calc(3.5rem+2px)] w-14 flex-none cursor-pointer rounded border border-[#dee2e6]"
                  title="রং বাছুন (অথবা পাশে নাম লিখুন, যেমন: লাল)"
                />
              </div>
            ) : (
              <Floating label={label}>
                <input
                  type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                  value={String(v ?? "")}
                  onChange={(e) => onChange(f.key, e.target.value)}
                  placeholder=" "
                  className={floatingInput}
                />
              </Floating>
            )}
            {f.help && <div className="mt-1 text-[.75rem] text-[#6b7280]">{f.help}</div>}
          </div>
        );
      })}
    </>
  );
}
