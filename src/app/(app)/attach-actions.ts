"use server";

import { sql } from "drizzle-orm";
import { del } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { addAttachments, attachReady, attachmentsOf, parseAttach, type Attach, type RefType } from "@/lib/attachments";

const permOf = (ref: RefType) => (ref === "purchase" ? "purchases" : "vouchers");
async function allowed(ref: RefType) {
  const u = await getCurrentUser();
  const p = permOf(ref);
  return u && (u.perms.has(`${p}.create`) || u.perms.has(`${p}.edit`)) ? u : null;
}
const path = (ref: RefType, id: number) => (ref === "purchase" ? `/purchases/${id}` : `/vouchers/${id}`);

/** দেখার পাতা থেকে ছবি যোগ (হিসাবে কোনো প্রভাব নেই) */
export async function addBillFiles(ref: RefType, id: number, files: Attach[]): Promise<Attach[] | { error: string }> {
  if (ref !== "purchase" && ref !== "voucher") return { error: "ভুল" };
  const u = await allowed(ref);
  if (!u) return { error: "ছবি যোগ করার অনুমতি নেই" };
  if (!(await attachReady())) return { error: "আগে Neon-এ attachments.sql চালাতে হবে" };
  const list = parseAttach(files);
  if (!list.length) return { error: "ছবি পাওয়া যায়নি" };
  const before = new Set((await attachmentsOf(ref, id)).map((a) => a.id));
  await addAttachments(ref, id, list, u.id);
  revalidatePath(path(ref, id));
  return (await attachmentsOf(ref, id)).filter((a) => !before.has(a.id));
}

export async function removeBillFile(ref: RefType, id: number, attachId: number): Promise<{ error?: string }> {
  if (ref !== "purchase" && ref !== "voucher") return { error: "ভুল" };
  if (!(await allowed(ref))) return { error: "মোছার অনুমতি নেই" };
  const r = await db.execute(sql`delete from doc_attachments where id = ${Number(attachId)} and ref_type = ${ref} and ref_id = ${Number(id)} returning url`);
  const url = (r.rows[0] as { url?: string } | undefined)?.url;
  if (url) await del(url).catch(() => {}); // Blob থেকেও মোছা; না গেলেও সমস্যা নেই
  revalidatePath(path(ref, id));
  return {};
}
