import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { graph } from "./messenger";

/** যুক্ত করা পেইজ ও তার টোকেন (sql/messenger-2.sql) */
let ready = false;
export async function channelsReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select to_regclass('public.chat_channels') is not null as ok`);
  return (ready = Boolean((r.rows[0] as { ok: boolean }).ok));
}

/* টোকেনের তালা: AES-256-GCM, চাবি AUTH_SECRET থেকে। AUTH_SECRET বদলালে পেইজ আবার যুক্ত করতে হয় */
function key() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET নেই");
  return Buffer.from(hkdfSync("sha256", s, "mypos", "chat-channel-token", 32));
}
function lock(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
function unlock(v: string | null): string | null {
  if (!v?.startsWith("v1.")) return null;
  try {
    const b = Buffer.from(v.slice(3), "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

let wa = false;
/** sql/messenger-4.sql চালানো হয়েছে কি না (WhatsApp) */
export async function waReady(): Promise<boolean> {
  if (wa) return true;
  const r = await db.execute(sql`select count(*)::int as n from information_schema.columns where table_schema = 'public' and ((table_name = 'chats' and column_name = 'phone') or (table_name = 'chat_channels' and column_name = 'waba_id'))`);
  return (wa = Number((r.rows[0] as { n: number }).n) === 2);
}

/** Messenger-এ পেইজের নম্বর, WhatsApp-এ Phone number ID */
export async function pageToken(pageId: string, channel: string = "messenger"): Promise<string | null> {
  if (await channelsReady()) {
    const r = await db.execute(sql`select token_enc, status from chat_channels where channel = ${channel} and page_id = ${pageId}`);
    const x = r.rows[0] as { token_enc: string | null; status: string } | undefined;
    if (x) return x.status === "on" ? unlock(x.token_enc) : null;
  }
  return channel === "messenger" ? process.env.META_PAGE_TOKEN || null : null;
}
/** চ্যানেলটা এখান থেকে খুলে দেওয়া কি না (তাহলে তার মেসেজ জমা হয় না)। অচেনা WhatsApp নম্বরও বাদ */
export async function channelOff(channel: "messenger" | "whatsapp", pageId: string): Promise<boolean> {
  if (!(await channelsReady())) return channel === "whatsapp";
  const x = (await db.execute(sql`select status from chat_channels where channel = ${channel} and page_id = ${pageId}`)).rows[0] as { status: string } | undefined;
  return x ? x.status === "off" : channel === "whatsapp";
}
export async function markExpired(pageId: string, error: string, channel: string = "messenger") {
  if (await channelsReady()) await db.execute(sql`update chat_channels set error = ${error} where channel = ${channel} and page_id = ${pageId}`);
}

export type Channel = { id: number; channel: "messenger" | "whatsapp" | "instagram"; page_id: string; name: string; status: "on" | "off"; error: string | null; by: string | null; connected_at: string | null; last_in: string | null; has: boolean };
export async function listChannels(): Promise<Channel[]> {
  if (!(await channelsReady())) return [];
  const r = await db.execute(sql`select h.id, h.channel, h.page_id, h.name, h.status, h.error, coalesce(nullif(u.full_name, ''), u.username) as by, h.connected_at::text, h.token_enc is not null as has,
      (select max(c.last_in_at)::text from chats c where c.channel = h.channel and c.page_id = h.page_id) as last_in
    from chat_channels h left join users u on u.id = h.connected_by order by h.status desc, h.name`);
  return r.rows as Channel[];
}

export const SCOPES = "pages_show_list,pages_messaging,pages_manage_metadata,business_management";
const FIELDS = "messages,message_echoes,messaging_postbacks";

/** Facebook থেকে ফেরার পর: কোড → টোকেন → পেইজের তালিকা জমা। একটাই পেইজ হলে সেটা সাথে সাথে যুক্ত */
export async function savePages(code: string, origin: string, uid: number): Promise<{ ok: true; pages: number; on: string | null } | { ok: false; error: string }> {
  const app = { client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET! };
  type T = { access_token: string };
  const a = await graph<T>("POST", "oauth/access_token", null, { ...app, redirect_uri: `${origin}/api/messenger/callback`, code });
  if (!a.ok) return a;
  // দীর্ঘমেয়াদি টোকেন থেকে নেওয়া পেইজের টোকেনের মেয়াদ সহজে ফুরায় না
  const b = await graph<T>("POST", "oauth/access_token", null, { ...app, grant_type: "fb_exchange_token", fb_exchange_token: a.data.access_token });
  if (!b.ok) return b;
  type P = { id: string; name: string; access_token?: string };
  const pages: P[] = [];
  let next = "";
  for (let i = 0; i < 5; i++) {
    const r = await graph<{ data: P[]; paging?: { cursors?: { after?: string }; next?: string } }>("GET", "me/accounts", b.data.access_token, { fields: "id,name,access_token", limit: "100", ...(next ? { after: next } : {}) });
    if (!r.ok) return r;
    pages.push(...r.data.data.filter((x) => x.access_token && /^\d+$/.test(x.id)));
    next = r.data.paging?.next ? (r.data.paging.cursors?.after ?? "") : "";
    if (!next) break;
  }
  if (!pages.length) return { ok: false, error: "কোনো পেইজ পাওয়া যায়নি। যে আইডি পেইজের অ্যাডমিন সেটা দিয়ে লগইন করুন, আর Facebook-এর পাতায় পেইজটা টিক দিন।" };
  for (const p of pages)
    await db.execute(sql`insert into chat_channels (channel, page_id, name, token_enc) values ('messenger', ${p.id}, ${p.name.slice(0, 200)}, ${lock(p.access_token!)})
      on conflict (channel, page_id) do update set name = excluded.name, token_enc = excluded.token_enc, error = null`);
  // আগে যুক্ত থাকা পেইজ (আবার অনুমতি দেওয়া হলো) আর একমাত্র পেইজ: সাথে সাথে চালু
  const ids = pages.map((p) => p.id);
  const old = (await db.execute(sql`select page_id from chat_channels where channel = 'messenger' and status = 'on' and page_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`)).rows as { page_id: string }[];
  const go = pages.length === 1 ? ids : old.map((x) => x.page_id);
  for (const id of go) {
    const r = await turnOn(id, origin, uid);
    if (!r.ok) return r;
  }
  return { ok: true, pages: pages.length, on: pages.length === 1 ? pages[0].name : null };
}

export async function turnOn(pageId: string, origin: string, uid: number): Promise<{ ok: true } | { ok: false; error: string }> {
  // পরীক্ষার সাইট থেকে করলে আসল সাইটের মেসেজ ভুল জায়গায় চলে যেত
  if (process.env.VERCEL_ENV === "preview") return { ok: false, error: "পরীক্ষার সাইট থেকে পেইজ যুক্ত করা যায় না, আসল সাইট থেকে করুন।" };
  const x = (await db.execute(sql`select token_enc from chat_channels where channel = 'messenger' and page_id = ${pageId}`)).rows[0] as { token_enc: string | null } | undefined;
  const token = unlock(x?.token_enc ?? null);
  if (!token) return { ok: false, error: "এই পেইজের অনুমতি নেই, আবার \"Facebook পেইজ যুক্ত করুন\" চাপুন।" };
  // মেসেজ কোথায় আসবে: Meta এখানে সাথে সাথে আমাদের ঠিকানা একবার যাচাই করে
  const app = await graph<{ success?: boolean }>("POST", `${process.env.META_APP_ID}/subscriptions`, `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`, {
    object: "page", callback_url: `${origin}/api/messenger/webhook`, verify_token: process.env.META_VERIFY_TOKEN ?? "", fields: FIELDS, include_values: "true",
  });
  const r = app.ok ? await graph<{ success?: boolean }>("POST", `${pageId}/subscribed_apps`, token, { subscribed_fields: FIELDS }) : app;
  await db.execute(r.ok
    ? sql`update chat_channels set status = 'on', error = null, connected_by = ${uid}, connected_at = now() where channel = 'messenger' and page_id = ${pageId}`
    : sql`update chat_channels set error = ${r.error} where channel = 'messenger' and page_id = ${pageId}`);
  return r.ok ? { ok: true } : r;
}

/** খুলে দেওয়া: Facebook-কে জানানো, টোকেন মুছে ফেলা। পুরোনো চ্যাট থেকে যায় */
export async function turnOff(pageId: string): Promise<{ told: boolean }> {
  const token = await pageToken(pageId);
  const r = token ? await graph("DELETE", `${pageId}/subscribed_apps`, token) : null;
  await db.execute(sql`update chat_channels set status = 'off', token_enc = null, error = null where channel = 'messenger' and page_id = ${pageId}`);
  return { told: Boolean(r?.ok) };
}

/* ---------- WhatsApp ---------- */

/** নম্বর যুক্ত করা: টোকেন যাচাই, নম্বরটা ওই অ্যাকাউন্টের কি না, তারপর মেসেজ আনা চালু */
export async function connectWhatsApp(o: { phoneId: string; wabaId: string; token: string }, origin: string, uid: number): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  if (process.env.VERCEL_ENV === "preview") return { ok: false, error: "পরীক্ষার সাইট থেকে নম্বর যুক্ত করা যায় না, আসল সাইট থেকে করুন।" };
  if (!(await waReady())) return { ok: false, error: "আগে Neon-এ messenger-4.sql চালাতে হবে" };
  type N = { id: string; display_phone_number?: string; verified_name?: string };
  const l = await graph<{ data?: N[] }>("GET", `${o.wabaId}/phone_numbers`, o.token, { fields: "id,display_phone_number,verified_name", limit: "100" });
  if (!l.ok) return { ok: false, error: `Meta নেয়নি: ${l.error.includes("মেয়াদ শেষ") ? "টোকেন ভুল বা মেয়াদ শেষ। API Setup পাতা থেকে নতুন টোকেন নিন (টেস্ট টোকেন ২৪ ঘণ্টা চলে)।" : l.error}` };
  const n = l.data.data?.find((x) => String(x.id) === o.phoneId);
  if (!n) return { ok: false, error: "এই Phone number ID ওই WhatsApp Business Account-এ নেই। দুটো নম্বর উল্টে গেছে কি না দেখুন।" };
  const name = `WhatsApp ${n.display_phone_number ?? o.phoneId}`.slice(0, 200);
  // আগে সারি, তবে বন্ধ অবস্থায়: Meta রাজি না হলে "যুক্ত" দেখাবে না
  await db.execute(sql`insert into chat_channels (channel, page_id, waba_id, name, token_enc) values ('whatsapp', ${o.phoneId}, ${o.wabaId}, ${name}, ${lock(o.token)})
    on conflict (channel, page_id) do update set name = excluded.name, waba_id = excluded.waba_id, token_enc = excluded.token_enc, error = null`);
  const r = await waOn(o.phoneId, origin, uid);
  return r.ok ? { ok: true, name } : r;
}

export async function waOn(phoneId: string, origin: string, uid: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (process.env.VERCEL_ENV === "preview") return { ok: false, error: "পরীক্ষার সাইট থেকে নম্বর যুক্ত করা যায় না, আসল সাইট থেকে করুন।" };
  const x = (await db.execute(sql`select token_enc, waba_id from chat_channels where channel = 'whatsapp' and page_id = ${phoneId}`)).rows[0] as { token_enc: string | null; waba_id: string | null } | undefined;
  const token = unlock(x?.token_enc ?? null);
  if (!token || !x?.waba_id) return { ok: false, error: "এই নম্বরের টোকেন নেই, আবার যুক্ত করুন।" };
  const app = await graph("POST", `${process.env.META_APP_ID}/subscriptions`, `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`, {
    object: "whatsapp_business_account", callback_url: `${origin}/api/messenger/webhook`, verify_token: process.env.META_VERIFY_TOKEN ?? "", fields: "messages,smb_message_echoes", include_values: "true",
  });
  const r = app.ok ? await graph("POST", `${x.waba_id}/subscribed_apps`, token) : app;
  await db.execute(r.ok
    ? sql`update chat_channels set status = 'on', error = null, connected_by = ${uid}, connected_at = now() where channel = 'whatsapp' and page_id = ${phoneId}`
    : sql`update chat_channels set error = ${r.error} where channel = 'whatsapp' and page_id = ${phoneId}`);
  return r.ok ? { ok: true } : r;
}

export async function waOff(phoneId: string): Promise<{ told: boolean }> {
  const x = (await db.execute(sql`select waba_id from chat_channels where channel = 'whatsapp' and page_id = ${phoneId}`)).rows[0] as { waba_id: string | null } | undefined;
  const token = await pageToken(phoneId, "whatsapp");
  // একই অ্যাকাউন্টে আরেকটা নম্বর চালু থাকলে Meta-র সংযোগ রাখতে হয়
  const more = (await db.execute(sql`select 1 from chat_channels where channel = 'whatsapp' and status = 'on' and waba_id = ${x?.waba_id ?? ""} and page_id <> ${phoneId}`)).rows.length > 0;
  const r = token && x?.waba_id && !more ? await graph("DELETE", `${x.waba_id}/subscribed_apps`, token) : null;
  await db.execute(sql`update chat_channels set status = 'off', token_enc = null, error = null where channel = 'whatsapp' and page_id = ${phoneId}`);
  return { told: more || Boolean(r?.ok) };
}
