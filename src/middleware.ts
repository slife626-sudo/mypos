import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/**
 * ১) দোকানের ডোমেইন (Vercel-এ SHOP_HOSTS, যেমন "wahidiya.com,www.wahidiya.com"):
 *    সব পাতা /shop/... থেকে আসে, লগইন লাগে না, ERP-র কোনো পাতা খোলে না।
 * ২) ERP-র ডোমেইনে /shop/... = দোকানের প্রিভিউ (লগইন ছাড়াই খোলে)।
 * ৩) বাকি সব পাতায় লগইন লাগে (প্রকৃত পারমিশন চেক হয় পেইজ/অ্যাকশনে)।
 */
export async function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().split(":")[0];
  const shopHosts = (process.env.SHOP_HOSTS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const path = req.nextUrl.pathname;

  if (shopHosts.includes(host)) {
    // দোকানের ডোমেইনে শুধু পাবলিক API; ERP-র বাকি API এখানে বন্ধ
    if (path.startsWith("/api/")) return path.startsWith("/api/public/") || path.startsWith("/api/shop/") ? NextResponse.next() : new NextResponse("Not found", { status: 404 });
    // public ফোল্ডারের ফাইল (ছবি, আইকন) যেমন আছে তেমন
    if (/\.[a-z0-9]{2,5}$/i.test(path)) return NextResponse.next();
    const h = new Headers(req.headers);
    h.set("x-shop-base", "");
    // পুরোনো /shop/... লিংক এলে পরিষ্কার ঠিকানায় পাঠাই
    if (path === "/shop" || path.startsWith("/shop/")) {
      const url = req.nextUrl.clone();
      url.pathname = path.slice(5) || "/";
      return NextResponse.redirect(url, 308);
    }
    const url = req.nextUrl.clone();
    url.pathname = `/shop${path === "/" ? "" : path}`;
    return NextResponse.rewrite(url, { request: { headers: h } });
  }

  if (path === "/shop" || path.startsWith("/shop/")) {
    const h = new Headers(req.headers);
    h.set("x-shop-base", "/shop");
    return NextResponse.next({ request: { headers: h } });
  }

  if (path === "/login" || path.startsWith("/login/")) return NextResponse.next();
  // Google Drive-এর স্ক্রিপ্ট লগইন করে না, নিজের চাবি দেখায় (api/backup/drive)
  if (path === "/api/backup/drive") return NextResponse.next();
  // Steadfast নিজের টোকেন নিয়ে আসে (api/steadfast/webhook)
  if (path === "/api/steadfast/webhook") return NextResponse.next();
  // Meta সই করে পাঠায়, সই মিলিয়ে নেওয়া হয় (api/messenger/webhook)
  if (path === "/api/messenger/webhook") return NextResponse.next();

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
  matcher: ["/((?!api/blob|api/public|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
