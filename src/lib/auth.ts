import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { roleFunctions, userRoles, users } from "@/db/schema";
import { ALL_FUNCTION_CODES } from "./permissions";
import { SESSION_COOKIE, SESSION_HOURS, signSession, verifySession } from "./session";

export type CurrentUser = {
  id: number;
  username: string;
  fullName: string;
  isSuperadmin: boolean;
  perms: Set<string>;
};

export async function startSession(uid: number) {
  const token = await signSession(uid);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** প্রতি রিকোয়েস্টে একবারই DB থেকে ইউজার ও পারমিশন আনে */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;

  // ইউজার ও তার পারমিশন এক প্রশ্নেই (প্রতি পেইজে একবার ডাটাবেসে যাওয়া কমে)
  const res = await db.execute(sql`
    select u.id, u.username, u.full_name as "fullName", u.is_superadmin as "isSuperadmin",
           case when u.is_superadmin then '[]'::json
                else (select coalesce(json_agg(distinct rf.function_code), '[]'::json) from ${roleFunctions} rf
                      join ${userRoles} ur on ur.role_id = rf.role_id where ur.user_id = u.id) end as codes
    from ${users} u
    where u.id = ${session.uid} and u.active`);
  const row = res.rows[0] as { id: number; username: string; fullName: string; isSuperadmin: boolean; codes: string[] | null } | undefined;
  if (!row) return null;
  const u = { id: Number(row.id), username: row.username, fullName: row.fullName, isSuperadmin: Boolean(row.isSuperadmin) };
  const perms = new Set<string>(u.isSuperadmin ? ALL_FUNCTION_CODES : (row.codes ?? []));
  return { ...u, perms };
});

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

/** পেইজ ও server action — দুই জায়গাতেই প্রথম লাইনে ডাকতে হবে */
export async function requirePerm(code: string): Promise<CurrentUser> {
  const u = await requireUser();
  if (!u.perms.has(code)) redirect("/dashboard?denied=1");
  return u;
}
