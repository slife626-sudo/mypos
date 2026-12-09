import { NextResponse } from "next/server";

/** ওয়েবসাইট (অন্য ডোমেইন) থেকে পড়ার জন্য — শুধু পড়া যায়, লগইন লাগে না; ৫ মিনিট ক্যাশ */
export function publicJson(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
export const publicOptions = () =>
  new NextResponse(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400" } });
