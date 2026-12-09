"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { endSession, startSession } from "@/lib/auth";
import { LANG_COOKIE } from "@/lib/i18n";

// টাইমিং আক্রমণ এড়াতে — ইউজার না থাকলেও একটা hash যাচাই চালানো হয়
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync("dummy-password-for-timing", 10));

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  const [u] = username
    ? await db
        .select({ id: users.id, hash: users.passwordHash, active: users.active, lang: users.preferredLang })
        .from(users)
        .where(eq(users.username, username))
    : [];

  const ok = await bcrypt.compare(password, u?.hash ?? getDummyHash());
  if (!u || !ok || !u.active) redirect("/login?e=1");

  // শেষ লগইনের সময় লেখা পেছনে চলবে — লগইনকে অপেক্ষা করাবে না
  after(() => db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id)));
  await startSession(u.id);
  (await cookies()).set(LANG_COOKIE, u.lang === "en" ? "en" : "bn", { path: "/", maxAge: 365 * 86400 });
  redirect("/dashboard");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function setLangAction(lang: "bn" | "en", returnTo: string) {
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 365 * 86400 });
  // শুধু নিজের সাইটের পাথে ফেরত (open redirect ঠেকাতে)
  redirect(returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard");
}
