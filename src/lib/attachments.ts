import { sql } from "drizzle-orm";
import { db } from "@/db";

export type RefType = "purchase" | "voucher";
export type Attach = { id?: number; url: string; name: string; size: number };

let ready: boolean | null = null;
/** attachments.sql চালানো হয়েছে কি না */
export async function attachReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select to_regclass('public.doc_attachments') is not null as ok`);
  ready = Boolean((r.rows[0] as { ok: boolean }).ok);
  return ready;
}

/** শুধু আমাদের Blob স্টোরের bills/ ফোল্ডারের লিংক নেওয়া হয় */
const okUrl = (u: string) => /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/bills\/[\w.\-]+$/i.test(u);

export function parseAttach(x: unknown): Attach[] {
  let a: unknown = x;
  if (typeof x === "string") {
    try {
      a = JSON.parse(x || "[]");
    } catch {
      return [];
    }
  }
  if (!Array.isArray(a)) return [];
  return a
    .map((o) => ({ url: String(o?.url ?? ""), name: String(o?.name ?? "").slice(0, 120), size: Math.max(0, Math.round(Number(o?.size) || 0)) }))
    .filter((o) => okUrl(o.url))
    .slice(0, 12);
}

export async function attachmentsOf(ref: RefType, id: number): Promise<Attach[]> {
  if (!(await attachReady())) return [];
  const r = await db.execute(sql`select id, url, coalesce(name, '') as name, coalesce(size, 0) as size from doc_attachments where ref_type = ${ref} and ref_id = ${id} order by id`);
  return r.rows as Attach[];
}

export async function addAttachments(ref: RefType, id: number, list: Attach[], userId: number) {
  if (!list.length || !(await attachReady())) return;
  await db.execute(sql`insert into doc_attachments (ref_type, ref_id, url, name, size, created_by) values
    ${sql.join(list.map((a) => sql`(${ref}, ${id}, ${a.url}, ${a.name || null}, ${a.size || null}, ${userId})`), sql`, `)}`);
}
