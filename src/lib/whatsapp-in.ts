import { sql } from "drizzle-orm";
import { db } from "@/db";
import { channelOff, waReady } from "./channels";
import { type Store, clean, store } from "./chat";
import type { Att } from "./chat-shared";
import { type WaErr, waErrBn } from "./whatsapp";

/* WhatsApp থেকে আসা ঘটনা (object = whatsapp_business_account) */
type Media = { id?: string; caption?: string; filename?: string };
type M = {
  from?: string; from_user_id?: string; to?: string; to_user_id?: string; id?: string; timestamp?: string; type?: string;
  text?: { body?: string }; image?: Media; video?: Media; audio?: Media; document?: Media; sticker?: Media;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
  button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  order?: { product_items?: unknown[] };
};
type V = {
  metadata?: { phone_number_id?: string };
  contacts?: { profile?: { name?: string; username?: string }; wa_id?: string; user_id?: string }[];
  messages?: M[]; message_echoes?: M[];
  statuses?: { id?: string; status?: string; errors?: WaErr[] }[];
};

const MEDIA = { image: "image", video: "video", audio: "audio", document: "file", sticker: "sticker" } as const;
function content(m: M): { body: string; atts: Att[] } | null {
  const t = m.type ?? "";
  if (t in MEDIA) {
    const x = m[t as keyof typeof MEDIA];
    const id = x?.id && /^[\w-]{1,120}$/.test(x.id) ? x.id : undefined;
    return { body: clean(x?.caption), atts: [{ t: MEDIA[t as keyof typeof MEDIA], u: null, n: x?.filename ? clean(x.filename).slice(0, 200) : undefined, m: id }] };
  }
  const only = (body: string) => (body ? { body: clean(body), atts: [] } : null);
  switch (t) {
    case "text": return only(m.text?.body ?? "");
    case "button": return only(m.button?.text ?? "");
    case "interactive": return only(m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "");
    case "location": return only(`📍 ${[m.location?.name, m.location?.address].filter(Boolean).join(", ")} https://maps.google.com/?q=${Number(m.location?.latitude)},${Number(m.location?.longitude)}`);
    case "contacts": return only((m.contacts ?? []).map((c) => `👤 ${c.name?.formatted_name ?? ""} ${(c.phones ?? []).map((p) => p.phone).join(", ")}`).join("\n"));
    case "order": return only(`🛒 WhatsApp ক্যাটালগ থেকে ${m.order?.product_items?.length ?? 0}টা জিনিস বেছেছেন`);
    case "unsupported": return only("[এই ধরনের মেসেজ এখানে দেখা যায় না, ফোনের WhatsApp-এ দেখুন]");
  }
  return null; // রিঅ্যাকশন, নম্বর বদলানো ইত্যাদি
}

const num = (s: unknown) => (/^\d{6,20}$/.test(String(s ?? "").replace(/^\+/, "")) ? String(s).replace(/^\+/, "") : null);
const uid = (s: unknown) => (/^[\w.:-]{3,200}$/.test(String(s ?? "")) ? String(s) : null);

export async function ingestWhatsApp(body: unknown): Promise<void> {
  const b = body as { entry?: { changes?: { field?: string; value?: V }[] }[] } | null;
  if (!Array.isArray(b?.entry) || !(await waReady())) return;
  for (const e of b.entry) for (const ch of e?.changes ?? []) {
    const v = ch?.value;
    const page = num(v?.metadata?.phone_number_id);
    if (!v || !page || (await channelOff("whatsapp", page))) continue;
    if (ch.field === "messages") {
      for (const m of v.messages ?? []) await one(v, m, page, false);
      for (const s of v.statuses ?? []) if (s.status === "failed" && s.id) await failed(s.id, s.errors?.[0]);
    } else if (ch.field === "smb_message_echoes") for (const m of v.message_echoes ?? []) await one(v, m, page, true); // ফোনের অ্যাপ থেকে দেওয়া উত্তর
  }
}

async function one(v: V, m: M, page: string, echo: boolean) {
  const x = content(m);
  if (!x || !m.id) return;
  const who = (v.contacts ?? []).find((c) => (m.from_user_id && c.user_id === m.from_user_id) || (m.from && c.wa_id === m.from)) ?? (echo ? undefined : v.contacts?.[0]);
  const phone = num(echo ? m.to : (m.from ?? who?.wa_id));
  const id = uid(echo ? m.to_user_id : (m.from_user_id ?? who?.user_id));
  const ext = id ?? phone;
  if (!ext) return;
  // একই মানুষ: আগে শুধু নম্বরে চেনা থাকলে, বা নম্বর বদলে আইডি বদলালে, পুরোনো চ্যাটটাই চলবে
  if (id && phone)
    await db.execute(sql`update chats c set ext_id = ${id} where c.id = (select id from chats where channel = 'whatsapp' and page_id = ${page} and phone = ${phone} order by last_at desc nulls last limit 1)
      and c.ext_id <> ${id} and not exists (select 1 from chats o where o.channel = 'whatsapp' and o.page_id = ${page} and o.ext_id = ${id})`);
  let key = ext;
  if (!id && phone) key = ((await db.execute(sql`select ext_id from chats where channel = 'whatsapp' and page_id = ${page} and phone = ${phone} order by last_at desc nulls last limit 1`)).rows[0] as { ext_id: string } | undefined)?.ext_id ?? ext;
  const t = Number(m.timestamp) * 1000;
  const name = echo ? null : clean(who?.profile?.name ?? who?.profile?.username).trim().slice(0, 150) || null;
  const s: Store = { channel: "whatsapp", page, ext: key, mid: m.id, body: x.body, atts: x.atts, t, echo, name, phone };
  await store(s);
}

/** Meta নিয়েছিল কিন্তু পৌঁছাতে পারেনি: লাল করে দেখাই, চ্যাটটা আবার "উত্তর বাকি"-তে যায় */
async function failed(mid: string, e?: WaErr) {
  const error = waErrBn(e) ?? "WhatsApp পৌঁছাতে পারেনি";
  await db.execute(sql`with f as (update chat_messages set status = 'failed', error = ${error}::text where ext_id = ${mid} and dir = 'out' and status <> 'failed' returning chat_id)
    update chats c set last_dir = case when c.last_dir = 'out' then 'in' else c.last_dir end, updated_at = clock_timestamp() from f where c.id = f.chat_id`);
}
