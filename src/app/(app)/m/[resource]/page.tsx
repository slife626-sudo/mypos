import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteResource } from "./actions";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { desc, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { getT, money, tr } from "@/lib/i18n";
import { getResource } from "@/lib/resources";
import { likeEscape, loadRefOptions } from "@/lib/crud";
import { Flash } from "@/components/Flash";

const PAGE_SIZE = 50;

type Props = {
  params: Promise<{ resource: string }>;
  searchParams: Promise<{ q?: string; page?: string; ok?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const res = getResource((await params).resource);
  return { title: res?.label.en ?? "Not found" };
}

export default async function ResourceList({ params, searchParams }: Props) {
  const res = getResource((await params).resource);
  if (!res) notFound();
  if (res.key === "authors" || res.key === "publications") redirect(`/catalog/${res.key}`);
  if (res.key === "items") redirect("/items"); // আইটেমের নিজস্ব পেইজ
  if (res.key === "item-categories") redirect("/categories"); // ক্যাটাগরির গাছ
  if (res.key === "customers" || res.key === "suppliers") {
    const sp0 = await searchParams;
    redirect(`/contacts?type=${res.key === "customers" ? "customer" : "supplier"}${sp0.ok ? `&ok=${sp0.ok}` : ""}`);
  }
  const user = await requirePerm(`${res.key}.view`);
  const canAdd = user.perms.has(`${res.key}.create`);
  const canEdit = user.perms.has(`${res.key}.edit`);
  const canDel = user.perms.has(`${res.key}.delete`);
  const { lang, t } = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const where = q ? or(...res.searchColumns.map((c) => ilike(res.table[c], `%${likeEscape(q)}%`))) : undefined;
  const fetched = await db
    .select()
    .from(res.table)
    .where(where)
    .orderBy(desc(res.table.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  const hasNext = fetched.length > PAGE_SIZE;
  const rows = fetched.slice(0, PAGE_SIZE) as Record<string, unknown>[];

  const refs = await loadRefOptions(res);
  const refName = (field: string, id: unknown) => refs[field]?.find((o) => o.id === id)?.name ?? "";
  const cols = res.fields.filter((f) => f.list);

  const cell = (f: (typeof cols)[number], v: unknown) => {
    if (f.type === "checkbox") return v ? "✓" : "—";
    if (f.type === "money") return money(v as string, lang);
    if (f.type === "select") return refName(f.name, v);
    if (f.type === "enum") return tr(f.options?.find((o) => o.value === v)?.label ?? { en: String(v ?? ""), bn: String(v ?? "") }, lang);
    return (v as string | null) ?? "";
  };

  const pageHref = (p: number) => `/m/${res.key}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{tr(res.label, lang)}</h1>
        <form className="ml-auto flex gap-2" action={`/m/${res.key}`}>
          <input name="q" defaultValue={q} placeholder={t("search")} className="input w-56" />
          <button className="btn-outline">{t("search")}</button>
        </form>
        {canAdd && (
          <Link href={`/m/${res.key}/new`} className="btn-primary">
            + {t("add")}
          </Link>
        )}
      </div>

      <Flash ok={sp.ok === "saved" ? t("saved") : sp.ok === "deleted" ? t("deleted") : undefined} />

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              {cols.map((f) => (
                <th key={f.name} className={f.type === "money" ? "text-right" : ""}>
                  {tr(f.label, lang)}
                </th>
              ))}
              {(canEdit || canDel) && <th />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={cols.length + 2} className="py-8 text-center text-gray-500">
                  {t("noRows")}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={String(r.id)}>
                <td className="text-gray-400">{String(r.id)}</td>
                {cols.map((f) => (
                  <td key={f.name} className={f.type === "money" ? "text-right tabular-nums" : ""}>
                    {cell(f, r[f.name])}
                  </td>
                ))}
                {(canEdit || canDel) && (
                  <td className="text-right whitespace-nowrap">
                    {canEdit && (
                      <Link href={`/m/${res.key}/${r.id}`} className="text-brand hover:underline">
                        ✏️ {t("edit")}
                      </Link>
                    )}
                    {canDel && (
                      <form action={deleteResource.bind(null, res.key, Number(r.id))} className="ml-3 inline">
                        <ConfirmButton message={t("confirmDelete")} className="text-red-600 hover:underline">
                          🗑 {t("delete")}
                        </ConfirmButton>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-between">
        {page > 1 ? <Link className="btn-outline" href={pageHref(page - 1)}>← {t("prev")}</Link> : <span />}
        {hasNext && <Link className="btn-outline" href={pageHref(page + 1)}>{t("next")} →</Link>}
      </div>
    </div>
  );
}
