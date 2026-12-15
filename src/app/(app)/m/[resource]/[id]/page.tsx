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
import { deleteResource, mergeResource, saveResource } from "../actions";
import { usageOf } from "@/lib/usage";
import { MergeForm } from "./MergeForm";
import { sql } from "drizzle-orm";

export default async function EditResource({
  params,
  searchParams,
}: {
  params: Promise<{ resource: string; id: string }>;
  searchParams: Promise<{ err?: string; f?: string; ok?: string }>;
}) {
  const p = await params;
  const res = getResource(p.resource);
  const id = Number(p.id);
  if (!res || !Number.isInteger(id) || id <= 0) notFound();
  if (res.key === "authors" || res.key === "publications") redirect(`/catalog/${res.key}/${id}`);
  if (res.key === "items") redirect(`/items/${id}`);
  if (res.key === "item-categories") redirect(`/categories/${id}`);
  if ((res.key === "customers" || res.key === "suppliers") && !(await searchParams).err) redirect(`/contacts/edit?${res.key === "customers" ? "c" : "s"}=${id}`);
  const me = await requirePerm(`${res.key}.edit`);
  const canDel = me.perms.has(`${res.key}.delete`);
  const { lang, t } = await getT();
  const sp = await searchParams;

  const [row] = await db.select().from(res.table).where(eq(res.table.id, id));
  if (!row) notFound();
  const bn = lang === "bn";
  const usage = await usageOf(res.key, id);
  const canMerge = canDel && (["authors", "publications"] as string[]).includes(res.key);
  const others = canMerge
    ? (
        (await db.execute(sql`select id, case when name_bn is not null and name_bn <> '' and name_bn <> name then name_bn || ' (' || name || ')' else name end as name
                               from ${res.table} where id <> ${id} order by name`)).rows as { id: number; name: string }[]
      ).map((o) => ({ id: Number(o.id), name: String(o.name) }))
    : [];
  const rowName = String((row as Record<string, unknown>).nameBn || (row as Record<string, unknown>).name || `#${id}`);
  const hasActive = res.fields.some((f) => f.name === "active");

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold">
          {tr(res.label, lang)} — {t("edit")} #{id}
        </h1>
        {canDel && usage.length === 0 && (
          <form action={deleteResource.bind(null, res.key, id)} className="ml-auto">
            <ConfirmButton message={t("confirmDelete")}>🗑 {t("delete")}</ConfirmButton>
          </form>
        )}
      </div>
      <Flash
        ok={sp.ok === "merged" ? (bn ? "মিলিয়ে দেওয়া হয়েছে — আগেরটার সব বই এখন এটার নামে" : "Merged") : undefined}
        err={sp.err === "inUse" && usage.length > 0 ? undefined : sp.err === "inUse" ? (bn ? "এটা অন্য কোথাও ব্যবহার হচ্ছে, তাই মোছা যায়নি। মোছার বদলে Active টিক তুলে দিয়ে সেভ করুন।" : "In use elsewhere — untick Active instead.") : sp.err === "deleteFailed" ? (bn ? "মোছা যায়নি। এটা সম্ভবত কোনো লেনদেনে ব্যবহার হয়েছে — মোছার বদলে Active টিক তুলে দিয়ে সেভ করুন।" : "Couldn't delete — untick Active instead.") : sp.err === "mergeTarget" ? (bn ? "কোনটার সাথে মেলাবেন সেটা বাছুন" : "Pick a target") : errorText(sp.err, sp.f, res, lang, t)}
      />
      {usage.length > 0 && (
        <div className={`rounded-xl border p-4 text-sm ${sp.err === "inUse" ? "border-red-300 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <div className="font-semibold text-gray-900">
            {sp.err === "inUse" ? "⚠ " : "ℹ "}
            {bn ? "এটা ব্যবহার হচ্ছে — তাই সরাসরি মুছে ফেলা যাবে না (মুছলে পুরনো হিসাব ও বইয়ের তথ্য ভেঙে যাবে)" : "In use — can't be deleted directly"}
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            {usage.map((u) => (
              <span key={u.en} className="rounded-full border border-gray-300 bg-white px-2.5 py-0.5 text-xs">
                {bn ? u.bn : u.en}: <b>{u.n.toLocaleString("en-IN")}</b>
              </span>
            ))}
          </div>
          {canMerge ? (
            <div className="mt-3 space-y-2">
              <p className="text-gray-700">
                {bn
                  ? "একই নাম দুই বানানে থাকলে: সঠিকটা বাছুন — এর সব বই সেটার নামে চলে যাবে, তারপর এটা মুছে যাবে।"
                  : "Duplicate spelling? Merge into the correct one — books move there, then this is deleted."}
              </p>
              <MergeForm action={mergeResource.bind(null, res.key, id)} options={others} lang={lang} name={rowName} />
              {hasActive && <p className="text-xs text-gray-500">{bn ? "অথবা নিচের ফর্মে Active টিক তুলে দিন — নতুন বইয়ে আর বাছাই করা যাবে না।" : "Or untick Active below."}</p>}
            </div>
          ) : (
            hasActive && (
              <p className="mt-2 text-gray-700">
                {bn
                  ? "মোছার বদলে নিচের ফর্মে \"Active\" টিক তুলে দিয়ে সেভ করুন — সব তালিকা ও বাছাই থেকে সরে যাবে, কিন্তু পুরনো হিসাব ঠিক থাকবে।"
                  : "Instead, untick Active below and save — it disappears from lists while history stays intact."}
              </p>
            )
          )}
        </div>
      )}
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
