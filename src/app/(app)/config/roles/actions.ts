"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { roleFunctions, roles } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { pgErrorKind } from "@/lib/crud";
import { ALL_FUNCTION_CODES } from "@/lib/permissions";

export async function saveRole(id: number | null, fd: FormData) {
  await requirePerm("roles.manage");
  const back = id ? `/config/roles/${id}` : "/config/roles/new";

  const name = String(fd.get("name") ?? "").trim().slice(0, 100);
  const description = String(fd.get("description") ?? "").trim() || null;
  const codes = [...new Set(fd.getAll("functions").map(String))].filter((c) => ALL_FUNCTION_CODES.includes(c));
  if (!name) redirect(`${back}?err=required&f=name`);

  let roleId = id;
  let errKind: string | null = null;
  try {
    if (id) {
      await db.update(roles).set({ name, description, updatedAt: new Date() }).where(eq(roles.id, id));
    } else {
      const [r] = await db.insert(roles).values({ name, description }).returning({ id: roles.id });
      roleId = r.id;
    }
  } catch (e) {
    errKind = pgErrorKind(e);
    if (!errKind) throw e;
  }
  if (errKind) redirect(`${back}?err=${errKind}`);

  const rid = roleId!;
  const ops: BatchItem<"pg">[] = [db.delete(roleFunctions).where(eq(roleFunctions.roleId, rid))];
  if (codes.length) ops.push(db.insert(roleFunctions).values(codes.map((functionCode) => ({ roleId: rid, functionCode }))));
  await db.batch(ops as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

  revalidatePath("/config/roles");
  redirect("/config/roles?ok=saved");
}

export async function deleteRole(id: number) {
  await requirePerm("roles.manage");
  await db.delete(roles).where(eq(roles.id, id)); // role_functions ও user_roles cascade হয়ে মুছবে
  revalidatePath("/config/roles");
  redirect("/config/roles?ok=deleted");
}
