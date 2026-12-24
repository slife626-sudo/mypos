import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { channelsReady, SCOPES } from "@/lib/channels";
import { metaKeys } from "@/lib/messenger";
import { originOf } from "@/lib/origin";

export const dynamic = "force-dynamic";

/** "Facebook পেইজ যুক্ত করুন": Facebook-এর নিজের অনুমতির পাতায় পাঠানো */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  const origin = originOf(req.headers);
  const k = metaKeys();
  if (!user?.isSuperadmin || !k.app || !k.secret || !k.verify || !(await channelsReady())) return NextResponse.redirect(`${origin}/chat/channels`);
  const state = randomBytes(24).toString("base64url");
  const q = new URLSearchParams({ client_id: process.env.META_APP_ID!, redirect_uri: `${origin}/api/messenger/callback`, state, response_type: "code" });
  if (process.env.META_LOGIN_CONFIG_ID) q.set("config_id", process.env.META_LOGIN_CONFIG_ID);
  else q.set("scope", SCOPES);
  const res = NextResponse.redirect(`${process.env.META_DIALOG_URL || "https://www.facebook.com/v25.0/dialog/oauth"}?${q}`);
  // ফিরে আসার সময় মিলিয়ে দেখা হয়, যাতে অন্য কেউ নিজের পেইজ ঢুকিয়ে দিতে না পারে
  res.cookies.set("fb_state", state, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", path: "/api/messenger", maxAge: 900 });
  return res;
}
