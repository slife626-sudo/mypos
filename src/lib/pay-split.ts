/**
 * একাধিক মাধ্যমে টাকা (যেমন নগদ ১০ + বিকাশ ৫)।
 * বিক্রয়/ক্রয়ে m = মাধ্যম (cash, bkash, acc:12…); ভাউচারে m = "acc:<খাতের id>"।
 * ডাটাবেসে pay_split jsonb: [{ m, a }], অন্তত দুটো ভাগ; না থাকলে null (আগের নিয়ম)।
 * ভাগের যোগফল = মোট পরিশোধ, মূল মাধ্যম (payment_method / account_id) = সবচেয়ে বড় ভাগ।
 */
export type SplitPart = { m: string; a: string };

export const MAX_PARTS = 6;
const n = (s: string) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};
export const splitSum = (l: SplitPart[]) => Math.round(l.reduce((s, x) => s + n(x.a), 0) * 100) / 100;

/** ডাটাবেস থেকে পড়া মান → ভাগের তালিকা (দুটোর কম হলে null) */
export function readSplit(v: unknown): SplitPart[] | null {
  const l = Array.isArray(v) ? v : typeof v === "string" ? safe(v) : null;
  if (!Array.isArray(l)) return null;
  const out = l.filter((x): x is { m: string; a: unknown } => !!x && typeof x.m === "string").map((x) => ({ m: x.m, a: String(Number(x.a)) }));
  return out.length >= 2 ? out : null;
}
const safe = (s: string) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return null;
  }
};

/** দেখানোর জন্য: "নগদ ক্যাশ ৳10 + বিকাশ ৳5" */
export const splitText = (l: SplitPart[], name: (m: string) => string, money: (a: number) => string) => l.map((x) => `${name(x.m)} ${money(n(x.a))}`).join(" + ");
