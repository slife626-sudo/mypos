import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/** লগইন ছাড়া কোনো পেইজে ঢোকা যাবে না (প্রকৃত পারমিশন চেক হয় পেইজ/অ্যাকশনে) */
export async function middleware(req: NextRequest) {
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/blob|api/public|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
