"use server";

import { eq } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { webBanners } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { asBatch } from "@/lib/doc-actions";
import { BANNER_PLACEMENTS } from "@/lib/web-sections-shared";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const url = (v: unknown, max: number) => {
  const x = s(v, max);
  return x && /^(https?:\/\/|\/)/i.test(x) ? x : null;
};

/** ব্যানার সেভ — হোমপেইজের স্লাইডার বা কোনো ক্যাটাগরি পাতার উপরে */
export async function saveBanner(id: number | null, _prev: State, fd: FormData): Promise<State> {
  await requirePerm(`item-categories.${id ? "edit" : "create"}`);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const titleBn = s(p.titleBn, 200);
  if (!titleBn) return { error: "ব্যানারের শিরোনাম লিখুন (ছবিতে লেখা থাকলেও — এটা সার্চ/স্ক্রিন রিডারের জন্য লাগে)" };
  const placement = BANNER_PLACEMENTS.some((x) => x.v === p.placement) ? String(p.placement) : "home";
  const categoryId = Number(p.categoryId) || null;
  if (placement === "category" && !categoryId) return { error: "কোন ক্যাটাগরি পাতায় দেখাবে, বাছুন" };
  const linkRaw = s(p.linkUrl, 500);
  if (linkRaw && !/^(https?:\/\/|\/)/i.test(linkRaw)) return { error: "লিংক / দিয়ে (যেমন /category/salat) বা https:// দিয়ে শুরু হতে হবে" };
  const startsOn = date(p.startsOn);
  const endsOn = date(p.endsOn);
  if (startsOn && endsOn && endsOn < startsOn) return { error: "শেষ তারিখ শুরুর আগে হতে পারে না" };
  const v = {
    titleBn,
    subtitle: s(p.subtitle, 300),
    tag: s(p.tag, 60),
    imageUrl: url(p.imageUrl, 1000),
    mobileImageUrl: url(p.mobileImageUrl, 1000),
    linkUrl: linkRaw,
    buttonText: s(p.buttonText, 60),
    bgColor: /^#[0-9a-f]{3,8}$/i.test(String(p.bgColor ?? "")) ? String(p.bgColor) : null,
    placement,
    categoryId: placement === "category" ? categoryId : null,
    startsOn,
    endsOn,
    active: p.active !== false,
    updatedAt: new Date(),
  };
  if (id) await db.update(webBanners).set(v).where(eq(webBanners.id, id));
  else {
    const all = await db.select({ o: webBanners.sortOrder }).from(webBanners);
    await db.insert(webBanners).values({ ...v, sortOrder: Math.max(0, ...all.map((x) => x.o)) + 10 });
  }
  revalidatePath("/categories/banners");
  revalidateTag("shop-home");
  redirect("/categories/banners?ok=saved");
}

export async function deleteBanner(id: number) {
  await requirePerm("item-categories.delete");
  await db.delete(webBanners).where(eq(webBanners.id, id));
  revalidatePath("/categories/banners");
  revalidateTag("shop-home");
  redirect("/categories/banners?ok=deleted");
}

/** একই জায়গার (হোম / একই ক্যাটাগরি) ব্যানারের মধ্যে উপরে-নিচে */
export async function moveBanner(id: number, dir: "up" | "down") {
  await requirePerm("item-categories.edit");
  const all = await db
    .select({ id: webBanners.id, placement: webBanners.placement, categoryId: webBanners.categoryId })
    .from(webBanners)
    .orderBy(webBanners.sortOrder, webBanners.id);
  const me = all.find((x) => x.id === id);
  if (!me) return;
  const sibs = all.filter((x) => x.placement === me.placement && x.categoryId === me.categoryId);
  const i = sibs.findIndex((x) => x.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  await db.batch(asBatch(sibs.map((x, k) => db.update(webBanners).set({ sortOrder: (k + 1) * 10 }).where(eq(webBanners.id, x.id)))));
  revalidatePath("/categories/banners");
  revalidateTag("shop-home");
}

export async function toggleBanner(id: number, active: boolean) {
  await requirePerm("item-categories.edit");
  await db.update(webBanners).set({ active, updatedAt: new Date() }).where(eq(webBanners.id, id));
  revalidatePath("/categories/banners");
  revalidateTag("shop-home");
}
