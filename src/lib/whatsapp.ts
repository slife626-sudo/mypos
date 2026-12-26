import { createHmac } from "node:crypto";
import type { OutCard, Out } from "./messenger";

/**
 * WhatsApp Cloud API। টোকেন chat_channels টেবিলে তালা দেওয়া থাকে (lib/channels.ts)।
 * আসা মেসেজ Messenger-এর একই ঠিকানায় আসে (/api/messenger/webhook), সইও একই।
 */
const BASE = () => (process.env.META_BASE_URL || "https://graph.facebook.com/v25.0").replace(/\/+$/, "");
const proof = (token: string) => (process.env.META_APP_SECRET ? `appsecret_proof=${createHmac("sha256", process.env.META_APP_SECRET).update(token).digest("hex")}` : "");

/** to: মোবাইল জানা থাকলে সেটা, নাহলে Meta-র দেওয়া আইডি (যাঁরা নম্বর লুকিয়ে রাখেন) */
export type WaTo = { phone: string | null; id: string };
const dest = (t: WaTo) => (t.phone ? { to: t.phone } : { recipient: t.id });

export const waText = (token: string | null, phoneId: string, to: WaTo, text: string) => send(token, phoneId, { ...dest(to), type: "text", text: { body: text, preview_url: true } });

export const waFile = (token: string | null, phoneId: string, to: WaTo, type: "image" | "file", link: string, name: string) =>
  send(token, phoneId, { ...dest(to), ...(type === "image" ? { type: "image", image: { link } } : { type: "document", document: { link, filename: name } }) });

const BTN = "বইটি দেখুন";
/** একটা বই: ছবি, নাম, দাম ও বোতাম। ওয়েবসাইটে না থাকলে ছবি আর লেখা */
export function waCard(token: string | null, phoneId: string, to: WaTo, c: OutCard) {
  const text = `*${c.title}*\n${c.sub}`;
  if (c.url)
    return send(token, phoneId, { ...dest(to), type: "interactive", interactive: {
      type: "cta_url",
      ...(c.wide ? { header: { type: "image", image: { link: c.wide } } } : {}),
      body: { text },
      action: { name: "cta_url", parameters: { display_text: BTN, url: c.url } },
    } });
  return c.wide ? send(token, phoneId, { ...dest(to), type: "image", image: { link: c.wide, caption: text } }) : send(token, phoneId, { ...dest(to), type: "text", text: { body: text } });
}
/** পাশে সরিয়ে দেখার সারি: ২ থেকে ১০টা, সবগুলোর ছবি ও লিংক থাকতে হয়। একটা মেসেজ হিসেবেই যায় */
export const canCarousel = (cs: OutCard[]) => cs.length >= 2 && cs.length <= 10 && cs.every((c) => c.wide && c.url);
export const waCarousel = (token: string | null, phoneId: string, to: WaTo, cs: OutCard[]) =>
  send(token, phoneId, { ...dest(to), type: "interactive", interactive: {
    type: "carousel",
    body: { text: "এই বইগুলো দেখতে পারেন" },
    action: { cards: cs.map((c, i) => ({
      card_index: i,
      type: "cta_url",
      header: { type: "image", image: { link: c.wide } },
      body: { text: cut(c.title, c.sub) },
      action: { name: "cta_url", parameters: { display_text: BTN, url: c.url } },
    })) },
  } });
/** কার্ডের লেখার সীমা ১৬০ অক্ষর; দাম যেন কাটা না পড়ে, তাই নামটা ছোট হয় */
function cut(title: string, sub: string) {
  const room = 160 - sub.length - 3;
  return `*${title.length > room ? title.slice(0, room - 1) + "…" : title}*\n${sub}`;
}

async function send(token: string | null, phoneId: string, message: object): Promise<Out> {
  if (!token) return { ok: false, unsure: false, error: "এই WhatsApp নম্বর যুক্ত নেই। চ্যানেলের পাতা থেকে যুক্ত করুন।" };
  try {
    const r = await fetch(`${BASE()}/${encodeURIComponent(phoneId)}/messages?${proof(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...message }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as { messages?: { id?: string }[]; error?: WaErr } | null;
    const mid = j?.messages?.[0]?.id;
    if (r.ok && mid) return { ok: true, mid };
    if (r.ok || r.status >= 500) return { ok: false, unsure: true, error: "WhatsApp ঠিকমতো সাড়া দেয়নি" };
    return { ok: false, unsure: false, expired: j?.error?.code === 190, error: waErrBn(j?.error) ?? `WhatsApp সাড়া দিয়েছে ${r.status}` };
  } catch {
    return { ok: false, unsure: true, error: "WhatsApp সময়মতো সাড়া দেয়নি" };
  }
}

export type WaErr = { code?: number; title?: string; message?: string; error_data?: { details?: string } };
export function waErrBn(e?: WaErr): string | undefined {
  if (!e) return undefined;
  switch (e.code) {
    case 190: return "WhatsApp-এর টোকেনের মেয়াদ শেষ বা বাতিল। চ্যানেলের পাতা থেকে নতুন টোকেন দিন।";
    case 131047: return "কাস্টমারের শেষ মেসেজের পর ২৪ ঘণ্টা পার হয়ে গেছে, তাই WhatsApp পাঠাতে দেয়নি।";
    case 131026: return "এই নম্বরে মেসেজ পৌঁছানো যাচ্ছে না।";
    case 131030: return "টেস্ট নম্বর থেকে শুধু Meta-র তালিকায় রাখা নম্বরে পাঠানো যায়। API Setup পাতায় নম্বরটা যোগ করুন।";
    case 131042: return "WhatsApp-এর বিলে সমস্যা। Meta-তে পেমেন্ট পদ্ধতি দেখুন।";
    case 4: case 80007: case 130429: case 131048: case 131056: return "অল্প সময়ে অনেক মেসেজ গেছে। একটু পরে চেষ্টা করুন।";
    case 131053: return "ছবিটা WhatsApp নিতে পারেনি।";
    case 10: case 200: case 3: return "WhatsApp অনুমতি দেয়নি। টোকেনের অনুমতি (whatsapp_business_messaging) দেখুন।";
  }
  return String(e.error_data?.details ?? e.message ?? e.title ?? "").slice(0, 200) || undefined;
}

/** কাস্টমারের পাঠানো ছবি/ভয়েস। ঠিকানা ৫ মিনিট চলে, তাই প্রতিবার নতুন করে নিতে হয় */
export async function waMedia(token: string, mediaId: string, phoneId: string): Promise<Response | null> {
  try {
    const h = { Authorization: `Bearer ${token}` };
    const r = await fetch(`${BASE()}/${encodeURIComponent(mediaId)}?phone_number_id=${encodeURIComponent(phoneId)}&${proof(token)}`, { headers: h, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const u = r.ok ? ((await r.json()) as { url?: string }).url : null;
    // টোকেন শুধু Meta-র নিজের ঠিকানায় যাবে
    if (!u || !(/^https:\/\/([\w-]+\.)*(fbsbx|facebook|fbcdn|whatsapp)\.(com|net)\//i.test(u) || (process.env.META_BASE_URL && u.startsWith(process.env.META_BASE_URL)))) return null;
    const f = await fetch(u, { headers: h, signal: AbortSignal.timeout(30_000), cache: "no-store" });
    return f.ok ? f : null;
  } catch {
    return null;
  }
}
