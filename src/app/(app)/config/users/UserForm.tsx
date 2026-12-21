import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies, roles, warehouses } from "@/db/schema";
import { getT } from "@/lib/i18n";

type UserValues = {
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  isSuperadmin: boolean;
  active: boolean;
  preferredLang: string;
  roleIds: number[];
  companyIds: number[];
  warehouseIds: number[];
};

export async function UserForm({
  action,
  values,
  canSetSuper,
}: {
  action: (fd: FormData) => Promise<void>;
  values?: UserValues;
  canSetSuper: boolean;
}) {
  const { t } = await getT();
  const [roleList, companyList, whList] = await Promise.all([
    db.select({ id: roles.id, name: roles.name }).from(roles).orderBy(asc(roles.name)),
    db.select({ id: companies.id, name: companies.name }).from(companies).orderBy(asc(companies.name)),
    db
      .select({ id: warehouses.id, name: warehouses.name })
      .from(warehouses)
      // বন্ধ হয়ে যাওয়া বইমেলার গুদাম লুকানো (অন্য বন্ধ গুদাম আগের মতো দেখায়)
      .where(sql`not (${warehouses.code} like 'FAIR-%' and not ${warehouses.active})`)
      .orderBy(asc(warehouses.name)),
  ]);

  const checks = (name: string, list: { id: number; name: string }[], selected: number[] = []) => (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {list.map((o) => (
        <label key={o.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={name} value={o.id} defaultChecked={selected.includes(o.id)} className="h-4 w-4" />
          {o.name}
        </label>
      ))}
    </div>
  );

  return (
    <form action={action} className="card grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <label className="label" htmlFor="username">{t("username")} *</label>
        <input id="username" name="username" required maxLength={64} defaultValue={values?.username} className="input" autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="fullName">{t("fullName")} *</label>
        <input id="fullName" name="fullName" required maxLength={200} defaultValue={values?.fullName} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="email">{t("email")}</label>
        <input id="email" name="email" type="email" defaultValue={values?.email ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="phone">{t("phone")}</label>
        <input id="phone" name="phone" defaultValue={values?.phone ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">{t("password")}{values ? "" : " *"}</label>
        <input id="password" name="password" type="password" minLength={8} required={!values} className="input" autoComplete="new-password" />
        <p className="mt-1 text-xs text-gray-500">{values ? t("passwordHintEdit") : t("passwordHintNew")}</p>
      </div>
      <div>
        <label className="label" htmlFor="preferredLang">{t("language")}</label>
        <select id="preferredLang" name="preferredLang" defaultValue={values?.preferredLang ?? "bn"} className="input">
          <option value="bn">বাংলা</option>
          <option value="en">English</option>
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={values?.active ?? true} className="h-4 w-4" />
        {t("active")}
      </label>
      {canSetSuper && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isSuperadmin" defaultChecked={values?.isSuperadmin} className="h-4 w-4" />
          {t("superadmin")}
        </label>
      )}
      <fieldset className="md:col-span-2">
        <legend className="label">{t("roles")}</legend>
        {checks("roleIds", roleList, values?.roleIds)}
      </fieldset>
      <fieldset className="md:col-span-2">
        <legend className="label">{t("companies")}</legend>
        {checks("companyIds", companyList, values?.companyIds)}
      </fieldset>
      <fieldset className="md:col-span-2">
        <legend className="label">{t("warehouses")}</legend>
        {checks("warehouseIds", whList, values?.warehouseIds)}
      </fieldset>
      <div className="flex gap-2 md:col-span-2">
        <button className="btn-primary">{t("save")}</button>
        <Link href="/config/users" className="btn-outline">{t("cancel")}</Link>
      </div>
    </form>
  );
}
