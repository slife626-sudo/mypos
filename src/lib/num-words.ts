/** টাকার অঙ্ক কথায় — রিসিটের জন্য (বাংলা ও ইংরেজি, কোটি/লক্ষ পদ্ধতি) */

const BN_0_99 = (
  "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ " +
  "বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ " +
  "চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট " +
  "ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি " +
  "আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই"
).split(" ");

const EN_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function bnInt(n: number): string {
  if (n < 100) return BN_0_99[n];
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore) parts.push(`${bnInt(crore)} কোটি`);
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh) parts.push(`${BN_0_99[lakh]} লক্ষ`);
  const th = Math.floor(n / 1000);
  n %= 1000;
  if (th) parts.push(`${BN_0_99[th]} হাজার`);
  const h = Math.floor(n / 100);
  n %= 100;
  if (h) parts.push(`${BN_0_99[h]}শত`);
  if (n) parts.push(BN_0_99[n]);
  return parts.join(" ");
}

function en99(n: number): string {
  if (n < 20) return EN_ONES[n];
  return EN_TENS[Math.floor(n / 10)] + (n % 10 ? "-" + EN_ONES[n % 10] : "");
}
function enInt(n: number): string {
  if (n < 100) return en99(n);
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore) parts.push(`${enInt(crore)} crore`);
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh) parts.push(`${en99(lakh)} lakh`);
  const th = Math.floor(n / 1000);
  n %= 1000;
  if (th) parts.push(`${en99(th)} thousand`);
  const h = Math.floor(n / 100);
  n %= 100;
  if (h) parts.push(`${EN_ONES[h]} hundred`);
  if (n) parts.push(en99(n));
  return parts.join(" ");
}

/** 5550 → "পাঁচ হাজার পাঁচশত পঞ্চাশ টাকা মাত্র" / "Five thousand five hundred fifty taka only" */
export function takaInWords(v: number | string, lang: "bn" | "en"): string {
  const x = Math.abs(Number(v) || 0);
  const taka = Math.floor(x + 1e-9);
  const paisa = Math.round((x - taka) * 100);
  if (lang === "bn") {
    let s = `${bnInt(taka)} টাকা`;
    if (paisa) s += ` ${BN_0_99[paisa]} পয়সা`;
    return s + " মাত্র";
  }
  let s = `${enInt(taka)} taka`;
  if (paisa) s += ` and ${en99(paisa)} paisa`;
  s += " only";
  return s.charAt(0).toUpperCase() + s.slice(1);
}
