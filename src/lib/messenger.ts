import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta Messenger Platform। চাবি থাকে Vercel-এর Environment Variables-এ:
 *   META_APP_ID      : অ্যাপের নম্বর ("পেইজ যুক্ত করুন" বোতামে লাগে)
 *   META_APP_SECRET  : অ্যাপের গোপন কোড (আসা মেসেজ সত্যিই Meta-র কি না মেলাতে)
 *   META_LOGIN_CONFIG_ID : ঐচ্ছিক, Facebook Login for Business-এর কনফিগারেশন নম্বর
 *   META_PAGE_TOKEN  : ঐচ্ছিক, বোতাম ছাড়া হাতে বসানো টোকেন
 * পেইজের টোকেন সাধারণত chat_channels টেবিলে তালা দেওয়া থাকে (lib/channels.ts)।
 *   META_VERIFY_TOKEN: নিজের বানানো একটা লম্বা কথা (webhook জোড়ার সময় একবার লাগে)
 * মেসেজ নিজে থেকে দ্বিতীয়বার পাঠানো হয় না, যাতে কাস্টমার একই কথা দুবার না পান।
 */
const BASE = () => (process.env.META_BASE_URL || "https://graph.facebook.com/v25.0").replace(/\/+$/, "");
export const metaKeys = () => ({ app: /^\d{5,}$/.test(process.env.META_APP_ID ?? ""), token: Boolean(process.env.META_PAGE_TOKEN), secret: Boolean(process.env.META_APP_SECRET), verify: (process.env.META_VERIFY_TOKEN ?? "").length >= 12 });

/** সার্ভার থেকে আসা কল প্রমাণের জন্য (অ্যাপে "Require App Secret" চালু থাকলে লাগে) */
const proof = (token: string) => createHmac("sha256", process.env.META_APP_SECRET ?? "").update(token).digest("hex");

/** Graph API-তে একটা কল। ভুল হলে বাংলায় কারণ */
export async function graph<T>(method: "GET" | "POST" | "DELETE", path: string, token: string | null, params: Record<string, string> = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const q = new URLSearchParams(params);
  if (token && process.env.META_APP_SECRET && !token.includes("|")) q.set("appsecret_proof", proof(token));
  try {
    const r = await fetch(`${BASE()}/${path}${method === "POST" ? "" : `?${q}`}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: method === "POST" ? q.toString() : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as (T & { error?: { code?: number; error_subcode?: number; message?: string } }) | null;
    if (r.ok && j && !j.error) return { ok: true, data: j };
    return { ok: false, error: errBn(j?.error) ?? `Facebook সাড়া দিয়েছে ${r.status}` };
  } catch {
    return { ok: false, error: "Facebook-এ যোগাযোগ করা যায়নি" };
  }
}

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

export type Out = { ok: true; mid: string } | { ok: false; unsure: boolean; expired?: boolean; error: string };

export type OutCard = { title: string; sub: string; wide: string | null; url: string | null };
/** বইয়ের কার্ড: একটা হলে একটাই, একাধিক হলে পাশে সরিয়ে দেখা যায় (সর্বোচ্চ ১০টা) */
export const sendCards = (token: string | null, pageId: string, psid: string, cards: OutCard[]) =>
  send(token, pageId, psid, {
    attachment: {
      type: "template",
      payload: {
        template_type: "generic",
        elements: cards.slice(0, 10).map((c) => ({
          title: c.title,
          subtitle: c.sub,
          ...(c.wide ? { image_url: c.wide } : {}),
          ...(c.url ? { default_action: { type: "web_url", url: c.url }, buttons: [{ type: "web_url", url: c.url, title: "বইটি দেখুন" }] } : {}),
        })),
      },
    },
  });
/** late: শেষ মেসেজের ২৪ ঘণ্টা পরে, ৭ দিনের মধ্যে, মানুষের হাতে লেখা উত্তর (HUMAN_AGENT) */
export const sendText = (token: string | null, pageId: string, psid: string, text: string, late = false) => send(token, pageId, psid, { text }, late);
export const sendFile = (token: string | null, pageId: string, psid: string, type: "image" | "file", url: string, late = false) => send(token, pageId, psid, { attachment: { type, payload: { url, is_reusable: false } } }, late);

async function send(token: string | null, pageId: string, psid: string, message: object, late = false): Promise<Out> {
  if (!token) return { ok: false, unsure: false, error: "এই পেইজ যুক্ত নেই। চ্যানেলের পাতা থেকে যুক্ত করুন।" };
  try {
    const r = await fetch(`${BASE()}/${encodeURIComponent(pageId)}/messages${process.env.META_APP_SECRET ? `?appsecret_proof=${proof(token)}` : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ recipient: { id: psid }, ...(late ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : { messaging_type: "RESPONSE" }), message }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as { message_id?: string; error?: { code?: number; error_subcode?: number; message?: string } } | null;
    if (r.ok && j?.message_id) return { ok: true, mid: j.message_id };
    if (r.ok || r.status >= 500) return { ok: false, unsure: true, error: "Facebook ঠিকমতো সাড়া দেয়নি" };
    if (late && j?.error?.code !== 190) return { ok: false, unsure: false, error: `২৪ ঘণ্টা পরের উত্তর Facebook নেয়নি। এর জন্য Meta-তে "Human Agent" অনুমোদন লাগতে পারে।${j?.error?.message ? ` (${j.error.message.slice(0, 140)})` : ""}` };
    return { ok: false, unsure: false, expired: j?.error?.code === 190, error: errBn(j?.error) ?? `Facebook সাড়া দিয়েছে ${r.status}` };
  } catch {
    return { ok: false, unsure: true, error: "Facebook সময়মতো সাড়া দেয়নি" };
  }
}

function errBn(e?: { code?: number; error_subcode?: number; message?: string }): string | undefined {
  if (!e) return undefined;
  if (e.code === 190) return "পেইজের অনুমতির মেয়াদ শেষ বা বাতিল। চ্যানেলের পাতা থেকে পেইজটা আবার যুক্ত করুন।";
  if (e.error_subcode === 2018278 || e.error_subcode === 2534022 || e.error_subcode === 2018065) return "কাস্টমারের শেষ মেসেজের পর ২৪ ঘণ্টা পার হয়ে গেছে, তাই Facebook পাঠাতে দেয়নি।";
  if (e.code === 551 || e.error_subcode === 2018108) return "এই মানুষকে এখন মেসেজ পাঠানো যাচ্ছে না (হয়তো ব্লক করেছেন)।";
  if (e.code === 200 || e.code === 10) return "Facebook অনুমতি দেয়নি। অ্যাপের অনুমতি (pages_messaging) দেখুন।";
  if (e.code === 4 || e.code === 613 || e.code === 80006) return "অল্প সময়ে অনেক মেসেজ গেছে। একটু পরে চেষ্টা করুন।";
  return String(e.message ?? "").slice(0, 200) || undefined;
}

/** কাস্টমারের নাম (না পেলে null; মেসেজ আটকায় না) */
export async function profileName(token: string | null, pageId: string, psid: string): Promise<string | null> {
  if (!token) return null;
  const r = await graph<{ first_name?: string; last_name?: string }>("GET", encodeURIComponent(psid), token, { fields: "first_name,last_name" });
  const name = r.ok ? [r.data.first_name, r.data.last_name].filter(Boolean).join(" ").trim() : "";
  if (name) return name.slice(0, 150);
  // অ্যাপে রোল নেই এমন মানুষের প্রোফাইল Meta দেয় না; পেইজের নিজের কথোপকথনের তালিকায় নামটা থাকে
  const c = await graph<{ data?: { participants?: { data?: { id?: string; name?: string }[] } }[] }>("GET", `${encodeURIComponent(pageId)}/conversations`, token, { platform: "messenger", user_id: psid, fields: "participants" });
  if (!c.ok) return null;
  const me = (c.data.data ?? []).flatMap((x) => x.participants?.data ?? []).find((x) => String(x.id) === psid);
  return me?.name?.trim().slice(0, 150) || null;
}
