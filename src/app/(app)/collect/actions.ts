"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { collectReady } from "@/lib/collect";
import { isLoanType } from "@/lib/collect-calc";
import { isDate, todayDhaka } from "@/lib/docs";
import { qn } from "@/lib/quote-calc";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const idOf = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2e9 ? Number(v) : 0);
const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const NO_SQL = { ok: false as const, error: "Neon-এ collect.sql চালানো হয়নি" };

/** কথা হলো: তারিখ থাকলে কথা দিয়েছে, না থাকলে শুধু কথা হয়েছে (৭ দিন আর মনে করাবে না) */
export async function addFollow(p: { kind: "customer" | "loan"; id: number; date: string; amount: string; note: string }): Promise<Res> {
  const user = await requirePerm("vouchers.create");
  if (!(await collectReady())) return NO_SQL;
  const id = idOf(p.id), kind = p.kind === "loan" ? "loan" : "customer";
  const amount = qn(p.amount);
  if (p.date && (!isDate(p.date) || p.date < todayDhaka())) return { ok: false, error: "কবে দেবেন, আজ বা সামনের তারিখ দিন" };
  if (Number.isNaN(amount)) return { ok: false, error: "কত টাকা, সংখ্যায় লিখুন" };
  const t = kind === "loan" ? sql`accounts` : sql`customers`;
  if (!id || !(await db.execute(sql`select 1 from ${t} where id = ${id}`)).rows.length) return { ok: false, error: "নামটি পাওয়া যায়নি" };
  await db.execute(sql`insert into party_followups (party_type, party_id, promise_date, amount, note, created_by) values (${kind}, ${id}, ${p.date || null}::date, ${p.date && amount > 0 ? amount : null}, ${text(p.note, 300)}, ${user.id})`);
  revalidatePath("/collect");
  return { ok: true };
}
/** ভুল লেখা মোছা */
export async function dropFollow(id: number): Promise<Res> {
  await requirePerm("vouchers.create");
  if (!(await collectReady())) return NO_SQL;
  await db.execute(sql`delete from party_followups where id = ${idOf(id)}`);
  revalidatePath("/collect");
  return { ok: true };
}

/** নতুন মানুষের নামে ঋণ/অগ্রিমের খাত: খাতের ধরন ও কোড নিজে বসে */
export async function addLoanPerson(p: { name: string; phone: string; type: string; given: boolean; customerId: string }): Promise<Res<{ id: number }>> {
  await requirePerm("accounts.create");
  if (!(await collectReady())) return NO_SQL;
  const name = text(p.name, 140);
  if (!name) return { ok: false, error: "কার নামে, লিখুন" };
  const type = !p.given ? "loan" : isLoanType(p.type) && p.type !== "none" ? p.type : "loan";
  const customerId = idOf(p.customerId);
  if (customerId && !(await db.execute(sql`select 1 from customers where id = ${customerId}`)).rows.length) return { ok: false, error: "কাস্টমার পাওয়া যায়নি" };
  const dup = await db.execute(sql`select 1 from accounts where active and type = ${p.given ? "asset" : "liability"} and lower(btrim(coalesce(nullif(name_bn, ''), name))) = ${name.toLowerCase()}`);
  if (dup.rows.length) return { ok: false, error: `"${name}" নামে আগেই খাত আছে। তালিকা থেকে সেটা বাছুন, বা নামের সাথে পরিচয় যোগ করুন।` };
  const r = await db.execute(sql`
    insert into accounts (code, name, name_bn, type, is_cash, loan_type, loan_phone, loan_customer_id)
    select 'L' || lpad((coalesce(max(substring(code from '^L([0-9]{1,6})$')::int), 0) + 1)::text, 3, '0'), ${name}, ${name}, ${p.given ? "asset" : "liability"}, false, ${type}, ${text(p.phone, 50)}, ${customerId || null}
    from accounts returning id`);
  revalidatePath("/collect");
  return { ok: true, id: Number((r.rows[0] as { id: number }).id) };
}
export async function setLoanType(id: number, type: string): Promise<Res> {
  await requirePerm("accounts.edit");
  if (!(await collectReady())) return NO_SQL;
  if (!isLoanType(type)) return { ok: false, error: "ধরন বাছুন" };
  await db.execute(sql`update accounts set loan_type = ${type}, updated_at = now() where id = ${idOf(id)} and type in ('asset', 'liability') and not is_cash and sys_key is null`);
  revalidatePath("/collect");
  return { ok: true };
}
