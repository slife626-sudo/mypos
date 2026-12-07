import Link from "next/link";
import { FUNCTIONS, MODULE_LABELS } from "@/lib/permissions";
import { getT, tr } from "@/lib/i18n";

export async function RoleForm({
  action,
  values,
}: {
  action: (fd: FormData) => Promise<void>;
  values?: { name: string; description: string | null; functions: string[] };
}) {
  const { lang, t } = await getT();
  const modules = [...new Set(FUNCTIONS.map((f) => f.module))];

  return (
    <form action={action} className="card space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">{t("role")} *</label>
          <input id="name" name="name" required maxLength={100} defaultValue={values?.name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="description">{t("description")}</label>
          <input id="description" name="description" defaultValue={values?.description ?? ""} className="input" />
        </div>
      </div>

      <div>
        <div className="label">{t("functions")}</div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {modules.map((m) => (
            <fieldset key={m} className="rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-semibold">{tr(MODULE_LABELS[m] ?? { en: m, bn: m }, lang)}</legend>
              {FUNCTIONS.filter((f) => f.module === m).map((f) => (
                <label key={f.code} className="flex items-center gap-2 py-0.5 text-sm">
                  <input
                    type="checkbox"
                    name="functions"
                    value={f.code}
                    defaultChecked={values?.functions.includes(f.code)}
                    className="h-4 w-4"
                  />
                  {tr(f.name, lang)}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button className="btn-primary">{t("save")}</button>
        <Link href="/config/roles" className="btn-outline">{t("cancel")}</Link>
      </div>
    </form>
  );
}
