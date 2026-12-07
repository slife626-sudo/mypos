/** বাংলা/ইংরেজি লেবেল — সার্ভার ও ক্লায়েন্ট দুই জায়গাতেই ব্যবহারযোগ্য */
export type Lang = "bn" | "en";
export type L = { en: string; bn: string };

export const tr = (l: L, lang: Lang) => l[lang] || l.en;

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** টাকা দেখানো: ৳ ১২,৩৪৫.০০ (বাংলায়) অথবা ৳ 12,345.00 */
export function money(v: string | number | null | undefined, lang: Lang): string {
  const n = Number(v ?? 0);
  const s = n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return "৳ " + (lang === "bn" ? s.replace(/\d/g, (d) => BN_DIGITS[Number(d)]) : s);
}

export function num(v: string | number | null | undefined, lang: Lang): string {
  const s = Number(v ?? 0).toLocaleString("en-IN");
  return lang === "bn" ? s.replace(/\d/g, (d) => BN_DIGITS[Number(d)]) : s;
}
