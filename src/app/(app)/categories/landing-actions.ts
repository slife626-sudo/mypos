"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { catSlug } from "@/lib/categories";
import { isMissingTable, landingData, savedLayouts, type SavedLayout } from "@/lib/landing";
import { PAGE_TEMPLATES, type Seed } from "@/lib/landing-presets";
import { cleanDoc, cloneDoc, LIMITS, newDoc, type LpData, type LpDoc } from "@/lib/landing-shared";
import { webItems } from "@/lib/web-catalog";

const ADD = "item-categories.create";
const EDIT = "item-categories.edit";
const DEL = "item-categories.delete";
const txt = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
function bust() {
  revalidatePath("/categories/landing");
  revalidateTag("shop-landing");
}
/** স্লাগটা খালি আছে কি না; ব্যস্ত হলে -2, -3 … */
async function freeSlug(want: string): Promise<string> {
  const base = (catSlug(want) || `page-${Date.now().toString(36)}`).slice(0, 110);
  const r = await db.execute(sql`select slug from web_landing_pages where slug = ${base} or slug like ${base + "-%"}`);
  const used = new Set((r.rows as { slug: string }[]).map((x) => x.slug));
  for (let i = 1; ; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    if (!used.has(s)) return s;
  }
}
async function insertPage(title: string, slug: string, doc: LpDoc): Promise<number> {
  const r = await db.execute(sql`insert into web_landing_pages (title, slug, draft) values (${title}, ${slug}, ${JSON.stringify(doc)}::jsonb) returning id`);
  return Number((r.rows[0] as { id: number }).id);
}

type State = { error?: string } | null;
/** নতুন পেইজ: টেমপ্লেট (বা নিজের রাখা লেআউট) আর বই বসিয়ে, তারপর সোজা বিল্ডারে */
export async function createLanding(_prev: State, fd: FormData): Promise<State> {
  const user = await requirePerm(ADD);
  const title = txt(fd.get("title"), 150);
  if (!title) return { error: "পেইজের নাম লিখুন" };
  const tpl = String(fd.get("tpl") ?? "blank");
  const item = Number(fd.get("item")) || 0;
  let doc: LpDoc;
  let pid: number;
  try {
    if (tpl.startsWith("my-")) {
      const mine = (await savedLayouts()).find((x) => x.id === Number(tpl.slice(3)));
      if (!mine) return { error: "এই লেআউটটা আর নেই" };
      doc = cloneDoc(mine.doc);
    } else {
      let seed: Seed = null;
      if (item) {
        const d = newDoc();
        d.opts = { ...d.opts, bar: true, bar_act: "buy", bar_item: item };
        seed = (await landingData(d)).products[item] ?? null;
      }
      doc = (PAGE_TEMPLATES.find((t) => t.key === tpl) ?? PAGE_TEMPLATES[0]).make(seed);
      if (seed?.image) doc.opts.seoImg = seed.image;
    }
    pid = await insertPage(title, await freeSlug(String(fd.get("slug") || title)), cleanDoc(doc));
  } catch (e) {
    if (isMissingTable(e)) return { error: "আগে Neon-এ sql/landing-pages.sql চালান" };
    throw e;
  }
  bust();
  // এডিটের অনুমতি না থাকলে বিল্ডার খুলবে না — তালিকায়
  redirect(user.perms.has(EDIT) ? `/categories/landing/${pid}` : "/categories/landing");
}

export type SaveResult = { ok: true; rev: number; slug: string; doc: LpDoc } | { ok: false; error: string; conflict?: boolean };
/** বিল্ডারের সেভ; publish হলে ওয়েবসাইটের কপিও বদলায় */
export async function saveLanding(id: number, p: { title: string; slug: string; doc: string; rev: number }, publish: boolean, force = false): Promise<SaveResult> {
  await requirePerm(EDIT);
  const title = txt(p.title, 150);
  if (!title) return { ok: false, error: "পেইজের নাম লিখুন" };
  const slug = catSlug(String(p.slug)).slice(0, 120);
  if (!slug) return { ok: false, error: "লিংকের নাম ইংরেজিতে লিখুন (যেমন: eid-offer)" };
  if (p.doc.length > LIMITS.bytes) return { ok: false, error: "পেইজটা অনেক বড় হয়ে গেছে — কিছু সেকশন আলাদা পেইজে নিন" };
  let doc: LpDoc;
  try {
    doc = cleanDoc(JSON.parse(p.doc));
  } catch {
    return { ok: false, error: "পেইজের তথ্য পড়া যায়নি" };
  }
  const dup = await db.execute(sql`select 1 from web_landing_pages where slug = ${slug} and id <> ${id} limit 1`);
  if (dup.rows.length) return { ok: false, error: `"${slug}" লিংকটা অন্য পেইজে আছে — অন্য নাম দিন` };
  const js = JSON.stringify(doc);
  const r = await db.execute(sql`
    update web_landing_pages set title = ${title}, slug = ${slug}, draft = ${js}::jsonb, rev = rev + 1, updated_at = now()
      ${publish ? sql`, live = ${js}::jsonb, published_at = now(), active = true` : sql``}
    where id = ${id} ${force ? sql`` : sql`and rev = ${Number(p.rev) || 0}`} returning rev`);
  const rev = Number((r.rows[0] as { rev: number } | undefined)?.rev);
  if (!rev) {
    const ex = await db.execute(sql`select 1 from web_landing_pages where id = ${id}`);
    return ex.rows.length ? { ok: false, conflict: true, error: "এই পেইজটা অন্য জায়গা থেকে বদলানো হয়েছে" } : { ok: false, error: "পেইজটা আর নেই" };
  }
  bust();
  return { ok: true, rev, slug, doc };
}

/** বিল্ডারের ক্যানভাসে এখনকার দাম, ছবি, রিভিউ */
export async function loadLandingData(doc: string): Promise<LpData> {
  await requirePerm("item-categories.view");
  return landingData(cleanDoc(JSON.parse(doc.slice(0, LIMITS.bytes))));
}

export type ItemHit = { id: number; name: string; image: string | null; price: number; who: string; ok: boolean };
/** বই খোঁজা (শুধু ওয়েবসাইটে দেখায় এমন), অথবা id ধরে নাম-ছবি */
export async function findLandingItems(q: string, ids: number[] = []): Promise<ItemHit[]> {
  await requirePerm("item-categories.view");
  if (!ids.length && !q.trim()) return [];
  const r = await webItems(ids.length ? { source: "all", onlyIds: ids, limit: 100 } : { source: "all", q: q.slice(0, 100), limit: 20, sortBy: "bestseller" });
  return r.items.map((b) => ({ id: b.id, name: b.nameBn || b.name, image: b.image, price: b.price, who: [b.author, b.publisher].filter(Boolean).join(" · "), ok: b.inStock || b.preorder }));
}

export async function toggleLanding(id: number, active: boolean) {
  await requirePerm(EDIT);
  await db.execute(sql`update web_landing_pages set active = ${active}, updated_at = now() where id = ${id}`);
  bust();
}
export async function duplicateLanding(id: number) {
  await requirePerm(ADD);
  const r = await db.execute(sql`select title, slug, draft from web_landing_pages where id = ${id}`);
  const x = r.rows[0] as { title: string; slug: string; draft: unknown } | undefined;
  if (!x) return;
  await insertPage(`${x.title} (কপি)`.slice(0, 150), await freeSlug(`${x.slug}-copy`), cloneDoc(cleanDoc(x.draft)));
  bust();
}
export async function deleteLanding(id: number) {
  await requirePerm(DEL);
  await db.execute(sql`delete from web_landing_pages where id = ${id}`);
  bust();
}

/** "আমার লেআউট"-এ রাখা: একটা সেকশন অথবা পুরো পেইজ */
export async function saveLayout(name: string, kind: "section" | "page", doc: string): Promise<{ layout?: SavedLayout; error?: string }> {
  await requirePerm(EDIT);
  const nm = txt(name, 120);
  if (!nm) return { error: "লেআউটের নাম লিখুন" };
  if (doc.length > LIMITS.bytes) return { error: "লেআউটটা অনেক বড়" };
  const d = cleanDoc(JSON.parse(doc));
  const k = kind === "page" ? "page" : "section";
  const r = await db.execute(sql`insert into web_landing_layouts (name, kind, data) values (${nm}, ${k}, ${JSON.stringify(d)}::jsonb) returning id`);
  return { layout: { id: Number((r.rows[0] as { id: number }).id), name: nm, kind: k, doc: d } };
}
export async function deleteLayout(id: number) {
  await requirePerm(DEL);
  await db.execute(sql`delete from web_landing_layouts where id = ${id}`);
  revalidatePath("/categories/landing/new");
}
