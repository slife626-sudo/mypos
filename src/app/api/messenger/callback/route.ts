import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { savePages } from "@/lib/channels";
import { originOf } from "@/lib/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Facebook-এর অনুমতির পাতা থেকে ফেরা */
export async function GET(req: NextRequest) {
  const origin = originOf(req.headers);
  const p = req.nextUrl.searchParams;
  const back = (o: Record<string, string>) => {
    const res = NextResponse.redirect(`${origin}/chat/channels?${new URLSearchParams(o)}`);
    res.cookies.set("fb_state", "", { path: "/api/messenger", maxAge: 0 });
    return res;
  };
  const user = await getCurrentUser();
  if (!user?.isSuperadmin) return back({ err: "শুধু সুপার অ্যাডমিন পেইজ যুক্ত করতে পারেন" });
  const want = req.cookies.get("fb_state")?.value;
  if (!want || p.get("state") !== want) return back({ err: "সময় পেরিয়ে গেছে বা অনুরোধটা মেলেনি, আবার চেষ্টা করুন" });
  const code = p.get("code");
  if (!code) return back({ err: "Facebook-এ অনুমতি দেওয়া হয়নি" });
  const r = await savePages(code, origin, user.id);
  if (!r.ok) return back({ err: r.error.slice(0, 300) });
  return back(r.on ? { ok: "on", n: r.on } : { ok: "pick", n: String(r.pages) });
}
