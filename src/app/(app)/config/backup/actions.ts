"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { newKey } from "@/lib/backup/state";

/** নতুন চাবি বানায় (পুরোনোটা সাথে সাথে অকেজো)। চাবিটা এই একবারই দেখানো হয় */
export async function makeKey(): Promise<{ key?: string; error?: string }> {
  const u = await requirePerm("users.manage");
  if (!u.isSuperadmin) return { error: "শুধু সুপার-অ্যাডমিন পারবেন" };
  const key = await newKey();
  revalidatePath("/config/backup");
  return { key };
}
