/**
 * টাকা ও পরিমাণের নির্ভুল হিসাব — float ব্যবহার না করে পূর্ণসংখ্যায় (BigInt):
 *   টাকা → পয়সা (×100), পরিমাণ → মিলি-একক (×1000)
 * DB-তে numeric স্ট্রিং হিসেবে যায়/আসে।
 */

const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;
const QTY_RE = /^-?\d{1,9}(\.\d{1,3})?$/;

function toScaled(s: string, scale: number): bigint {
  const neg = s.startsWith("-");
  const [int, frac = ""] = (neg ? s.slice(1) : s).split(".");
  const v = BigInt(int) * 10n ** BigInt(scale) + BigInt((frac + "0".repeat(scale)).slice(0, scale) || "0");
  return neg ? -v : v;
}

function fromScaled(v: bigint, scale: number): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(scale);
  const int = a / base;
  const frac = (a % base).toString().padStart(scale, "0");
  return (neg ? "-" : "") + int.toString() + "." + frac;
}

/** "1,250.5" → 125050n পয়সা; ভুল হলে null */
export function parseMoney(input: unknown): bigint | null {
  const s = String(input ?? "").trim().replace(/,/g, "") || "0";
  return MONEY_RE.test(s) ? toScaled(s, 2) : null;
}

/** "2.5" → 2500n মিলি-একক; ভুল হলে null */
export function parseQty(input: unknown): bigint | null {
  const s = String(input ?? "").trim().replace(/,/g, "");
  return s && QTY_RE.test(s) ? toScaled(s, 3) : null;
}

export const moneyStr = (paisa: bigint) => fromScaled(paisa, 2);
export const qtyStr = (milli: bigint) => fromScaled(milli, 3);

/** qty(মিলি) × দাম(পয়সা) → পয়সা, অর্ধেক হলে উপরে রাউন্ড */
export function mulQtyPrice(qtyMilli: bigint, pricePaisa: bigint): bigint {
  const p = qtyMilli * pricePaisa;
  const neg = p < 0n;
  const a = neg ? -p : p;
  const r = (a + 500n) / 1000n;
  return neg ? -r : r;
}

/** a × num / den, রাউন্ড করে (আনুপাতিক ভাগের জন্য) */
export function ratio(a: bigint, num: bigint, den: bigint): bigint {
  if (den === 0n) return 0n;
  const p = a * num;
  const neg = (p < 0n) !== (den < 0n);
  const ap = p < 0n ? -p : p;
  const ad = den < 0n ? -den : den;
  const r = (ap * 2n + ad) / (2n * ad);
  return neg ? -r : r;
}

/** দেখানোর জন্য পরিমাণ: "2.000" → "2", "2.500" → "2.5" */
export function prettyQty(v: string | number | null | undefined): string {
  const n = Number(v ?? 0);
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
}
