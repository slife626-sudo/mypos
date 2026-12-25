import { after } from "next/server";
import { chatReady, fillNames, ingestAll } from "@/lib/chat";
import { unreadChanged } from "@/lib/chat-unread";
import { ingestWhatsApp } from "@/lib/whatsapp-in";
import { signatureOk, verifyTokenOk } from "@/lib/messenger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Meta-তে webhook জোড়ার সময় একবার যাচাই */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (p.get("hub.mode") !== "subscribe" || !verifyTokenOk(p.get("hub.verify_token"))) return new Response("Forbidden", { status: 403 });
  return new Response(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

/**
 * নতুন মেসেজ। সই না মিললে নেওয়া হয় না।
 * জমা করতে না পারলে 500 দিই, যাতে Meta আবার পাঠায় (একই মেসেজ দুবার জমা হয় না)।
 */
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  if (!signatureOk(raw, req.headers.get("x-hub-signature-256"))) return new Response("Unauthorized", { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!(await chatReady())) return new Response("Not ready", { status: 503 });
  if ((body as { object?: string } | null)?.object === "whatsapp_business_account") {
    await ingestWhatsApp(body);
    unreadChanged();
    return new Response("EVENT_RECEIVED", { status: 200 });
  }
  const need = await ingestAll(body);
  unreadChanged();
  // নাম আনতে দেরি হতে পারে, তাই Meta-কে উত্তর দেওয়ার পরে
  if (need.length) after(() => fillNames(need).catch(() => {}));
  return new Response("EVENT_RECEIVED", { status: 200 });
}
