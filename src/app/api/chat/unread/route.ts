import { NextResponse, type NextRequest } from "next/server";
import { mayChat, unread } from "@/lib/chat-unread";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** চ্যাট আইকনের লাল সংখ্যা। শুধু সংখ্যা যায়, কোনো লেখা বা নাম নয় */
export async function GET(req: NextRequest) {
  const s = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await mayChat(s.uid))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json(await unread(), { headers: { "Cache-Control": "no-store" } });
}
