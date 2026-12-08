"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { items, requisitionLines, requisitions, transfers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { parseQty, qtyStr } from "@/lib/amount";
import { canUseWarehouse, isDate, nextIds } from "@/lib/docs";
import { asBatch } from "@/lib/doc-actions";

type State = { error?: string } | null;

/** নতুন রিকুইজিশন — যে শাখা চাইছে সেখানে কাজের অনুমতি লাগবে; যার কাছে চাওয়া সে যেকোনো শাখা */
export async function createRequisition(_prev: State, fd: FormData): Promise<State> {
  const user = await requireUser();
  if (!user.perms.has("requisitions.create")) return { error: "রিকুইজিশন করার অনুমতি নেই" };
  let p: { docDate?: unknown; reqWh?: unknown; supplyWh?: unknown; neededBy?: unknown; priority?: unknown; note?: unknown; lines?: { itemId: unknown; qty: unknown; note?: unknown }[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  if (!isDate(p.docDate)) return { error: "তারিখ সঠিক নয়" };
  const reqWh = Number(p.reqWh), supWh = Number(p.supplyWh);
  if (!Number.isInteger(reqWh) || reqWh <= 0) return { error: "কোন শাখার জন্য চাইছেন, বাছুন" };
  if (!Number.isInteger(supWh) || supWh <= 0 || supWh === reqWh) return { error: "কার কাছে চাইছেন, ভিন্ন একটা শাখা বাছুন" };
  if (!(await canUseWarehouse(user, reqWh))) return { error: "এই শাখার হয়ে চাওয়ার অনুমতি নেই" };
  const neededBy = p.neededBy && isDate(p.neededBy) ? (p.neededBy as string) : null;

  const merged = new Map<number, { qty: bigint; note: string }>();
  const raw = Array.isArray(p.lines) ? p.lines : [];
  if (!raw.length) return { error: "অন্তত একটা বই যোগ করুন" };
  if (raw.length > 500) return { error: "একবারে ৫০০টার বেশি বই চাওয়া যাবে না" };
  for (let i = 0; i < raw.length; i++) {
    const itemId = Number(raw[i].itemId);
    const q = parseQty(raw[i].qty);
    if (!Number.isInteger(itemId) || itemId <= 0 || q === null || q <= 0n) return { error: `${i + 1} নম্বর লাইনের পরিমাণ সঠিক নয়` };
    const cur = merged.get(itemId);
    const note = String(raw[i].note ?? "").trim().slice(0, 200);
    merged.set(itemId, { qty: (cur?.qty ?? 0n) + q, note: cur?.note || note });
  }
  const ids = [...merged.keys()];
  const found = await db.select({ id: items.id }).from(items).where(and(inArray(items.id, ids), eq(items.active, true)));
  if (found.length !== ids.length) return { error: "কোনো বই পাওয়া যায়নি বা নিষ্ক্রিয়" };

  const [id] = await nextIds("requisitions");
  await db.batch(
    asBatch([
      db.insert(requisitions).values({
        id,
        docDate: p.docDate as string,
        reqWarehouseId: reqWh,
        supplyWarehouseId: supWh,
        neededBy,
        priority: p.priority === "urgent" ? "urgent" : "normal",
        note: String(p.note ?? "").trim().slice(0, 2000) || null,
        createdBy: user.id,
      }),
      db.insert(requisitionLines).values([...merged.entries()].map(([itemId, v]) => ({ requisitionId: id, itemId, qty: qtyStr(v.qty), note: v.note || null }))),
    ]),
  );
  revalidatePath("/requisitions");
  redirect(`/requisitions/${id}?ok=saved`);
}

/**
 * অবস্থা বদলানো:
 *  reject — যার কাছে চাওয়া (requisitions.approve + সেই শাখার অনুমতি); কিছু পাঠানো হয়ে গেলে নয়
 *  cancel — যে চেয়েছে (requisitions.create + নিজের শাখা); কিছু পাঠানো হয়ে গেলে নয়
 *  close  — দুই পক্ষই; আংশিক পাঠানোর পর "বাকিটা লাগবে না"
 *  reopen — দুই পক্ষই; বন্ধ/প্রত্যাখ্যাত/বাতিল আবার খোলা
 */
export async function setRequisitionStatus(id: number, fd: FormData) {
  const user = await requireUser();
  const action = String(fd.get("do") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const [r] = await db.select().from(requisitions).where(eq(requisitions.id, id));
  if (!r) redirect("/requisitions");
  const asSupplier = user.perms.has("requisitions.approve") && (await canUseWarehouse(user, r.supplyWarehouseId));
  const asRequester = user.perms.has("requisitions.create") && (await canUseWarehouse(user, r.reqWarehouseId));
  const [sent] = await db.select({ id: transfers.id }).from(transfers).where(and(eq(transfers.requisitionId, id), inArray(transfers.status, ["pending", "received"]))).limit(1);

  let next: string | null = null;
  if (action === "reject" && asSupplier && r.status === "open" && !sent) next = "rejected";
  else if (action === "cancel" && asRequester && r.status === "open" && !sent) next = "cancelled";
  else if (action === "close" && (asSupplier || asRequester) && r.status === "open") next = "closed";
  else if (action === "reopen" && (asSupplier || asRequester) && r.status !== "open") next = "open";
  if (!next) redirect(`/requisitions/${id}?err=status`);

  await db
    .update(requisitions)
    .set({ status: next, decidedBy: user.id, decidedAt: new Date(), decideNote: next === "open" ? r.decideNote : note, updatedAt: new Date() })
    .where(eq(requisitions.id, id));
  revalidatePath("/requisitions");
  redirect(`/requisitions/${id}?ok=${next}`);
}
