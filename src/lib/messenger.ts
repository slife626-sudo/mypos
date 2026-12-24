import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta Messenger Platform। চাবি থাকে Vercel-এর Environment Variables-এ:
 *   META_PAGE_TOKEN  : পেইজের টোকেন (মেসেজ পাঠাতে)
 *   META_APP_SECRET  : অ্যাপের গোপন কোড (আসা মেসেজ সত্যিই Meta-র কি না মেলাতে)
 *   META_VERIFY_TOKEN: নিজের বানানো একটা লম্বা কথা (webhook জোড়ার সময় একবার লাগে)
 * মেসেজ নিজে থেকে দ্বিতীয়বার পাঠানো হয় না, যাতে কাস্টমার একই কথা দুবার না পান।
 */
const BASE = () => (process.env.META_BASE_URL || "https://graph.facebook.com/v25.0").replace(/\/+$/, "");
export const metaKeys = () => ({ token: Boolean(process.env.META_PAGE_TOKEN), secret: Boolean(process.env.META_APP_SECRET), verify: (process.env.META_VERIFY_TOKEN ?? "").length >= 12 });

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function verifyTokenOk(got: string | null): boolean {
  const want = process.env.META_VERIFY_TOKEN ?? "";
  return want.length >= 12 && same(got ?? "", want);
}

/** X-Hub-Signature-256: পুরো বডির HMAC। গোপন কোড বসানো না থাকলে কিছুই নেওয়া হয় না */
export function signatureOk(raw: Buffer, header: string | null): boolean {
  const key = process.env.META_APP_SECRET ?? "";
  if (!key || !header?.startsWith("sha256=")) return false;
  return same(header.slice(7), createHmac("sha256", key).update(raw).digest("hex"));
}

type Out = { ok: true; mid: string } | { ok: false; unsure: boolean; error: string };

export async function sendText(pageId: string, psid: string, text: string): Promise<Out> {
  if (!process.env.META_PAGE_TOKEN) return { ok: false, unsure: false, error: "META_PAGE_TOKEN বসানো হয়নি" };
  try {
    const r = await fetch(`${BASE()}/${encodeURIComponent(pageId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.META_PAGE_TOKEN}` },
      body: JSON.stringify({ recipient: { id: psid }, messaging_type: "RESPONSE", message: { text } }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as { message_id?: string; error?: { code?: number; error_subcode?: number; message?: string } } | null;
    if (r.ok && j?.message_id) return { ok: true, mid: j.message_id };
    if (r.ok || r.status >= 500) return { ok: false, unsure: true, error: "Facebook ঠিকমতো সাড়া দেয়নি" };
    return { ok: false, unsure: false, error: errBn(j?.error) ?? `Facebook সাড়া দিয়েছে ${r.status}` };
  } catch {
    return { ok: false, unsure: true, error: "Facebook সময়মতো সাড়া দেয়নি" };
  }
}

function errBn(e?: { code?: number; error_subcode?: number; message?: string }): string | undefined {
  if (!e) return undefined;
  if (e.code === 190) return "পেইজের টোকেনের মেয়াদ শেষ বা বাতিল। Meta থেকে নতুন টোকেন নিয়ে Vercel-এ বসান।";
  if (e.error_subcode === 2018278 || e.error_subcode === 2534022 || e.error_subcode === 2018065) return "কাস্টমারের শেষ মেসেজের পর ২৪ ঘণ্টা পার হয়ে গেছে, তাই Facebook পাঠাতে দেয়নি।";
  if (e.code === 551 || e.error_subcode === 2018108) return "এই মানুষকে এখন মেসেজ পাঠানো যাচ্ছে না (হয়তো ব্লক করেছেন)।";
  if (e.code === 200 || e.code === 10) return "Facebook অনুমতি দেয়নি। অ্যাপের অনুমতি (pages_messaging) দেখুন।";
  if (e.code === 4 || e.code === 613 || e.code === 80006) return "অল্প সময়ে অনেক মেসেজ গেছে। একটু পরে চেষ্টা করুন।";
  return String(e.message ?? "").slice(0, 200) || undefined;
}

/** কাস্টমারের নাম (না পেলে null; মেসেজ আটকায় না) */
export async function profileName(psid: string): Promise<string | null> {
  if (!process.env.META_PAGE_TOKEN) return null;
  try {
    const r = await fetch(`${BASE()}/${encodeURIComponent(psid)}?fields=first_name,last_name`, { headers: { Authorization: `Bearer ${process.env.META_PAGE_TOKEN}` }, signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { first_name?: string; last_name?: string };
    return [j.first_name, j.last_name].filter(Boolean).join(" ").slice(0, 150) || null;
  } catch {
    return null;
  }
}
