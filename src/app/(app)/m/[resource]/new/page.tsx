import { notFound, redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { errorText, loadRefOptions } from "@/lib/crud";
import { getT, tr } from "@/lib/i18n";
import { getResource } from "@/lib/resources";
import { Flash } from "@/components/Flash";
import { ResourceForm } from "@/components/ResourceForm";
import { saveResource } from "../actions";

export default async function NewResource({
  params,
  searchParams,
}: {
  params: Promise<{ resource: string }>;
  searchParams: Promise<{ err?: string; f?: string }>;
}) {
  const res = getResource((await params).resource);
  if (!res) notFound();
  if (res.key === "authors" || res.key === "publications") redirect(`/catalog/${res.key}/new`);
  if (res.key === "items") redirect("/items/new"); // আইটেমের নিজস্ব পেইজ
  if (res.key === "item-categories") redirect("/categories/new");
  if (res.key === "customers" || res.key === "suppliers") redirect(`/contacts/new?type=${res.key === "customers" ? "customer" : "supplier"}`);
  await requirePerm(`${res.key}.create`);
  const { lang, t } = await getT();
  const sp = await searchParams;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {tr(res.label, lang)} — {t("add")}
      </h1>
      <Flash err={errorText(sp.err, sp.f, res, lang, t)} />
      <ResourceForm
        res={res}
        lang={lang}
        refs={await loadRefOptions(res)}
        action={saveResource.bind(null, res.key, null)}
        labels={{ save: t("save"), cancel: t("cancel"), none: t("none") }}
      />
    </div>
  );
}
