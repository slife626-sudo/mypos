import Link from "next/link";
import { FUNCTIONS, MODULE_LABELS } from "@/lib/permissions";
import { RESOURCES } from "@/lib/resources";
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
  const bn = lang === "bn";
  const has = (c: string) => values?.functions.includes(c);
  // রিসোর্সের চার কাজ (দেখা · যোগ · এডিট · ডিলিট) এক সারিতে; বাকি বিশেষ কাজ আলাদা তালিকায়
  const ACTS = [
    { k: "view", bn: "দেখা", en: "View" },
    { k: "create", bn: "যোগ", en: "Add" },
    { k: "edit", bn: "এডিট", en: "Edit" },
    { k: "delete", bn: "ডিলিট", en: "Delete" },
  ];
  const resCodes = new Set(RESOURCES.flatMap((r) => ACTS.map((a) => `${r.key}.${a.k}`)));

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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {modules.map((m) => {
            const res = RESOURCES.filter((r) => r.menu === m);
            const special = FUNCTIONS.filter((f) => f.module === m && !resCodes.has(f.code));
            return (
              <fieldset key={m} className="rounded-lg border border-gray-200 p-3">
                <legend className="px-1 text-sm font-semibold">{tr(MODULE_LABELS[m] ?? { en: m, bn: m }, lang)}</legend>
                {res.length > 0 && (
                  <table className="mb-2 w-full text-sm">
                    <thead>
                      <tr className="text-xs text-gray-500">
                        <th className="py-1 text-left font-medium" />
                        {ACTS.map((a) => (
                          <th key={a.k} className="w-14 py-1 text-center font-medium">
                            {bn ? a.bn : a.en}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {res.map((r) => (
                        <tr key={r.key} className="border-t border-gray-100">
                          <td className="py-1 pr-2">{tr(r.label, lang)}</td>
                          {ACTS.map((a) => {
                            const code = `${r.key}.${a.k}`;
                            return (
                              <td key={a.k} className="py-1 text-center">
                                <input
                                  type="checkbox"
                                  name="functions"
                                  value={code}
                                  defaultChecked={has(code)}
                                  className="h-4 w-4"
                                  title={`${tr(r.label, lang)} — ${bn ? a.bn : a.en}`}
                                  aria-label={`${tr(r.label, lang)} — ${bn ? a.bn : a.en}`}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {special.map((f) => (
                  <label key={f.code} className="flex items-center gap-2 py-0.5 text-sm">
                    <input type="checkbox" name="functions" value={f.code} defaultChecked={has(f.code)} className="h-4 w-4" />
                    {tr(f.name, lang)}
                  </label>
                ))}
              </fieldset>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2">
        <button className="btn-primary">{t("save")}</button>
        <Link href="/config/roles" className="btn-outline">{t("cancel")}</Link>
      </div>
    </form>
  );
}
