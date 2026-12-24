"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { turnOff, turnOn } from "@/lib/channels";
import { originOf } from "@/lib/origin";

export async function setChannel(fd: FormData) {
  const user = await requireUser();
  const page = String(fd.get("page") ?? "");
  if (!user.isSuperadmin || !/^\d+$/.test(page)) redirect("/chat/channels");
  if (fd.get("on") === "1") {
    const r = await turnOn(page, originOf(await headers()), user.id);
    redirect(`/chat/channels?${new URLSearchParams(r.ok ? { ok: "on", n: String(fd.get("name") ?? "") } : { err: r.error.slice(0, 300) })}`);
  }
  const r = await turnOff(page);
  redirect(`/chat/channels?ok=${r.told ? "off" : "off2"}`);
}
