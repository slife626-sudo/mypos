import { sql } from "drizzle-orm";
import { db } from "@/db";
import { docNo } from "./docs";
import { bdPhone, statusBn, statusGroup, trackUrl } from "./courier-shared";
import { courierReady } from "./courier";
import { channelOff, channelsReady, pageToken, waReady } from "./channels";
import { profileName } from "./messenger";
import { ATT_BN, type Att, type ChatRow, type Feed, type Filter, type Msg, type Note, type Panel, type Preset, type Stats, URGENT_MS, WINDOW_MS } from "./chat-shared";

let ready = false;
/** sql/messenger.sql চালানো হয়েছে কি না */
export async function chatReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select to_regclass('public.chat_messages') is not null as ok`);
  return (ready = Boolean((r.rows[0] as { ok: boolean }).ok));
}

let plus = false;
/** sql/messenger-5.sql চালানো হয়েছে কি না (মনে করানো, রিপোর্ট) */
export async function plusReady(): Promise<boolean> {
  if (plus) return true;
  const r = await db.execute(sql`select count(*)::int as n from information_schema.columns where table_schema = 'public' and ((table_name = 'chats' and column_name in ('remind_at', 'remind_note')) or (table_name = 'chat_orders' and column_name = 'created_by'))`);
  return (plus = Number((r.rows[0] as { n: number }).n) === 3);
}

let tools = false;
/** sql/messenger-3.sql চালানো হয়েছে কি না (তৈরি উত্তর, লেবেল) */
export async function toolsReady(): Promise<boolean> {
  if (tools) return true;
  const r = await db.execute(sql`select to_regclass('public.chat_presets') is not null and to_regclass('public.chat_orders') is not null
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'chats' and column_name = 'labels') as ok`);
  return (tools = Boolean((r.rows[0] as { ok: boolean }).ok));
}

/* ---------- Meta থেকে আসা ---------- */

type Ev = {
  sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; attachments?: { type?: string; payload?: { url?: string; title?: string; sticker_id?: number } | null; title?: string; url?: string }[] };
  postback?: { mid?: string; title?: string };
};

function attsOf(m: Ev["message"]): Att[] {
  return (m?.attachments ?? []).slice(0, 20).map((a) => {
    const u = a.payload?.url ?? a.url;
    return { t: a.payload?.sticker_id ? "sticker" : String(a.type ?? "file").slice(0, 20), u: typeof u === "string" && /^https:\/\//i.test(u) ? u.slice(0, 3000) : null, n: String(a.payload?.title ?? a.title ?? "").slice(0, 200) || undefined };
  });
}
export const clean = (s: unknown) => String(s ?? "").replace(/\u0000/g, "").slice(0, 8000);

type Need = { id: number; psid: string; page: string };
/** একটা ঘটনা জমা। নাম আনতে হবে এমন নতুন চ্যাট হলে তার তথ্য ফেরত দেয় */
async function ingest(ev: Ev): Promise<Need | null> {
  const m = ev.message;
  const echo = Boolean(m?.is_echo);
  const psid = echo ? ev.recipient?.id : ev.sender?.id;
  const page = echo ? ev.sender?.id : ev.recipient?.id;
  if (!psid || !page || !/^\d{1,40}$/.test(psid) || !/^\d{1,40}$/.test(page)) return null;
  if (!m && !ev.postback) return null; // পড়া হয়েছে / পৌঁছেছে / রিঅ্যাকশন: রাখি না
  if (m?.is_deleted) return null;
  if (await channelOff("messenger", page)) return null; // পেইজটা খুলে দেওয়া হয়েছে
  const mid = m?.mid ?? ev.postback?.mid ?? (ev.postback ? `pb:${psid}:${ev.timestamp ?? 0}` : null);
  if (!mid) return null;
  const body = clean(m ? m.text : ev.postback?.title);
  const atts = attsOf(m);
  if (!body && !atts.length) return null;
  const chat = await store({ channel: "messenger", page, ext: psid, mid, body, atts, t: Number(ev.timestamp), echo, name: null, phone: null });
  return chat.name || echo ? null : { id: chat.id, psid, page };
}

export type Store = { channel: "messenger" | "whatsapp"; page: string; ext: string; mid: string; body: string; atts: Att[]; /** মিলিসেকেন্ড */ t: number; echo: boolean; name: string | null; phone: string | null };
/** একটা মেসেজ জমা: দুই মাধ্যমের জন্য একই নিয়ম */
export async function store({ channel, page, ext, mid, body, atts, t, echo, name, phone }: Store): Promise<{ id: number; name: string | null }> {
  // ভবিষ্যতের বা আজগুবি সময় এলে এখনকার সময় ধরি
  const at = new Date(t > 1.4e12 && t <= Date.now() + 60_000 ? t : Date.now()).toISOString();
  const dir = echo ? "out" : "in";
  const brief = (body || atts.map((a) => `[${ATT_BN[a.t] ?? "লিংক"}]`).join(" ")).replace(/\s+/g, " ").slice(0, 200);
  const c = await db.execute(channel === "whatsapp"
    ? sql`insert into chats (channel, page_id, ext_id, name, phone) values ('whatsapp', ${page}, ${ext}, ${name}, ${phone})
        on conflict (channel, page_id, ext_id) do update set name = coalesce(excluded.name, chats.name), phone = coalesce(excluded.phone, chats.phone) returning id, name`
    : sql`insert into chats (channel, page_id, ext_id) values ('messenger', ${page}, ${ext})
        on conflict (channel, page_id, ext_id) do update set page_id = excluded.page_id returning id, name`);
  const chat = c.rows[0] as { id: number; name: string | null };
  // মেসেজ আর চ্যাটের সারাংশ একসাথেই: Meta একই মেসেজ আবার পাঠালে কিছুই বদলায় না
  await db.execute(sql`
    with n as (insert into chat_messages (chat_id, ext_id, dir, body, atts, at) values (${chat.id}, ${mid.slice(0, 400)}, ${dir}, ${body || null}, ${JSON.stringify(atts)}::jsonb, ${at}::timestamptz)
      on conflict (ext_id) do nothing returning at)
    update chats c set
      last_text = case when c.last_at is null or n.at >= c.last_at then ${brief}::text else c.last_text end,
      last_dir = case when c.last_at is null or n.at >= c.last_at then ${dir}::text else c.last_dir end,
      last_at = greatest(c.last_at, n.at),
      last_in_at = ${echo ? sql`c.last_in_at` : sql`greatest(c.last_in_at, n.at)`},
      unread = ${echo ? sql`case when c.last_at is null or n.at >= c.last_at then 0 else c.unread end` : sql`c.unread + 1`},
      status = ${echo ? sql`c.status` : sql`'open'`}, updated_at = clock_timestamp()
    from n where c.id = ${chat.id}`);
  return { id: Number(chat.id), name: chat.name };
}

export async function ingestAll(body: unknown): Promise<Need[]> {
  const b = body as { object?: string; entry?: { messaging?: Ev[] }[] } | null;
  if (b?.object !== "page" || !Array.isArray(b.entry)) return [];
  const need = new Map<number, Need>();
  for (const e of b.entry) for (const ev of e?.messaging ?? []) {
    const x = await ingest(ev);
    if (x) need.set(x.id, x);
  }
  return [...need.values()];
}

/** আগে নাম পাওয়া যায়নি এমন চ্যাট: ইনবক্স খুললে আবার চেষ্টা, একবারে ১৫টা */
export async function fillMissing() {
  const r = await db.execute(sql`select id, page_id as page, ext_id as psid from chats where name is null and channel = 'messenger' and last_at > now() - interval '30 days' order by last_at desc limit 15`);
  await fillNames((r.rows as Need[]).map((x) => ({ ...x, id: Number(x.id) })));
}
export async function fillNames(xs: Need[]) {
  for (const x of xs) {
    const name = await profileName(await pageToken(x.page), x.page, x.psid);
    if (name) await db.execute(sql`update chats set name = ${name}, updated_at = clock_timestamp() where id = ${x.id} and name is null`);
  }
}

/* ---------- ইনবক্সে দেখানো ---------- */

const COLS = sql`c.id, c.channel, c.name, c.customer_id, k.name as customer, c.assigned_to, coalesce(nullif(u.full_name, ''), u.username) as assignee, c.status, c.unread, c.last_text, c.last_dir, c.last_at, c.last_in_at`;
const JOIN = sql`from chats c left join customers k on k.id = c.customer_id left join users u on u.id = c.assigned_to`;
const WAIT = sql`c.status = 'open' and c.last_dir = 'in'`;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const row = (x: Record<string, unknown>) => ({ ...x, id: Number(x.id), last_at: iso(x.last_at), last_in_at: iso(x.last_in_at), remind_at: iso(x.remind_at) }) as ChatRow;

export async function feed(uid: number, o: { f: Filter; q: string; id: number; v: string; full: boolean; label: number }): Promise<Feed> {
  // আগে শুধু "কিছু বদলেছে কি না": না বদলালে আর কিছু পড়তে হয় না
  const s = (await db.execute(sql`select coalesce(max(updated_at)::text, '') as v, count(*)::int as n from chats`)).rows[0] as { v: string; n: number };
  const v = `${s.v}/${s.n}`;
  if (o.v && o.v === v) return { same: true };
  const like = `%${o.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const digits = o.q.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 2534)).replace(/\D/g, "");
  const [tl, wa, pl] = await Promise.all([toolsReady(), waReady(), plusReady()]);
  // মনে করানোর সময় হলে চ্যাটটা "উত্তর বাকি"-তে উপরে আসে, শেষ করা থাকলেও
  const due = pl ? sql`coalesce(c.remind_at <= now(), false)` : sql`false`;
  const wait = sql`((${WAIT}) or ${due})`;
  const urgent = sql`(${WAIT} and c.last_in_at between now() - make_interval(secs => ${WINDOW_MS / 1000}) and now() - make_interval(secs => ${(WINDOW_MS - URGENT_MS) / 1000}))`;
  const base = o.q
    ? sql`(c.name ilike ${like} or k.name ilike ${like} ${digits.length >= 4 ? sql`or regexp_replace(coalesce(k.phone, ''), '\\D', '', 'g') like ${`%${digits}%`} ${wa ? sql`or c.phone like ${`%${digits}%`}` : sql``}` : sql``}
        or exists (select 1 from chat_messages m where m.chat_id = c.id and m.body ilike ${like}))`
    : o.f === "wait" ? wait : o.f === "remind" ? (pl ? sql`c.remind_at is not null` : sql`false`) : o.f === "mine" ? sql`c.status = 'open' and c.assigned_to = ${uid}` : o.f === "done" ? sql`c.status = 'done'` : sql`true`;
  const where = tl && o.label ? sql`(${base}) and ${o.label}::int = any(c.labels)` : base;
  const extra = (await channelsReady()) ? sql`, (select h.name from chat_channels h where h.channel = c.channel and h.page_id = c.page_id) as page` : sql`, null::text as page`;
  const pageCol = sql`${extra}, ${tl ? sql`c.labels` : sql`'{}'::int[] as labels`}, ${wa ? sql`c.phone` : sql`null::text as phone`}, ${pl ? sql`c.remind_at, c.remind_note` : sql`null::timestamptz as remind_at, null::text as remind_note`}`;
  const order = o.q ? sql`c.last_at desc nulls last` : o.f === "wait" ? sql`(${due} or ${urgent}) desc, case when ${urgent} then c.last_in_at end asc nulls last, c.last_at desc nulls last` : o.f === "remind" && pl ? sql`c.remind_at` : sql`c.last_at desc nulls last`;
  const [list, cnt, chat, msgs, pre, st, nt] = await Promise.all([
    db.execute(sql`select ${COLS}${pageCol} ${JOIN} where ${where} order by ${order} limit 80`),
    db.execute(sql`select count(*) filter (where ${wait})::int as w, count(*) filter (where ${urgent})::int as u, ${pl ? sql`count(c.remind_at)::int` : sql`null::int`} as r, count(*) filter (where c.status = 'open' and c.assigned_to = ${uid})::int as m from chats c`),
    o.id ? db.execute(sql`select ${COLS}${pageCol} ${JOIN} where c.id = ${o.id}`) : null,
    o.id
      ? db.execute(sql`select * from (select m.id, m.dir, m.body, m.atts, m.status, m.error, coalesce(nullif(u.full_name, ''), u.username) as by, m.at from chat_messages m left join users u on u.id = m.sent_by
          where m.chat_id = ${o.id} order by m.at desc, m.id desc limit 150) x order by at, id`)
      : null,
    tl ? db.execute(sql`select id, kind, body from chat_presets order by id`) : null,
    tl
      ? db.execute(sql`with d as (select (date_trunc('day', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka') as t)
          select (select count(*)::int from chats c, d where c.last_in_at >= d.t) as today,
            (select count(*)::int from chat_orders o, d where o.created_at >= d.t) as n, (select coalesce(sum(o.total), 0)::float from chat_orders o, d where o.created_at >= d.t) as total`)
      : null,
    // ড্রাফট তৈরির খবর নিজে থেকে লেখা হয়, সেটা মেসেজের মাঝেই থাকে
    o.id ? db.execute(sql`select m.id, m.body, coalesce(nullif(u.full_name, ''), u.username) as by, m.at from chat_messages m left join users u on u.id = m.sent_by
          where m.chat_id = ${o.id} and m.dir = 'note' and m.body not like 'অর্ডারের ড্রাফট D-%' order by m.at desc, m.id desc limit 30`) : null,
  ]);
  const c = chat?.rows[0] ? row(chat.rows[0] as Record<string, unknown>) : null;
  const ms = ((msgs?.rows ?? []) as Record<string, unknown>[]).map((x) => ({ ...x, id: Number(x.id), at: iso(x.at) })) as Msg[];
  const n = cnt.rows[0] as { w: number; m: number; u: number; r: number | null };
  const x = st?.rows[0] as { today: number; n: number; total: number } | undefined;
  const stats: Stats | null = x ? { today: x.today, orders: o.full ? { n: x.n, total: x.total } : null } : null;
  return { v, list: (list.rows as Record<string, unknown>[]).map(row), waiting: n.w, mine: n.m, urgent: n.u, remind: n.r, chat: c, msgs: ms, notes: ((nt?.rows ?? []) as Record<string, unknown>[]).map((x) => ({ ...x, id: Number(x.id), at: iso(x.at) })) as Note[], panel: c && o.full ? await panelOf(c, ms) : null, tools: stats && pre ? { presets: pre.rows as Preset[], stats } : null };
}

/** "আমার অর্ডার কোথায়?"-এর উত্তর। পাঠানোর আগে কর্মচারী দেখে নেন */
function sayOrder(no: string, x: { date: string; total: number; parcel: string | null; code: string | null }): string {
  const g = x.parcel ? statusGroup(x.parcel) : null;
  const where = !g || g === "booking" || x.parcel === "failed" || x.parcel === "check" ? "কুরিয়ারে দেওয়ার পর আপনাকে জানানো হবে"
    : g === "done" ? "কুরিয়ার পৌঁছে দিয়েছে বলে জানিয়েছে" : g === "moving" ? "কুরিয়ারে আছে, পথে" : g === "back" ? "কুরিয়ার থেকে ফেরত আসছে" : "কুরিয়ারে আটকে আছে, আমরা খোঁজ নিচ্ছি";
  const day = new Date(`${x.date}T12:00:00+06:00`).toLocaleDateString("bn-BD", { timeZone: "Asia/Dhaka", day: "numeric", month: "long" });
  return `আপনার অর্ডার ${no} (${day}, ৳${Number(x.total).toLocaleString("en-IN")}): ${where}।${x.code ? `\nকুরিয়ারের অবস্থা দেখুন: ${trackUrl(x.code)}` : ""}`;
}

async function panelOf(c: ChatRow, msgs: Msg[]): Promise<Panel> {
  // চ্যাটে লেখা শেষ মোবাইল নম্বর
  let phone: string | null = null;
  const own = bdPhone(c.phone);
  for (let i = msgs.length - 1; i >= 0 && !phone; i--) {
    if (msgs[i].dir !== "in") continue;
    const t = (msgs[i].body ?? "").replace(/[০-৯]/g, (x) => String(x.charCodeAt(0) - 2534));
    for (const m of t.matchAll(/(?<!\d)(?:\+?88)?[ -]?0\s?1(?:[ -]?\d){9}(?!\d)/g)) phone = bdPhone(m[0]) ?? phone;
  }
  phone ??= own;
  if (!c.customer_id) {
    const g = phone ? await db.execute(sql`select id, name, phone from customers where right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 11) = ${phone} order by id limit 1`) : null;
    return { customer: null, sales: [], drafts: [], guess: (g?.rows[0] as Panel["guess"]) ?? null, phone };
  }
  const parcels = await courierReady();
  const [k, s, d] = await Promise.all([
    db.execute(sql`select k.id, k.name, k.phone, k.address, k.price_tier as tier,
      (select coalesce(sum(l.debit - l.credit), 0)::float from journal_lines l where l.party_type = 'customer' and l.party_id = k.id) as balance from customers k where k.id = ${c.customer_id}`),
    db.execute(sql`select s.id, s.legacy_no, s.doc_date::text as date, s.total::float as total,
      ${parcels ? sql`(select p.status from courier_parcels p where p.sale_id = s.id order by p.id desc limit 1) as parcel, (select p.tracking_code from courier_parcels p where p.sale_id = s.id order by p.id desc limit 1) as code` : sql`null::text as parcel, null::text as code`}
      from sales s where s.customer_id = ${c.customer_id} and s.status = 'posted' order by s.doc_date desc, s.id desc limit 4`),
    db.execute(sql`select id, total::float as total, item_count as items from sale_drafts where customer_id = ${c.customer_id} order by id desc limit 4`),
  ]);
  return {
    customer: (k.rows[0] as Panel["customer"]) ?? null,
    sales: (s.rows as { id: number; legacy_no: string | null; date: string; total: number; parcel: string | null; code: string | null }[]).map((x) => ({ say: sayOrder(docNo("S", x.id, x.legacy_no), x), id: x.id, no: docNo("S", x.id, x.legacy_no), date: x.date, total: x.total, parcel: x.parcel ? statusBn(x.parcel) : null })),
    drafts: d.rows as Panel["drafts"],
    guess: null,
    phone,
  };
}
