import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { roles, userRoles, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { Flash } from "@/components/Flash";

export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requirePerm("users.manage");
  const { lang, t } = await getT();
  const { ok } = await searchParams;

  const [list, ur] = await Promise.all([
    db.select().from(users).orderBy(asc(users.username)),
    db.select({ userId: userRoles.userId, name: roles.name }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)),
  ]);
  const rolesOf = (uid: number) => ur.filter((r) => r.userId === uid).map((r) => r.name).join(", ");
  const fmt = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="text-xl font-bold">{t("users")}</h1>
        <Link href="/config/users/new" className="btn-primary ml-auto">+ {t("add")}</Link>
      </div>
      <Flash ok={ok ? t("saved") : undefined} />
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("username")}</th>
              <th>{t("fullName")}</th>
              <th>{t("roles")}</th>
              <th>{t("active")}</th>
              <th>{t("lastLogin")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td className="font-medium">
                  {u.username} {u.isSuperadmin && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-800">super</span>}
                </td>
                <td>{u.fullName}</td>
                <td className="text-gray-600">{rolesOf(u.id)}</td>
                <td>{u.active ? "✓" : "—"}</td>
                <td className="text-gray-500">{u.lastLoginAt ? fmt.format(u.lastLoginAt) : ""}</td>
                <td className="text-right">
                  <Link href={`/config/users/${u.id}`} className="text-brand hover:underline">{t("edit")}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
