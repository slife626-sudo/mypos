/** ক্যাটাগরি-ফিল্ডের ধরন ও হেল্পার — ক্লায়েন্ট ও সার্ভার দুই জায়গাতেই (ডাটাবেস ছাড়া) */

/** আইটেম ফর্মের বিল্ট-ইন (বইয়ের) ফিল্ড — ক্যাটাগরি অনুযায়ী দেখানো/লুকানো যায় */
export const BUILTIN_FIELDS = [
  { key: "author", bn: "লেখক", en: "Author" },
  { key: "publisher", bn: "প্রকাশনী", en: "Publisher" },
  { key: "translator", bn: "অনুবাদক", en: "Translator" },
  { key: "editor", bn: "সম্পাদক", en: "Editor" },
  { key: "language", bn: "ভাষা", en: "Language" },
  { key: "binding", bn: "বাঁধাই", en: "Binding" },
  { key: "pageCount", bn: "পৃষ্ঠা সংখ্যা", en: "Page count" },
  { key: "country", bn: "দেশ", en: "Country" },
  { key: "pubYear", bn: "প্রকাশের সাল", en: "Year" },
  { key: "weightGm", bn: "ওজন (গ্রাম)", en: "Weight (gm)" },
  { key: "samplePdf", bn: "নমুনা PDF (একটু পড়ে দেখুন)", en: "Sample PDF" },
  { key: "ebook", bn: "ই-বুক", en: "E-book" },
] as const;
export type BuiltinKey = (typeof BUILTIN_FIELDS)[number]["key"];
export const ALL_BUILTIN: BuiltinKey[] = BUILTIN_FIELDS.map((b) => b.key);

export const FIELD_TYPES = [
  { v: "text", bn: "লেখা (এক লাইন)" },
  { v: "textarea", bn: "লেখা (কয়েক লাইন)" },
  { v: "number", bn: "সংখ্যা" },
  { v: "select", bn: "তালিকা থেকে একটা" },
  { v: "multiselect", bn: "তালিকা থেকে একাধিক" },
  { v: "boolean", bn: "হ্যাঁ / না" },
  { v: "date", bn: "তারিখ" },
  { v: "color", bn: "রং" },
] as const;
export type FieldType = (typeof FIELD_TYPES)[number]["v"];

/** একটা বাড়তি ফিল্ডের সংজ্ঞা (ক্লায়েন্টে পাঠানোর মতো) */
export type FieldDef = {
  id: number;
  categoryId: number;
  key: string;
  labelBn: string;
  labelEn: string | null;
  type: FieldType;
  options: string[];
  unit: string | null;
  placeholder: string | null;
  help: string | null;
  required: boolean;
  showOnWeb: boolean;
  filterable: boolean;
  sortOrder: number;
  active: boolean;
  /** কোন ক্যাটাগরি থেকে এসেছে (উত্তরাধিকার দেখাতে) */
  fromName?: string;
};

/** একটা ক্যাটাগরির কার্যকর সেটআপ: নিজের + উপরের সব ধাপের */
export type CatFieldConfig = { builtin: BuiltinKey[]; builtinFrom: string | null; fields: FieldDef[] };

export const fieldKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);

/** আইটেমের মানগুলো যাচাই: শুধু সংজ্ঞায়িত key, টাইপ অনুযায়ী পরিষ্কার */
export function cleanAttributes(raw: unknown, fields: FieldDef[]): { values: Record<string, unknown>; missing: string[] } {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const values: Record<string, unknown> = {};
  const missing: string[] = [];
  for (const f of fields) {
    const v = src[f.key];
    let out: unknown = undefined;
    if (f.type === "boolean") out = v === true || v === "true" || v === "1" ? true : v === false || v === "false" ? false : undefined;
    else if (f.type === "number") {
      const n = Number(String(v ?? "").replace(/,/g, ""));
      out = v === "" || v === null || v === undefined || !Number.isFinite(n) ? undefined : n;
    } else if (f.type === "multiselect") {
      const arr = (Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 100)).filter(Boolean);
      out = arr.length ? [...new Set(arr)].slice(0, 30) : undefined;
    } else {
      const t = String(v ?? "").trim().slice(0, f.type === "textarea" ? 3000 : 300);
      out = t || undefined;
    }
    if (out === undefined) {
      if (f.required) missing.push(f.labelBn);
      continue;
    }
    values[f.key] = out;
  }
  return { values, missing };
}
