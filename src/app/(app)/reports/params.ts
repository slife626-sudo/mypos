import { isDate, todayDhaka } from "@/lib/docs";

/** রিপোর্টের তারিখ: না দিলে চলতি মাসের ১ তারিখ থেকে আজ */
export function range(sp: { from?: string; to?: string }) {
  const today = todayDhaka();
  return {
    from: isDate(sp.from) ? sp.from : today.slice(0, 8) + "01",
    to: isDate(sp.to) ? sp.to : today,
    today,
  };
}

export const fmt = (v: number) => (Math.round(v * 100) / 100 || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** ঋণাত্মক হলে বন্ধনীতে */
export const fmtSigned = (v: number) => (Math.round(v * 100) < 0 ? `(${fmt(-v)})` : fmt(v));
