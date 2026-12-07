import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { Flash } from "@/components/Flash";
import { formError } from "../../users/errors";
import { RoleForm } from "../RoleForm";
import { saveRole } from "../actions";

export default async function NewRole({ searchParams }: { searchParams: Promise<{ err?: string; f?: string }> }) {
  await requirePerm("roles.manage");
  const { t } = await getT();
  const sp = await searchParams;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("roles")} — {t("add")}</h1>
      <Flash err={formError(sp.err, sp.f, t)} />
      <RoleForm action={saveRole.bind(null, null)} />
    </div>
  );
}
