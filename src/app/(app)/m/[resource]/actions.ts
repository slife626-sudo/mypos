"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { parseResourceForm, pgErrorKind } from "@/lib/crud";
import { getResource } from "@/lib/resources";

export async function saveResource(key: string, id: number | null, formData: FormData) {
  const res = getResource(key);
  if (!res) redirect("/dashboard");
  await requirePerm(`${res.key}.edit`);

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
  await requirePerm(`${res.key}.edit`);

  if (res.noDeleteIf) {
    const [row] = await db.select().from(res.table).where(eq(res.table.id, id));
    if (row && row[res.noDeleteIf] != null) redirect(`/m/${res.key}/${id}?err=inUse`);
  }

  let errKind: string | null = null;
  try {
    await db.delete(res.table).where(eq(res.table.id, id));
  } catch (e) {
    errKind = pgErrorKind(e);
    if (!errKind) throw e;
  }
  if (errKind) redirect(`/m/${res.key}/${id}?err=${errKind}`);

  revalidatePath(`/m/${res.key}`);
  redirect(`/m/${res.key}?ok=deleted`);
}
