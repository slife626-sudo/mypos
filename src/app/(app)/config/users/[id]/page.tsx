import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userCompanies, userRoles, users, userWarehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { Flash } from "@/components/Flash";
import { UserForm } from "../UserForm";
import { saveUser } from "../actions";
import { formError } from "../errors";

export default async function EditUser({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; f?: string }>;
}) {
  const me = await requirePerm("users.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { t } = await getT();
  const sp = await searchParams;

  const [[u], r, c, w] = await Promise.all([
    db.select().from(users).where(eq(users.id, id)),
    db.select({ id: userRoles.roleId }).from(userRoles).where(eq(userRoles.userId, id)),
    db.select({ id: userCompanies.companyId }).from(userCompanies).where(eq(userCompanies.userId, id)),
    db.select({ id: userWarehouses.warehouseId }).from(userWarehouses).where(eq(userWarehouses.userId, id)),
  ]);
  if (!u) notFound();

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("users")} — {u.username}</h1>
      <Flash err={formError(sp.err, sp.f, t)} />
      <UserForm
        action={saveUser.bind(null, id)}
        canSetSuper={me.isSuperadmin}
        values={{
          username: u.username,
          fullName: u.fullName,
          email: u.email,
          phone: u.phone,
          isSuperadmin: u.isSuperadmin,
          active: u.active,
          preferredLang: u.preferredLang,
          roleIds: r.map((x) => x.id),
          companyIds: c.map((x) => x.id),
          warehouseIds: w.map((x) => x.id),
        }}
      />
    </div>
  );
}
