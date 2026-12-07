import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { roleFunctions, roles, userRoles } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT, num } from "@/lib/i18n";
import { Flash } from "@/components/Flash";

export const metadata = { title: "Roles" };

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requirePerm("roles.manage");
  const { lang, t } = await getT();
  const { ok } = await searchParams;

  const [list, fCounts, uCounts] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.name)),
    db.select({ roleId: roleFunctions.roleId, n: count() }).from(roleFunctions).groupBy(roleFunctions.roleId),
    db.select({ roleId: userRoles.roleId, n: count() }).from(userRoles).groupBy(userRoles.roleId),
  ]);
  const fc = (id: number) => fCounts.find((x) => x.roleId === id)?.n ?? 0;
  const uc = (id: number) => uCounts.find((x) => x.roleId === id)?.n ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="text-xl font-bold">{t("roles")}</h1>
        <Link href="/config/roles/new" className="btn-primary ml-auto">+ {t("add")}</Link>
      </div>
      <Flash ok={ok === "saved" ? t("saved") : ok === "deleted" ? t("deleted") : undefined} />
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("role")}</th>
              <th>{t("description")}</th>
              <th className="text-right">{t("functions")}</th>
              <th className="text-right">{t("users")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.name}</td>
                <td className="text-gray-600">{r.description}</td>
                <td className="text-right">{num(fc(r.id), lang)}</td>
                <td className="text-right">{num(uc(r.id), lang)}</td>
                <td className="text-right">
                  <Link href={`/config/roles/${r.id}`} className="text-brand hover:underline">{t("edit")}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
