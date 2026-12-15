"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { authors, items, publications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { isCatKind, toSlug, type CatKind } from "@/lib/catalog";
import { pgErrorKind } from "@/lib/crud";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
const url = (v: unknown) => {
  const x = s(v, 1000);
  return x && /^https?:\/\//i.test(x) ? x : null;
};

/** নতুন / এডিট — ফর্ম থেকে JSON payload */
export async function saveCat(kind: CatKind, id: number | null, _prev: State, fd: FormData): Promise<State> {
  if (!isCatKind(kind)) return { error: "?" };
  await requirePerm(`${kind}.${id ? "edit" : "create"}`);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const name = s(p.name, 200);
  if (!name) return { error: "নাম লিখুন" };
  const alt = String(p.altNames ?? "")
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
    .filter((x, i, a) => a.indexOf(x) === i)
    .slice(0, 30)
    .join("\n");
  const slug = toSlug(String(p.slug ?? "")) || null;
  const common = {
    name,
    nameBn: s(p.nameBn, 200),
    shortName: s(p.shortName, 120),
    slug,
    bio: s(p.bio, 100000),
    altNames: alt || null,
    isPopular: Boolean(p.isPopular),
    active: p.active !== false,
    updatedAt: new Date(),
  };
  let newId = id;
  try {
    if (kind === "authors") {
      const v = { ...common, photoUrl: url(p.img) };
      if (id) await db.update(authors).set(v).where(eq(authors.id, id));
      else [{ id: newId }] = await db.insert(authors).values(v).returning({ id: authors.id });
    } else {
      const v = { ...common, logoUrl: url(p.img), phone: s(p.phone, 50), email: s(p.email, 150), website: s(p.website, 200), address: s(p.address, 1000) };
      if (id) await db.update(publications).set(v).where(eq(publications.id, id));
      else [{ id: newId }] = await db.insert(publications).values(v).returning({ id: publications.id });
    }
  } catch (e) {
    if (pgErrorKind(e) === "duplicate") return { error: "এই slug আগে থেকেই আছে — অন্য একটা দিন" };
    throw e;
  }
  revalidatePath(`/catalog/${kind}`);
  redirect(`/catalog/${kind}/${newId}?ok=saved`);
}

/** কোনো বইয়ে ব্যবহার না হলে মুছে ফেলা */
export async function deleteCat(kind: CatKind, id: number) {
  if (!isCatKind(kind)) redirect("/dashboard");
  await requirePerm(`${kind}.delete`);
  try {
    if (kind === "authors") await db.delete(authors).where(eq(authors.id, id));
    else await db.delete(publications).where(eq(publications.id, id));
  } catch (e) {
    console.error("deleteCat", kind, id, e);
    redirect(`/catalog/${kind}/${id}?err=inUse`);
  }
  revalidatePath(`/catalog/${kind}`);
  redirect(`/catalog/${kind}?ok=deleted`);
}

/** মিলিয়ে দেওয়া: এর সব বই target-এর নামে, বিকল্প বানান হিসেবে এই নামটা target-এ যোগ, তারপর এটা মুছে যায় */
export async function mergeCat(kind: CatKind, id: number, fd: FormData) {
  if (!isCatKind(kind)) redirect("/dashboard");
  await requirePerm(`${kind}.delete`); // মেলালে এটা মুছে যায়
  const target = Number(fd.get("target"));
  if (!Number.isInteger(target) || target <= 0 || target === id) redirect(`/catalog/${kind}/${id}?err=mergeTarget`);
  const T = kind === "authors" ? authors : publications;
  const [src] = await db.select({ name: T.name, nameBn: T.nameBn, alt: T.altNames }).from(T).where(eq(T.id, id));
  const [dst] = await db.select({ alt: T.altNames, name: T.name, nameBn: T.nameBn }).from(T).where(eq(T.id, target));
  if (!src || !dst) redirect(`/catalog/${kind}/${id}?err=mergeTarget`);
  const keep = new Set([dst.name, dst.nameBn].filter(Boolean));
  const alts = [...(dst.alt ?? "").split("\n"), src.name, src.nameBn ?? "", ...(src.alt ?? "").split("\n")]
    .map((x) => x.trim())
    .filter((x) => x && !keep.has(x))
    .filter((x, i, a) => a.indexOf(x) === i)
    .slice(0, 30)
    .join("\n");

  if (kind === "authors") {
    await db.batch([
      db.update(items).set({ authorId: target }).where(eq(items.authorId, id)),
      db.update(items).set({ translatorId: target }).where(eq(items.translatorId, id)),
      db.update(items).set({ editorId: target }).where(eq(items.editorId, id)),
      db.update(authors).set({ altNames: alts || null, updatedAt: new Date() }).where(eq(authors.id, target)),
      db.delete(authors).where(eq(authors.id, id)),
    ]);
  } else {
    await db.batch([
      db.update(items).set({ publicationId: target }).where(eq(items.publicationId, id)),
      db.update(publications).set({ altNames: alts || null, updatedAt: new Date() }).where(eq(publications.id, target)),
      db.delete(publications).where(eq(publications.id, id)),
    ]);
  }
  revalidatePath(`/catalog/${kind}`);
  revalidatePath("/items");
  redirect(`/catalog/${kind}/${target}?ok=merged`);
}
