import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { errorText, loadRefOptions } from "@/lib/crud";
import { getT, tr } from "@/lib/i18n";
import { getResource } from "@/lib/resources";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { ResourceForm } from "@/components/ResourceForm";
import { deleteResource, saveResource } from "../actions";

export default async function EditResource({
  params,
  searchParams,
}: {
  params: Promise<{ resource: string; id: string }>;
  searchParams: Promise<{ err?: string; f?: string }>;
}) {
  const p = await params;
  const res = getResource(p.resource);
  const id = Number(p.id);
  if (!res || !Number.isInteger(id) || id <= 0) notFound();
  if (res.key === "items") redirect(`/items/${id}`);
  if ((res.key === "customers" || res.key === "suppliers") && !(await searchParams).err) redirect(`/contacts/edit?${res.key === "customers" ? "c" : "s"}=${id}`);
  await requirePerm(`${res.key}.edit`);
  const { lang, t } = await getT();
  const sp = await searchParams;

  const [row] = await db.select().from(res.table).where(eq(res.table.id, id));
  if (!row) notFound();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold">
          {tr(res.label, lang)} — {t("edit")} #{id}
        </h1>
        <form action={deleteResource.bind(null, res.key, id)} className="ml-auto">
          <ConfirmButton message={t("confirmDelete")}>{t("delete")}</ConfirmButton>
        </form>
      </div>
      <Flash err={errorText(sp.err, sp.f, res, lang, t)} />
      <ResourceForm
        res={res}
        lang={lang}
        values={row as Record<string, unknown>}
        selfId={id}
        refs={await loadRefOptions(res)}
        action={saveResource.bind(null, res.key, id)}
        labels={{ save: t("save"), cancel: t("cancel"), none: t("none") }}
      />
    </div>
  );
}
