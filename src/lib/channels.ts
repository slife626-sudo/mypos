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

export async function pageToken(pageId: string): Promise<string | null> {
  if (await channelsReady()) {
    const r = await db.execute(sql`select token_enc, status from chat_channels where channel = 'messenger' and page_id = ${pageId}`);
    const x = r.rows[0] as { token_enc: string | null; status: string } | undefined;
    if (x) return x.status === "on" ? unlock(x.token_enc) : null;
  }
  return process.env.META_PAGE_TOKEN || null;
}
/** পেইজটা এখান থেকে খুলে দেওয়া হয়েছে কি না (তাহলে তার মেসেজ জমা হয় না) */
export async function pageOff(pageId: string): Promise<boolean> {
  if (!(await channelsReady())) return false;
  return (await db.execute(sql`select 1 from chat_channels where channel = 'messenger' and page_id = ${pageId} and status = 'off'`)).rows.length > 0;
}
export async function markExpired(pageId: string, error: string) {
  if (await channelsReady()) await db.execute(sql`update chat_channels set error = ${error} where channel = 'messenger' and page_id = ${pageId}`);
}

export type Channel = { id: number; page_id: string; name: string; status: "on" | "off"; error: string | null; by: string | null; connected_at: string | null; last_in: string | null; has: boolean };
export async function listChannels(): Promise<Channel[]> {
  if (!(await channelsReady())) return [];
  const r = await db.execute(sql`select h.id, h.page_id, h.name, h.status, h.error, coalesce(nullif(u.full_name, ''), u.username) as by, h.connected_at::text, h.token_enc is not null as has,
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
