"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { parseQty } from "@/lib/amount";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, nextIds, todayDhaka } from "@/lib/docs";
import { normBarcodes } from "@/lib/doc-input";
import { getFair } from "@/lib/fairs";
import { getList, type ListEntry } from "@/lib/fair-lists";
import { stockShortages } from "@/lib/stock-check";
import type { ActionState } from "@/components/DocEditor";
import { createTransfer } from "../inventory/actions";

/** মেলা চলছে, আর এই লোক প্রধান গুদাম থেকে বই পাঠাতে পারে */
async function guard(fairId: number) {
  const user = await requireUser();
  const f = await getFair(fairId);
  if (!f || f.status !== "open") return { error: "এই মেলা আর চলছে না" } as const;
  if (!user.perms.has("transfers.manage") || !(await canUseWarehouse(user, f.home_warehouse_id))) return { error: "এই কাজের অনুমতি নেই" } as const;
  return { user, f };
}

/** তালিকার বইগুলো প্রধান গুদামে আছে কিনা: না থাকলে প্রতিটা বইয়ের নাম আর কত আছে */
async function shortText(entries: ListEntry[], home: number) {
  const short = await stockShortages(
    entries.map((e) => ({ itemId: e.itemId, qtyMilli: parseQty(e.qty) ?? 0n, barcode: e.barcode })),
    home,
  );
  if (!short.length) return "";
  const list = short.slice(0, 8).map((r) => `"${r.name}" (স্টকে ${Number(r.have)}, তালিকায় ${Number(r.need)})`).join(", ");
  return `${short.length}টা বই প্রধান গুদামের স্টকে নেই বা কম আছে, তাই চূড়ান্ত করা যাবে না: ${list}${short.length > 8 ? " …" : ""}। সংখ্যা কমান বা বাদ দিন। বই হাতে থাকলে আগে স্টক সমন্বয় (adjustment) করে নিন।`;
}

/** খসড়া সেভ, অথবা যাচাই করে চূড়ান্ত (intent=final) */
export async function saveFairList(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const g = await guard(Number(fd.get("fairId")));
  if ("error" in g) return { error: g.error };
  const { user, f } = g;
  const listId = Number(fd.get("listId")) || 0;
  const final = fd.get("intent") === "final";
  if (listId) {
    const l = await getList(listId);
    if (!l || l.fair_id !== f.id || l.status !== "draft") return { error: "তালিকাটা আর খসড়া নেই, তাই বদলানো যাবে না" };
  }
  let p: { note?: unknown; lines?: { itemId: unknown; qty: unknown; condition?: unknown; barcode?: unknown }[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: "তালিকা পড়া যায়নি, আবার চেষ্টা করুন" };
  }
  const raw = Array.isArray(p.lines) ? p.lines : [];
  if (!raw.length) return { error: "তালিকায় অন্তত একটা বই দিন" };
  if (raw.length > 500) return { error: "এক তালিকায় ৫০০টার বেশি বই দেওয়া যাবে না" };
  // একই বই (একই বারকোড ও অবস্থা) একাধিকবার থাকলে যোগ
  const merged = new Map<string, ListEntry & { m: bigint }>();
  for (let i = 0; i < raw.length; i++) {
    const itemId = Number(raw[i].itemId);
    const q = parseQty(raw[i].qty);
    if (!Number.isInteger(itemId) || itemId <= 0 || q === null || q <= 0n) return { error: `${i + 1} নম্বর সারির সংখ্যা ঠিক নেই` };
    const condition = raw[i].condition === "damaged" ? "damaged" : "good";
    const barcode = String(raw[i].barcode ?? "").trim().slice(0, 64) || null;
    const k = `${itemId}:${condition}:${barcode ?? ""}`;
    const m = (merged.get(k)?.m ?? 0n) + q;
    merged.set(k, { itemId, barcode, condition, qty: String(Number(m) / 1000), m });
  }
  const vals = [...merged.values()];
  const bcs = await normBarcodes(vals);
  const entries: ListEntry[] = vals.map((v, i) => ({ itemId: v.itemId, barcode: bcs[i], qty: v.qty, condition: v.condition }));
  if (final) {
    const msg = await shortText(entries, f.home_warehouse_id);
    if (msg) return { error: msg };
  }
  const note = String(p.note ?? "").trim().slice(0, 2000) || null;
  const json = JSON.stringify(entries);
  let id = listId;
  if (id) {
    await db.execute(sql`update fair_lists set lines = ${json}::jsonb, note = ${note}, updated_by = ${user.id}, updated_at = now()
      ${final ? sql`, status = 'final', final_by = ${user.id}, final_at = now()` : sql``} where id = ${id} and status = 'draft'`);
  } else {
    [id] = await nextIds("fair_lists");
    await db.execute(sql`insert into fair_lists (id, fair_id, status, note, lines, created_by, updated_by, final_by, final_at)
      values (${id}, ${f.id}, ${final ? "final" : "draft"}, ${note}, ${json}::jsonb, ${user.id}, ${user.id}, ${final ? user.id : null}, ${final ? sql`now()` : null})`);
  }
  revalidatePath(`/fairs/${f.id}`);
  redirect(`/fairs/${f.id}/lists/${id}?ok=${final ? "final" : "saved"}`);
}

/** চূড়ান্ত তালিকা আবার খসড়ায় (ভুল ধরা পড়লে) */
export async function listToDraft(fd: FormData) {
  const g = await guard(Number(fd.get("fairId")));
  if ("error" in g) redirect(`/fairs/${Number(fd.get("fairId"))}`);
  const id = Number(fd.get("listId")) || 0;
  await db.execute(sql`update fair_lists set status = 'draft', final_by = null, final_at = null, updated_by = ${g.user.id}, updated_at = now()
    where id = ${id} and fair_id = ${g.f.id} and status = 'final'`);
  revalidatePath(`/fairs/${g.f.id}`);
  redirect(`/fairs/${g.f.id}/lists/${id}?ok=draft`);
}

/** তালিকা বাতিল (পাঠানোর আগে) */
export async function cancelFairList(fd: FormData) {
  const g = await guard(Number(fd.get("fairId")));
  if ("error" in g) redirect(`/fairs/${Number(fd.get("fairId"))}`);
  await db.execute(sql`update fair_lists set status = 'cancelled', updated_by = ${g.user.id}, updated_at = now()
    where id = ${Number(fd.get("listId")) || 0} and fair_id = ${g.f.id} and status in ('draft', 'final')`);
  revalidatePath(`/fairs/${g.f.id}`);
  redirect(`/fairs/${g.f.id}?ok=list_cancel#lists`);
}

/** চূড়ান্ত তালিকা মেলায় পাঠানো: এখনই আসল ট্রান্সফার, বই মেলার স্টকে */
export async function sendFairList(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const g = await guard(Number(fd.get("fairId")));
  if ("error" in g) return { error: g.error };
  const { f } = g;
  const l = await getList(Number(fd.get("listId")) || 0);
  if (!l || l.fair_id !== f.id) return { error: "তালিকা পাওয়া যায়নি" };
  if (l.status !== "final") return { error: l.status === "sent" ? "এই তালিকা আগেই পাঠানো হয়েছে" : "আগে তালিকাটা চূড়ান্ত করুন" };
  const msg = await shortText(l.lines, f.home_warehouse_id);
  if (msg) return { error: msg.replace("চূড়ান্ত করা যাবে না", "পাঠানো যাবে না") };
  const t = new FormData();
  t.set("fairListId", String(l.id));
  t.set(
    "payload",
    JSON.stringify({ docDate: todayDhaka(), from: f.home_warehouse_id, to: f.warehouse_id, note: [`বইমেলা "${f.name}"-এ পাঠানো (তালিকা #${l.id})`, l.note].filter(Boolean).join(" — "), lines: l.lines }),
  );
  return createTransfer(null, t);
}
