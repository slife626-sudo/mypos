"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { connectWhatsApp, turnOff, turnOn, waOff, waOn } from "@/lib/channels";
import { originOf } from "@/lib/origin";

export async function setChannel(fd: FormData) {
  const user = await requireUser();
  const page = String(fd.get("page") ?? "");
  if (!user.isSuperadmin || !/^\d+$/.test(page)) redirect("/chat/channels");
  const wa = fd.get("channel") === "whatsapp";
  if (fd.get("on") === "1") {
    const r = await (wa ? waOn : turnOn)(page, originOf(await headers()), user.id);
    redirect(`/chat/channels?${new URLSearchParams(r.ok ? { ok: "on", n: String(fd.get("name") ?? "") } : { err: r.error.slice(0, 300) })}`);
  }
  const r = await (wa ? waOff : turnOff)(page);
  redirect(`/chat/channels?ok=${r.told ? "off" : "off2"}`);
}

/** WhatsApp নম্বর যুক্ত করা। টোকেন তালা দিয়ে রাখা হয়, আর কোথাও দেখানো হয় না */
export async function addWhatsApp(_: { error: string } | null, fd: FormData): Promise<{ error: string } | null> {
  const user = await requireUser();
  if (!user.isSuperadmin) return { error: "শুধু সুপার অ্যাডমিন যুক্ত করতে পারেন" };
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  const phoneId = v("phoneId"), wabaId = v("wabaId"), token = v("token").replace(/\s+/g, "");
  if (!/^\d{6,25}$/.test(phoneId)) return { error: "Phone number ID শুধু সংখ্যা হবে। মোবাইল নম্বর নয়, তার নিচের লম্বা নম্বরটা দিন।" };
  if (!/^\d{6,25}$/.test(wabaId)) return { error: "WhatsApp Business Account ID শুধু সংখ্যা হবে" };
  if (!/^[\w-]{20,1000}$/.test(token)) return { error: "টোকেনটা পুরো কপি হয়নি" };
  const r = await connectWhatsApp({ phoneId, wabaId, token }, originOf(await headers()), user.id);
  if (!r.ok) return { error: r.error };
  redirect(`/chat/channels?${new URLSearchParams({ ok: "on", n: r.name })}`);
}
