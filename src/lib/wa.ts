/** WhatsApp শেয়ারের ছোট সাহায্যকারী (ক্লায়েন্ট ও সার্ভার দুই জায়গাতেই) */

export type SharePhone = { label: string; phone: string };
/** ছবির উৎস: url = প্রিন্ট পাতা (লুকিয়ে খুলে ছবি তোলা হয়), না থাকলে এই পাতাই */
export type ShareImage = { label: string; url?: string };
export type ShareData = { text: string; phones: SharePhone[]; images?: ShareImage[]; fileName?: string };

/** "01712-345678" → "8801712345678"; বোঝা না গেলে "" */
export function waNumber(raw: string | null | undefined): string {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("01")) return "88" + d;
  if (d.length === 10 && d.startsWith("1")) return "880" + d;
  if (d.length === 13 && d.startsWith("8801")) return d;
  return d.length >= 8 && d.length <= 15 ? d : "";
}

export function waUrl(phone: string, text: string): string {
  const n = waNumber(phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** ফোনের তালিকা — খালি ও একই নম্বর বাদ */
export function phoneList(xs: { label: string; phone: string | null | undefined }[]): SharePhone[] {
  const seen = new Set<string>();
  const out: SharePhone[] = [];
  for (const x of xs) {
    const n = waNumber(x.phone);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push({ label: x.label, phone: String(x.phone).trim() });
  }
  return out;
}

/** টাকা: 1,234.50 (WhatsApp-এ ইংরেজি অঙ্ক সব ফোনে ঠিক দেখায়) */
export const waTk = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const waQty = (v: number) => String(+Number(v).toFixed(3));
