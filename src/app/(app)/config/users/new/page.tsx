import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { Flash } from "@/components/Flash";
import { UserForm } from "../UserForm";
import { saveUser } from "../actions";
import { formError } from "../errors";

export default async function NewUser({ searchParams }: { searchParams: Promise<{ err?: string; f?: string }> }) {
  const me = await requirePerm("users.manage");
  const { t } = await getT();
  const sp = await searchParams;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("users")} — {t("add")}</h1>
      <Flash err={formError(sp.err, sp.f, t)} />
      <UserForm action={saveUser.bind(null, null)} canSetSuper={me.isSuperadmin} />
    </div>
  );
}
