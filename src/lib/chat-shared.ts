/** চ্যাট ইনবক্স: ব্রাউজার ও সার্ভার দুই জায়গার সাধারণ জিনিস */
export const WINDOW_MS = 24 * 3600 * 1000;
/** Messenger-এ মানুষের হাতে লেখা উত্তর ৭ দিন পর্যন্ত (কার্ড বা প্রচার নয়) */
export const LATE_MS = 7 * 24 * 3600 * 1000;
/** এর চেয়ে কম সময় বাকি থাকলে লাল সতর্কতা */
export const URGENT_MS = 4 * 3600 * 1000;
/** open: স্বাভাবিক, late: শুধু লেখা ও ছবি, closed: আর পাঠানো যায় না */
export function windowOf(channel: string, lastIn: string | null): "open" | "late" | "closed" {
  const age = lastIn ? Date.now() - new Date(lastIn).getTime() : Infinity;
  return age <= WINDOW_MS ? "open" : channel === "messenger" && age <= LATE_MS ? "late" : "closed";
}
export const MAX_TEXT = 2000;
export type Filter = "wait" | "mine" | "all" | "done" | "remind";
/** t = "card" হলে বইয়ের কার্ড: n নাম, s দাম ও লেখক, i প্রচ্ছদ, u ওয়েবসাইটের লিংক */
export type Att = { t: string; u: string | null; n?: string; s?: string; i?: string | null; /** WhatsApp-এর ফাইলের নম্বর */ m?: string };
/** পাঠানোর আগে দেখানো বইয়ের কার্ড। url না থাকলে বইটা ওয়েবসাইটে নেই */
export type BookCard = { id: number; title: string; sub: string; image: string | null; wide: string | null; url: string | null };
export type Note = { id: number; body: string; by: string | null; at: string };
export type ChatRow = { id: number; channel: string; name: string | null; customer_id: number | null; customer: string | null; assigned_to: number | null; assignee: string | null; status: "open" | "done"; unread: number; last_text: string | null; last_dir: string | null; last_at: string | null; last_in_at: string | null; /** কোন পেইজের */ page: string | null; labels: number[]; /** WhatsApp-এর মোবাইল */ phone: string | null; /** পরে মনে করানোর সময় */ remind_at: string | null; remind_note: string | null };
/** তৈরি উত্তর বা লেবেল */
export type Preset = { id: number; kind: "reply" | "label"; body: string };
/** উপরের কার্ড। orders শুধু যাদের বিক্রির অনুমতি আছে */
export type Stats = { today: number; orders: { n: number; total: number } | null };
export type Msg = { id: number; dir: "in" | "out" | "note"; body: string | null; atts: Att[]; status: "sending" | "sent" | "failed" | "check"; error: string | null; by: string | null; at: string };
export type Panel = {
  customer: { id: number; name: string; phone: string | null; address: string | null; tier: string | null; balance: number } | null;
  sales: { id: number; no: string; date: string; total: number; parcel: string | null; /** কাস্টমারকে বলার মতো কথা */ say: string }[];
  drafts: { id: number; total: number; items: number }[];
  /** চ্যাটে লেখা মোবাইল নম্বর দেখে মেলানো কাস্টমার */
  guess: { id: number; name: string; phone: string } | null;
  phone: string | null;
};
export type Feed = { same: true } | { v: string; list: ChatRow[]; waiting: number; mine: number; /** সময় ফুরিয়ে আসছে */ urgent: number; /** null: messenger-5.sql চালানো হয়নি */ remind: number | null; chat: ChatRow | null; msgs: Msg[]; notes: Note[]; panel: Panel | null; /** messenger-3.sql না চালানো হলে null */ tools: { presets: Preset[]; stats: Stats } | null };
export const chatName = (c: Pick<ChatRow, "id" | "name" | "customer">) => c.customer || c.name || `কাস্টমার #${c.id}`;
export const ATT_BN: Record<string, string> = { image: "ছবি", audio: "ভয়েস", video: "ভিডিও", file: "ফাইল", sticker: "স্টিকার", card: "বইয়ের কার্ড" };
/** কাস্টমারের বাকি, ঠিকানা ও কেনাকাটা: শুধু বিক্রির অনুমতি থাকলে। শুধু চ্যাটের লগইনে দেখায় না */
export const seesCustomers = (u: { perms: Set<string> }) => u.perms.has("sales.view") || u.perms.has("sales.create");
