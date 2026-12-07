import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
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

  const [u] = await db
    .select({ id: users.id, username: users.username, fullName: users.fullName, isSuperadmin: users.isSuperadmin })
    .from(users)
    .where(and(eq(users.id, session.uid), eq(users.active, true)));
  if (!u) return null;

  let perms: Set<string>;
  if (u.isSuperadmin) {
    perms = new Set(ALL_FUNCTION_CODES);
  } else {
    const rows = await db
      .selectDistinct({ code: roleFunctions.functionCode })
      .from(roleFunctions)
      .innerJoin(userRoles, eq(userRoles.roleId, roleFunctions.roleId))
      .where(eq(userRoles.userId, u.id));
    perms = new Set(rows.map((r) => r.code));
  }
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
