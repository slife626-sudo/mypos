"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { authors, items, publications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { parseResourceForm, pgErrorKind } from "@/lib/crud";
import { getResource } from "@/lib/resources";

export async function saveResource(key: string, id: number | null, formData: FormData) {
  const res = getResource(key);
  if (!res) redirect("/dashboard");
  await requirePerm(`${res.key}.${id ? "edit" : "create"}`);

  const back = id ? `/m/${res.key}/${id}` : `/m/${res.key}/new`;
  const parsed = parseResourceForm(res, formData);
  if ("error" in parsed) redirect(`${back}?err=${parsed.error.kind}&f=${parsed.error.field}`);

  const values = parsed.values;
  if (id && values.parentId === id) redirect(`${back}?err=selfParent`);

  let errKind: string | null = null;
  try {
    if (id) {
      await db
        .update(res.table)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(res.table.id, id));
    } else {
      await db.insert(res.table).values(values);
    }
  } catch (e) {
    errKind = pgErrorKind(e);
    if (!errKind) throw e;
  }
  if (errKind) redirect(`${back}?err=${errKind}`);

  revalidatePath(`/m/${res.key}`);
  redirect(`/m/${res.key}?ok=saved`);
}

export async function deleteResource(key: string, id: number) {
  const res = getResource(key);
  if (!res) redirect("/dashboard");
  await requirePerm(`${res.key}.delete`);

  if (res.noDeleteIf) {
    const [row] = await db.select().from(res.table).where(eq(res.table.id, id));
    if (row && row[res.noDeleteIf] != null) redirect(`/m/${res.key}/${id}?err=inUse`);
  }

  let errKind: string | null = null;
  try {
    await db.delete(res.table).where(eq(res.table.id, id));
  } catch (e) {
    // অন্য যেকোনো সমস্যাতেও অ্যাপ ভেঙে না পড়ে সুন্দর বার্তা
    errKind = pgErrorKind(e) ?? "deleteFailed";
    if (errKind === "deleteFailed") console.error("deleteResource", res.key, id, e);
  }
  if (errKind) redirect(`/m/${res.key}/${id}?err=${errKind}`);

  revalidatePath(`/m/${res.key}`);
  redirect(`/m/${res.key}?ok=deleted`);
}

/**
 * লেখক / প্রকাশনী মিলিয়ে দেওয়া (merge): এটার সব বই অন্যটার নামে চলে যায়, তারপর এটা মুছে যায়।
 * একই লেখক/প্রকাশনী দুই বানানে থাকলে কাজে লাগে।
 */
export async function mergeResource(key: string, id: number, fd: FormData) {
  if (key !== "authors" && key !== "publications") redirect(`/m/${key}/${id}`);
  // মেলালে এটা মুছে যায় — তাই ডিলিটের অনুমতি লাগে
  await requirePerm(`${key}.delete`);
  const target = Number(fd.get("target"));
  if (!Number.isInteger(target) || target <= 0 || target === id) redirect(`/m/${key}/${id}?err=mergeTarget`);
  const t = key === "authors" ? authors : publications;
  const [ok] = await db.select({ id: t.id }).from(t).where(eq(t.id, target));
  if (!ok) redirect(`/m/${key}/${id}?err=mergeTarget`);

  if (key === "authors") {
    await db.batch([
      db.update(items).set({ authorId: target }).where(eq(items.authorId, id)),
      db.update(items).set({ translatorId: target }).where(eq(items.translatorId, id)),
      db.update(items).set({ editorId: target }).where(eq(items.editorId, id)),
      db.delete(authors).where(eq(authors.id, id)),
    ]);
  } else {
    await db.batch([db.update(items).set({ publicationId: target }).where(eq(items.publicationId, id)), db.delete(publications).where(eq(publications.id, id))]);
  }
  revalidatePath(`/m/${key}`);
  revalidatePath("/items");
  redirect(`/m/${key}/${target}?ok=merged`);
}
