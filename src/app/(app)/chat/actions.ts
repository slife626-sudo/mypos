"use server";

import { sql } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { asBatch } from "@/lib/doc-actions";
import { plusReady, toolsReady } from "@/lib/chat";
import { unreadChanged } from "@/lib/chat-unread";
import { bookCards } from "@/lib/chat-cards";
import { type Att, type BookCard, MAX_TEXT, seesCustomers, windowOf } from "@/lib/chat-shared";
import { markExpired, pageToken } from "@/lib/channels";
import { webPrices } from "@/lib/shop";
import { sendCards, sendFile, sendText } from "@/lib/messenger";
import { canCarousel, waCard, waCarousel, waFile, waText } from "@/lib/whatsapp";
import { EMPTY_SHIP } from "@/lib/shipping";
import { TIERS, TIER_KEYS } from "@/lib/tiers";
import { saveSaleDraft } from "../sales/actions";

/** id: chat_messages-এ যে সারিটা হলো (পাঠানোর কাজে) */
type R = { ok: true; id?: number } | { ok: false; error: string };
type Chat = { id: number; channel: string; page_id: string; ext_id: string; name: string | null; customer_id: number | null; last_in_at: string | null; phone?: string | null };

async function load(id: number) {
  const user = await requirePerm("chat.use");
  const c = Number.isInteger(id) && id > 0 ? ((await db.execute(sql`select * from chats where id = ${id}`)).rows[0] as Chat | undefined) : undefined;
  return { user, c };
}
const waTo = (c: Chat) => ({ phone: c.phone ?? null, id: c.ext_id });
const inAt = (c: Chat) => (c.last_in_at ? new Date(c.last_in_at).toISOString() : null);
const late = (c: Chat) => windowOf(c.channel, inAt(c)) === "late";
const none = { ok: false as const, error: "চ্যাটটা পাওয়া যায়নি" };

/** উত্তর পাঠানো। ব্যর্থ হলে নিজে থেকে আবার চেষ্টা হয় না */
export async function sendChat(id: number, raw: string): Promise<R> {
  const { user, c } = await load(id);
  if (!c) return none;
  const text = String(raw ?? "").trim();
  if (!text) return { ok: false, error: "কিছু লিখুন" };
  if (text.length > MAX_TEXT) return { ok: false, error: `একবারে ${MAX_TEXT} অক্ষরের বেশি পাঠানো যায় না` };
  return deliver(user.id, c, { body: text, atts: [], brief: text }, (tk) => (c.channel === "whatsapp" ? waText(tk, c.page_id, waTo(c), text) : sendText(tk, c.page_id, c.ext_id, text, late(c))));
}

/** ছবি বা PDF। ফাইলটা আগে ব্রাউজার থেকে Vercel Blob-এ ওঠে (api/blob/upload, chats/…) */
export async function sendAttach(id: number, o: { url: string; name: string; type: "image" | "file" }): Promise<R> {
  const { user, c } = await load(id);
  if (!c) return none;
  const url = String(o?.url ?? "");
  // শুধু আমাদের নিজের জায়গায় তোলা চ্যাটের ফাইল, বাইরের কোনো ঠিকানা নয়
  if (!/^https:\/\/[\w-]+\.public\.blob\.vercel-storage\.com\/chats\/[\w.\-]+$/.test(url)) return { ok: false, error: "ফাইলটা ঠিকমতো ওঠেনি, আবার চেষ্টা করুন" };
  const type = /\.pdf$/i.test(url) ? "file" : "image";
  const name = String(o.name ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 120) || (type === "file" ? "file.pdf" : "ছবি");
  return deliver(user.id, c, { body: null, atts: [{ t: type, u: url, n: name }], brief: type === "file" ? `[ফাইল] ${name}` : "[ছবি]" },
    (tk) => (c.channel === "whatsapp" ? waFile(tk, c.page_id, waTo(c), type, url, name) : sendFile(tk, c.page_id, c.ext_id, type, url, late(c))));
}

/** পরে মনে করানো: day = ঢাকার তারিখ (YYYY-MM-DD), সকাল ১০টায়। null দিলে মুছে যায় */
export async function remindChat(id: number, o: { day: string; note: string } | null): Promise<R> {
  const { c } = await load(id);
  if (!c) return none;
  if (!(await plusReady())) return { ok: false, error: "আগে Neon-এ messenger-5.sql চালাতে হবে" };
  if (!o) {
    await db.execute(sql`update chats set remind_at = null, remind_note = null, updated_at = clock_timestamp() where id = ${id}`);
    return { ok: true };
  }
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(o.day)) ? new Date(`${o.day}T10:00:00+06:00`) : null;
  if (!t || Number.isNaN(t.getTime())) return { ok: false, error: "তারিখ ঠিক নেই" };
  if (t.getTime() < Date.now()) return { ok: false, error: "আগামীকাল বা তার পরের তারিখ দিন" };
  if (t.getTime() > Date.now() + 366 * 86400_000) return { ok: false, error: "এক বছরের মধ্যের তারিখ দিন" };
  await db.execute(sql`update chats set remind_at = ${t.toISOString()}::timestamptz, remind_note = ${String(o.note ?? "").trim().slice(0, 200) || null}, updated_at = clock_timestamp() where id = ${id}`);
  return { ok: true };
}

/** বাছা বইয়ের কার্ডগুলো পাঠানোর আগে কেমন দেখাবে */
export async function previewCards(id: number, itemIds: number[]): Promise<BookCard[]> {
  await requirePerm("sales.create");
  const { c } = await load(id);
  return c ? bookCards(Array.isArray(itemIds) ? itemIds : [], c.customer_id) : [];
}

/** বইয়ের কার্ড পাঠানো। দাম ও লিংক সার্ভারে নতুন করে বসে */
export async function sendBooks(id: number, itemIds: number[]): Promise<R> {
  await requirePerm("sales.create");
  const { user, c } = await load(id);
  if (!c) return none;
  if (windowOf(c.channel, inAt(c)) !== "open") return { ok: false, error: "২৪ ঘণ্টা পর বইয়ের কার্ড পাঠানো যায় না, শুধু লেখা বা ছবি দিয়ে উত্তর দিন।" };
  const cards = await bookCards(Array.isArray(itemIds) ? itemIds : [], c.customer_id);
  if (!cards.length) return { ok: false, error: "বইটা এখন আর তালিকায় নেই" };
  const pack = (xs: BookCard[]) => ({ body: null, atts: xs.map((x): Att => ({ t: "card", u: x.url, n: x.title, s: x.sub, i: x.image })), brief: `📖 ${xs.map((x) => x.title).join(", ")}` });
  if (c.channel === "whatsapp") {
    if (canCarousel(cards)) return deliver(user.id, c, pack(cards), (tk) => waCarousel(tk, c.page_id, waTo(c), cards));
    // ছবি বা লিংক ছাড়া বই থাকলে একটা একটা করে যায়
    let last: number | undefined;
    for (const [i, x] of cards.entries()) {
      const r = await deliver(user.id, c, pack([x]), (tk) => waCard(tk, c.page_id, waTo(c), x));
      if (!r.ok) return i ? { ok: false, error: `প্রথম ${i}টা বই গেছে, "${x.title}" থেকে যায়নি: ${r.error}` } : r;
      last = r.id;
    }
    return { ok: true, id: last };
  }
  return deliver(user.id, c, pack(cards), (tk) => sendCards(tk, c.page_id, c.ext_id, cards));
}

async function deliver(uid: number, c: Chat, m0: { body: string | null; atts: Att[]; brief: string }, go: (token: string | null) => ReturnType<typeof sendText>): Promise<R> {
  const id = c.id;
  if (c.channel !== "messenger" && c.channel !== "whatsapp") return { ok: false, error: "এই মাধ্যমে পাঠানো এখনো চালু হয়নি" };
  if (windowOf(c.channel, inAt(c)) === "closed") return { ok: false, error: "কাস্টমারের শেষ মেসেজের পর উত্তর দেওয়ার সময় পার হয়েছে। তিনি আবার লিখলে উত্তর দেওয়া যাবে।" };
  const m = (await db.execute(sql`insert into chat_messages (chat_id, dir, body, atts, status, sent_by) values (${id}, 'out', ${m0.body}, ${JSON.stringify(m0.atts)}::jsonb, 'sending', ${uid}) returning id`)).rows[0] as { id: number };
  const r = await go(await pageToken(c.page_id, c.channel));
  if (!r.ok) {
    if (r.expired) await markExpired(c.page_id, r.error, c.channel);
    const error = r.unsure ? `${r.error}। গেছে কি না নিশ্চিত নয়, ${c.channel === "whatsapp" ? "কাস্টমারকে জিজ্ঞেস করে" : "Facebook-এ দেখে"} তারপর আবার পাঠান।` : r.error;
    await db.batch(asBatch([
      db.execute(sql`update chat_messages set status = ${r.unsure ? "check" : "failed"}, error = ${error} where id = ${m.id}`),
      db.execute(sql`update chats set updated_at = clock_timestamp() where id = ${id}`),
    ]));
    return { ok: false, error };
  }
  const brief = m0.brief.replace(/\s+/g, " ").slice(0, 200);
  await db.batch(asBatch([
    // Facebook-এর নিজের কপি (echo) আগে এসে গেলে সেটা সরিয়ে আমাদেরটা রাখি, যাতে কে পাঠিয়েছে থাকে
    db.execute(sql`delete from chat_messages where ext_id = ${r.mid} and id <> ${m.id}`),
    db.execute(sql`update chat_messages set status = 'sent', ext_id = ${r.mid} where id = ${m.id}`),
    db.execute(sql`update chats set last_text = ${brief}, last_dir = 'out', last_at = greatest(last_at, now()), unread = 0, assigned_to = coalesce(assigned_to, ${uid}), updated_at = clock_timestamp() where id = ${id}`),
  ]));
  unreadChanged();
  return { ok: true, id: Number(m.id) };
}

/** চ্যাট খোলা হয়েছে: না-পড়ার সংখ্যা শূন্য */
export async function seenChat(id: number) {
  await requirePerm("chat.use");
  const r = await db.execute(sql`update chats set unread = 0, updated_at = clock_timestamp() where id = ${Number(id) || 0} and unread > 0 returning id`);
  if (r.rows.length) unreadChanged();
}

export async function noteChat(id: number, raw: string): Promise<R> {
  const { user, c } = await load(id);
  const text = String(raw ?? "").trim().slice(0, 2000);
  if (!c) return none;
  if (!text) return { ok: false, error: "কিছু লিখুন" };
  await addNote(id, text, user.id);
  return { ok: true };
}
const addNote = (id: number, text: string, uid: number) =>
  db.batch(asBatch([
    db.execute(sql`insert into chat_messages (chat_id, dir, body, sent_by) values (${id}, 'note', ${text}, ${uid})`),
    db.execute(sql`update chats set updated_at = clock_timestamp() where id = ${id}`),
  ]));

export async function setChat(id: number, o: { mine?: boolean; done?: boolean; customerId?: number | null }): Promise<R> {
  const { user, c } = await load(id);
  if (!c) return none;
  const set = [sql`updated_at = clock_timestamp()`];
  if (typeof o.mine === "boolean") set.push(sql`assigned_to = ${o.mine ? user.id : null}`);
  if (typeof o.done === "boolean") set.push(o.done ? sql`status = 'done', unread = 0` : sql`status = 'open'`);
  if (o.customerId !== undefined && seesCustomers(user)) {
    const k = Number(o.customerId) || null;
    if (k && !(await db.execute(sql`select 1 from customers where id = ${k}`)).rows.length) return { ok: false, error: "কাস্টমার পাওয়া যায়নি" };
    set.push(sql`customer_id = ${k}`);
  }
  await db.execute(sql`update chats set ${sql.join(set, sql`, `)} where id = ${id}`);
  if (o.done) unreadChanged();
  return { ok: true };
}

export async function findCustomers(q: string): Promise<{ id: number; name: string; phone: string | null; address: string | null }[]> {
  if (!seesCustomers(await requirePerm("chat.use"))) return [];
  const t = String(q ?? "").trim().slice(0, 80);
  if (!t) return [];
  const digits = t.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 2534)).replace(/\D/g, "").replace(/^88(?=01)/, "");
  const r = await db.execute(sql`select id, name, phone, left(address, 60) as address from customers
    where name ilike ${`%${likeEscape(t)}%`} ${digits.length >= 4 ? sql`or regexp_replace(coalesce(phone, ''), '\\D', '', 'g') like ${`%${digits}%`}` : sql``}
    order by (lower(name) = lower(${t})) desc, name limit 12`);
  return r.rows as { id: number; name: string; phone: string | null; address: string | null }[];
}

/** চ্যাটের অর্ডারে বইয়ের দাম: পর্দায় দেখানো আর ড্রাফটে বসানো, দুই জায়গাতেই এই একই হিসাব */
async function prices(ls: { itemId: number; barcode: string | null }[], customerId: number | null) {
  const ids = [...new Set(ls.map((l) => l.itemId))];
  const [ir, vr, kr, web] = await Promise.all([
    db.execute(sql`select i.id, i.sku, i.barcode, i.name, coalesce(nullif(i.name_bn, ''), i.name) as bn, i.unit, i.sale_price::float as price, i.price_tiers as tiers from items i where i.active and i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`),
    db.execute(sql`select id, item_id, barcode, price::float as price, tiers from item_variants where status <> 'CLOSED' and item_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`),
    customerId ? db.execute(sql`select price_tier from customers where id = ${customerId}`) : null,
    // সবার জন্য ওয়েবসাইটের দাম, কার্ড ও লিংকে যা দেখেছেন। কাউকে কম দিতে হলে বিক্রির পাতায় হাতে।
    // বইটা ওয়েবসাইটে না থাকলে তবেই কাস্টমারের কমিশন
    webPrices(ids),
  ]);
  type It = { id: number; sku: string; barcode: string | null; name: string; bn: string; unit: string | null; price: number; tiers: Record<string, number> | null };
  const items = new Map((ir.rows as It[]).map((x) => [Number(x.id), x]));
  const vars = vr.rows as { id: number; item_id: number; barcode: string; price: number | null; tiers: Record<string, number> | null }[];
  const tier = String((kr?.rows[0] as { price_tier: string | null } | undefined)?.price_tier ?? "");
  const key = TIER_KEYS.includes(tier) ? tier : "";
  const of = (it: It, l: { itemId: number; barcode: string | null }) => {
    const v = l.barcode ? vars.find((x) => Number(x.item_id) === l.itemId && x.barcode === l.barcode) : undefined;
    const price = Number(v?.price) || Number(it.price) || 0;
    const tiers = v?.tiers && Object.keys(v.tiers).length ? v.tiers : it.tiers;
    const w = web.get(l.itemId);
    const lk = w ? "" : key;
    const pct = lk ? Number(tiers?.[key] ?? TIERS.find((x) => x.key === key)?.def ?? 0) : 0;
    const site = Number((v && w?.variants.get(Number(v.id))) ?? w?.price ?? price);
    const rate = site > 0 && site < price ? site : null;
    return { price, tiers, lk, pct, rate };
  };
  return { items, key, of };
}

/** খোঁজা বইগুলোর দাম: mrp আর যে দামে অর্ডারে বসবে */
export async function chatPrices(id: number, ls: { itemId: number; barcode: string | null }[]): Promise<{ k: string; mrp: number; price: number }[]> {
  await requirePerm("sales.create");
  const { c } = await load(id);
  const list = (Array.isArray(ls) ? ls : []).slice(0, 40).map((l) => ({ itemId: Number(l?.itemId), barcode: l?.barcode ? String(l.barcode).slice(0, 64) : null })).filter((l) => Number.isInteger(l.itemId) && l.itemId > 0 && l.itemId <= 2147483647);
  if (!c || !list.length) return [];
  const { items, of } = await prices(list, c.customer_id);
  return list.flatMap((l) => {
    const it = items.get(l.itemId);
    if (!it) return [];
    const x = of(it, l);
    return [{ k: `${l.itemId}:${l.barcode}`, mrp: x.price, price: x.rate ?? Math.round(x.price * (100 - x.pct)) / 100 }];
  });
}

/** চ্যাট থেকে অর্ডারের ড্রাফট। দাম ও ছাড় সার্ভারে, কাস্টমারের দামের ক্যাটাগরি ধরে */
export async function chatDraft(id: number, o: { lines: { itemId: number; barcode: string | null; qty: number }[]; name: string; phone: string; address: string }): Promise<{ ok: true; draftId: number; reply: string } | { ok: false; error: string }> {
  await requirePerm("sales.create");
  const { user, c } = await load(id);
  if (!c) return none;
  const ls = (Array.isArray(o.lines) ? o.lines : []).slice(0, 200).map((l) => ({ itemId: Number(l.itemId), barcode: l.barcode ? String(l.barcode).slice(0, 64) : null, qty: Math.floor(Number(l.qty)) }));
  if (!ls.length) return { ok: false, error: "অন্তত একটা বই যোগ করুন" };
  if (ls.some((l) => !Number.isInteger(l.itemId) || l.itemId <= 0 || !(l.qty > 0) || l.qty > 100000)) return { ok: false, error: "বইয়ের সংখ্যা ঠিক নেই" };
  const { items, key, of } = await prices(ls, c.customer_id);
  let total = 0;
  const lines = [];
  for (const l of ls) {
    const it = items.get(l.itemId);
    if (!it) return { ok: false, error: "তালিকার একটা বই এখন আর নেই, বাদ দিয়ে আবার চেষ্টা করুন" };
    const { price, tiers, lk, pct, rate } = of(it, l);
    const disc = rate !== null ? l.qty * (price - rate) : Math.round(l.qty * price * pct) / 100;
    total += l.qty * price - disc;
    lines.push({ itemId: l.itemId, sku: it.sku, name: it.name, unit: it.unit || "pcs", qty: String(l.qty), price: String(price), discount: disc.toFixed(2).replace(/\.00$/, ""), stock: null, base: price, tiers: tiers ?? null, tier: lk, discAuto: Boolean(lk), barcode: l.barcode, mrp: price, bn: it.bn, ...(rate !== null ? { rate: rate.toFixed(2), pct: String(Math.round((1 - rate / price) * 1e6) / 1e4) } : {}) });
  }
  // ভাংতি পয়সা কমিয়ে পূর্ণ টাকা (বিক্রির পাতার নিয়মে)
  total = Math.floor(Math.round(total * 100) / 100);
  const name = String(o.name ?? "").trim().slice(0, 100), phone = String(o.phone ?? "").trim().slice(0, 30), address = String(o.address ?? "").trim().slice(0, 400);
  const r = await saveSaleDraft({
    draftId: null,
    data: {
      partyId: c.customer_id, priceTier: lines.some((l) => l.tier) ? key : "", discount: "0", serviceCharge: "0", paid: "0", paymentMethod: "cash", source: "messenger", total,
      note: `💬 ${c.channel === "whatsapp" ? "WhatsApp" : "Messenger"} চ্যাট #${id}${c.name ? ` (${c.name})` : ""}`,
      contact: [name, phone, address].filter(Boolean).join(", ").slice(0, 200),
      // চ্যাটের অর্ডার অনলাইন অর্ডার, তাই ঠিকানা না লেখা থাকলেও কুরিয়ারে যাবে
      ship: { ...EMPTY_SHIP, on: Boolean(address), courier: true, name: address ? name : "", phone: address ? phone : "", address },
      lines: lines.map(({ bn: _bn, ...l }) => l),
    },
  });
  if (!r.ok) return r;
  if (await toolsReady()) await db.execute(sql`insert into chat_orders (draft_id, chat_id, total) values (${r.id}, ${id}, ${total}) on conflict (draft_id) do nothing`);
  if (await plusReady()) await db.execute(sql`update chat_orders set created_by = ${user.id} where draft_id = ${r.id}`);
  await addNote(id, `অর্ডারের ড্রাফট D-${r.id} তৈরি: ${lines.length}টা বই, ৳${total.toLocaleString("en-IN")}`, user.id);
  const reply = ["আপনার অর্ডার:", ...lines.map((l) => `• ${l.bn}: ${l.qty} কপি`), `মোট ৳${total.toLocaleString("en-IN")} (ডেলিভারি খরচ ছাড়া)`, ...(address ? [`ঠিকানা: ${[name, phone, address].filter(Boolean).join(", ")}`] : ["আপনার নাম, মোবাইল নম্বর ও পুরো ঠিকানা দিন।"]), "সব ঠিক আছে কি না জানাবেন।"].join("\n");
  return { ok: true, draftId: r.id, reply: reply.slice(0, MAX_TEXT) };
}

/** চ্যাটে লেবেল দেওয়া বা তোলা */
export async function labelChat(id: number, label: number, on: boolean): Promise<R> {
  const { c } = await load(id);
  if (!c) return none;
  const l = Number(label);
  if (!Number.isInteger(l) || l <= 0 || !(await toolsReady())) return { ok: false, error: "লেবেল পাওয়া যায়নি" };
  await db.execute(on
    ? sql`update chats set labels = array_append(array_remove(labels, ${l}::int), ${l}::int), updated_at = clock_timestamp() where id = ${id} and exists (select 1 from chat_presets where id = ${l} and kind = 'label')`
    : sql`update chats set labels = array_remove(labels, ${l}::int), updated_at = clock_timestamp() where id = ${id}`);
  return { ok: true };
}

/** তৈরি উত্তর ও লেবেলের তালিকা বদলানো: শুধু বিক্রির অনুমতি থাকলে */
export async function savePreset(o: { id?: number; kind: "reply" | "label"; body: string }): Promise<R> {
  if (!seesCustomers(await requirePerm("chat.use"))) return { ok: false, error: "এই তালিকা বদলানোর অনুমতি নেই" };
  if (!(await toolsReady())) return { ok: false, error: "আগে Neon-এ messenger-3.sql চালাতে হবে" };
  const kind = o.kind === "label" ? "label" : "reply";
  const body = String(o.body ?? "").trim();
  const max = kind === "label" ? 40 : 1000;
  if (!body) return { ok: false, error: "কিছু লিখুন" };
  if (body.length > max) return { ok: false, error: `${max} অক্ষরের মধ্যে লিখুন` };
  const id = Number(o.id) || 0;
  const dup = await db.execute(sql`select count(*)::int as n, coalesce(bool_or(body = ${body} and id <> ${id}), false) as dup from chat_presets where kind = ${kind}`);
  const d = dup.rows[0] as { n: number; dup: boolean };
  if (d.dup) return { ok: false, error: "এটা তালিকায় আগেই আছে" };
  if (!id && d.n >= 40) return { ok: false, error: "সর্বোচ্চ ৪০টা রাখা যায়" };
  await db.execute(id ? sql`update chat_presets set body = ${body} where id = ${id} and kind = ${kind}` : sql`insert into chat_presets (kind, body) values (${kind}, ${body}) on conflict (kind, body) do nothing`);
  return { ok: true };
}

export async function deletePreset(id: number): Promise<R> {
  if (!seesCustomers(await requirePerm("chat.use"))) return { ok: false, error: "এই তালিকা বদলানোর অনুমতি নেই" };
  if (!(await toolsReady())) return { ok: false, error: "আগে Neon-এ messenger-3.sql চালাতে হবে" };
  const n = Number(id) || 0;
  await db.batch(asBatch([
    db.execute(sql`update chats set labels = array_remove(labels, ${n}::int), updated_at = clock_timestamp() where ${n}::int = any(labels)`),
    db.execute(sql`delete from chat_presets where id = ${n}`),
  ]));
  return { ok: true };
}

/** কেউ নিজের তথ্য মুছতে বললে: চ্যাট, সব মেসেজ ও নোট স্থায়ীভাবে মুছে যায়। বিক্রির হিসাব থাকে */
export async function deleteChat(id: number): Promise<R> {
  const user = await requirePerm("chat.use");
  if (!user.isSuperadmin) return { ok: false, error: "শুধু সুপার অ্যাডমিন মুছতে পারেন" };
  const n = Number(id) || 0;
  // আমাদের তোলা ছবি ও ফাইলও মুছি
  const fs = await db.execute(sql`select a->>'u' as u from chat_messages m, jsonb_array_elements(m.atts) a where m.chat_id = ${n} and m.dir = 'out' and a->>'t' in ('image', 'file')`);
  const r = await db.execute(sql`delete from chats where id = ${n} returning id`);
  const urls = (fs.rows as { u: string | null }[]).map((x) => x.u ?? "").filter((u) => /\.public\.blob\.vercel-storage\.com\/chats\//.test(u));
  if (r.rows.length && urls.length) await del(urls).catch(() => {});
  unreadChanged();
  return r.rows.length ? { ok: true } : none;
}
