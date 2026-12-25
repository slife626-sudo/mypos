import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { pageToken } from "@/lib/channels";
import type { Att } from "@/lib/chat-shared";
import { waMedia } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;

/** যা ব্রাউজারে সরাসরি দেখানো নিরাপদ; বাকি সব শুধু ডাউনলোড হয় */
const SAFE = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/(mp4|3gpp)|application\/pdf)$/;

/** WhatsApp-এ আসা ছবি, ভয়েস বা ফাইল। চ্যাটের অনুমতি লাগে */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!user.perms.has("chat.use")) return new Response("Forbidden", { status: 403 });
  const p = await params;
  const id = Number(p.id), n = Number(p.n);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isInteger(n) || n < 0 || n > 20) return new Response("Not found", { status: 404 });
  const x = (await db.execute(sql`select m.atts, c.page_id from chat_messages m join chats c on c.id = m.chat_id where m.id = ${id} and c.channel = 'whatsapp'`)).rows[0] as { atts: Att[]; page_id: string } | undefined;
  const a = x?.atts?.[n];
  const token = a?.m ? await pageToken(x!.page_id, "whatsapp") : null;
  const f = token ? await waMedia(token, a!.m!, x!.page_id) : null;
  if (!f) return new Response("ফাইলটা এখন আর Meta-র কাছে নেই। ফোনের WhatsApp-এ দেখুন।", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const type = (f.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const ok = SAFE.test(type);
  return new Response(f.body, { headers: {
    "Content-Type": ok ? type : "application/octet-stream",
    "Content-Disposition": `${ok ? "inline" : "attachment"}${a!.n ? `; filename*=UTF-8''${encodeURIComponent(a!.n).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}` : ""}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=86400",
  } });
}
