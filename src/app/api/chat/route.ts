import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { chatReady, feed } from "@/lib/chat";
import { seesCustomers } from "@/lib/chat-shared";
import type { Filter } from "@/lib/chat-shared";

export const dynamic = "force-dynamic";

/** ইনবক্সের তালিকা ও খোলা চ্যাট (ব্রাউজার কিছুক্ষণ পর পর ডাকে) */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.perms.has("chat.use")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!(await chatReady())) return NextResponse.json({ error: "not ready" }, { status: 503 });
  const p = req.nextUrl.searchParams;
  const f = (["wait", "mine", "all", "done", "remind"] as const).find((x) => x === p.get("f")) ?? ("wait" as Filter);
  const out = await feed(user.id, { f, q: (p.get("q") ?? "").trim().slice(0, 80), id: Number(p.get("id")) || 0, v: p.get("v") ?? "", full: seesCustomers(user), label: Math.min(Number.parseInt(p.get("l") ?? "", 10) || 0, 2147483647) });
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
