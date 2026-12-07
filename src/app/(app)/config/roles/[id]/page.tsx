import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { roleFunctions, roles } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { formError } from "../../users/errors";
import { RoleForm } from "../RoleForm";
import { deleteRole, saveRole } from "../actions";

export default async function EditRole({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; f?: string }>;
}) {
  await requirePerm("roles.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { t } = await getT();
  const sp = await searchParams;

  const [[r], fns] = await Promise.all([
    db.select().from(roles).where(eq(roles.id, id)),
    db.select({ code: roleFunctions.functionCode }).from(roleFunctions).where(eq(roleFunctions.roleId, id)),
  ]);
  if (!r) notFound();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold">{t("roles")} — {r.name}</h1>
        <form action={deleteRole.bind(null, id)} className="ml-auto">
          <ConfirmButton message={t("confirmDelete")}>{t("delete")}</ConfirmButton>
        </form>
      </div>
      <Flash err={formError(sp.err, sp.f, t)} />
      <RoleForm
        action={saveRole.bind(null, id)}
        values={{ name: r.name, description: r.description, functions: fns.map((f) => f.code) }}
      />
    </div>
  );
}
