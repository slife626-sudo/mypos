import { timingSafeEqual } from "node:crypto";
import { courierReady, webhookUpdate } from "@/lib/courier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Steadfast পার্সেলের অবস্থা বদলালে এখানে জানায়। টোকেন: Vercel-এ STEADFAST_WEBHOOK_TOKEN */
export async function POST(req: Request) {
  const want = process.env.STEADFAST_WEBHOOK_TOKEN ?? "";
  const got = req.headers.get("authorization") ?? "";
  // টোকেন বসানো না থাকলে কাউকে ঢুকতে দিই না
  if (want.length < 16 || got.length !== want.length + 7 || !timingSafeEqual(Buffer.from(got), Buffer.from(`Bearer ${want}`))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const cid = Number(b?.consignment_id);
  const status = typeof b?.status === "string" ? b.status.trim().toLowerCase().slice(0, 60) : "";
  // ফেরত তালিকা বা টাকা পাঠানোর খবরও আসতে পারে; সেগুলো এখন রাখি না, তবু ঠিক আছে বলি যাতে বারবার না পাঠায়
  if (!cid || !/^[a-z_]+$/.test(status) || !(await courierReady())) return Response.json({ status: "success", ignored: true });
  // সময়ের সাথে অঞ্চল লেখা না থাকলে ঢাকার সময় ধরি
  const raw = String(b?.updated_at ?? "").trim().replace(" ", "T");
  const at = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) || !raw ? raw : `${raw}+06:00`);
  await webhookUpdate(cid, status, isNaN(at.getTime()) ? new Date() : at);
  return Response.json({ status: "success" });
}
