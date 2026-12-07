"use server";

import bcrypt from "bcryptjs";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BatchItem } from "drizzle-orm/batch";
import type { PgTableWithColumns } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { companies, roles, userCompanies, userRoles, users, userWarehouses, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { pgErrorKind } from "@/lib/crud";

const ids = (fd: FormData, name: string) =>
  [...new Set(fd.getAll(name).map(Number))].filter((n) => Number.isInteger(n) && n > 0);

const str = (fd: FormData, name: string, max: number) => {
  const v = String(fd.get(name) ?? "").trim().slice(0, max);
  return v === "" ? null : v;
};

export async function saveUser(id: number | null, fd: FormData) {
  const me = await requirePerm("users.manage");
  const back = id ? `/config/users/${id}` : "/config/users/new";

  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const fullName = str(fd, "fullName", 200);
  const password = String(fd.get("password") ?? "");
  let isSuperadmin = fd.get("isSuperadmin") === "on";
  const active = fd.get("active") === "on";
  const preferredLang = fd.get("preferredLang") === "en" ? "en" : "bn";

  if (!/^[a-z0-9._-]{3,64}$/.test(username)) redirect(`${back}?err=invalidUsername`);
  if (!fullName) redirect(`${back}?err=required&f=fullName`);
  if ((!id && password.length < 8) || (id && password && password.length < 8)) redirect(`${back}?err=passwordShort`);

  if (id) {
    const [target] = await db.select({ isSuperadmin: users.isSuperadmin }).from(users).where(eq(users.id, id));
    if (!target) redirect("/config/users");
    if (target.isSuperadmin && !me.isSuperadmin) redirect(`${back}?err=onlySuper`);
    if (id === me.id && (!active || (me.isSuperadmin && !isSuperadmin))) redirect(`${back}?err=cannotSelf`);
  }
  // সুপার-অ্যাডমিন বানাতে পারবে শুধু সুপার-অ্যাডমিন
  if (!me.isSuperadmin) isSuperadmin = false;

  // শুধু বিদ্যমান আইডি রাখা
  const [roleIds, companyIds, warehouseIds] = await Promise.all([
    filterExisting(roles, ids(fd, "roleIds")),
    filterExisting(companies, ids(fd, "companyIds")),
    filterExisting(warehouses, ids(fd, "warehouseIds")),
  ]);

  const base = {
    username,
    fullName,
    email: str(fd, "email", 200),
    phone: str(fd, "phone", 50),
    isSuperadmin,
    active,
    preferredLang,
    updatedAt: new Date(),
  };

  let userId = id;
  let errKind: string | null = null;
  try {
    if (id) {
      await db
        .update(users)
        .set(password ? { ...base, passwordHash: await bcrypt.hash(password, 10) } : base)
        .where(eq(users.id, id));
    } else {
      const [u] = await db
        .insert(users)
        .values({ ...base, passwordHash: await bcrypt.hash(password, 10) })
        .returning({ id: users.id });
      userId = u.id;
    }
  } catch (e) {
    errKind = pgErrorKind(e);
    if (!errKind) throw e;
  }
  if (errKind) redirect(`${back}?err=${errKind}`);

  const uid = userId!;
  const ops: BatchItem<"pg">[] = [
    db.delete(userRoles).where(eq(userRoles.userId, uid)),
    db.delete(userCompanies).where(eq(userCompanies.userId, uid)),
    db.delete(userWarehouses).where(eq(userWarehouses.userId, uid)),
  ];
  if (roleIds.length) ops.push(db.insert(userRoles).values(roleIds.map((roleId) => ({ userId: uid, roleId }))));
  if (companyIds.length)
    ops.push(db.insert(userCompanies).values(companyIds.map((companyId) => ({ userId: uid, companyId }))));
  if (warehouseIds.length)
    ops.push(db.insert(userWarehouses).values(warehouseIds.map((warehouseId) => ({ userId: uid, warehouseId }))));
  await db.batch(ops as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

  revalidatePath("/config/users");
  redirect("/config/users?ok=saved");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function filterExisting(table: PgTableWithColumns<any>, wanted: number[]): Promise<number[]> {
  if (!wanted.length) return [];
  const rows = await db.select({ id: table.id }).from(table).where(inArray(table.id, wanted));
  return rows.map((r) => Number(r.id));
}
