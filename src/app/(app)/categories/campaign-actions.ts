"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { catSlug } from "@/lib/categories";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
const url = (v: unknown) => {
  const x = s(v, 1000);
  return x && /^https?:\/\//i.test(x) ? x : null;
};
/** datetime-local (ঢাকার সময়) — "2026-12-20T23:59" */
const dt = (v: unknown) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const KINDS = ["discount", "flash", "freeship"];
const SCOPES = ["items", "category", "publisher", "author", "all"];
const pct = (v: unknown) => Math.max(0, Math.min(90, Math.round((Number(String(v ?? "").replace(/[^\d.]/g, "")) || 0) * 100) / 100));

function bust() {
  revalidatePath("/categories/campaigns");
  revalidateTag("shop-home");
  revalidateTag("shop-catalog");
}

/** ক্যাম্পেইন সেভ: তথ্য, বই (কোড | %), হোমপেইজের সারি */
export async function saveCampaign(id: number | null, _prev: State, fd: FormData): Promise<State> {
  await requirePerm(`item-categories.${id ? "edit" : "create"}`);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const title = s(p.title, 150);
  if (!title) return { error: "ক্যাম্পেইনের নাম লিখুন" };
  const slug = catSlug(String(p.slug || "")) || `offer-${Date.now().toString(36)}`;
  const kind = KINDS.includes(String(p.kind)) ? String(p.kind) : "discount";
  const scope = SCOPES.includes(String(p.scope)) ? String(p.scope) : "items";
  const scopeId = Number(p.scopeId) || null;
  if (["category", "publisher", "author"].includes(scope) && !scopeId) return { error: "কোন ক্যাটাগরি / প্রকাশনী / লেখকের বই, বাছুন" };
  const disc = pct(p.discountPct);
  const startsAt = dt(p.startsAt);
  const endsAt = dt(p.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) return { error: "শেষের সময় শুরুর পরে হতে হবে" };
  const color = /^#[0-9a-f]{6}$/i.test(String(p.color ?? "")) ? String(p.color) : "#dc3545";

  // বই: প্রতি লাইনে "কোড" বা "কোড | ছাড়%"
  const rows = String(p.codes ?? "")
    .split("\n")
    .map((ln) => ln.split("|").map((x) => x.trim()))
    .filter(([c]) => c)
    .slice(0, 500);
  const codes = [...new Set(rows.map(([c]) => c))];
  let lines: { itemId: number; pct: number | null }[] = [];
  if (codes.length) {
    const r = await db.execute(sql`
      select distinct on (c.code) c.code, i.id from (values ${sql.join(codes.map((c) => sql`(${c}::text)`), sql`, `)}) as c(code)
      join items i on i.sku = c.code or i.barcode = c.code or i.legacy_code = c.code
         or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = c.code)
      order by c.code, i.id`);
    const by = new Map((r.rows as { code: string; id: number }[]).map((x) => [x.code, Number(x.id)]));
    const miss = codes.filter((c) => !by.has(c));
    if (miss.length) return { error: `এই কোডগুলো পাওয়া যায়নি: ${miss.slice(0, 10).join(", ")}` };
    const seen = new Set<number>();
    for (const [c, d] of rows) {
      const itemId = by.get(c)!;
      if (seen.has(itemId)) continue;
      seen.add(itemId);
      lines.push({ itemId, pct: d ? pct(d) : null });
    }
  }
  if (scope === "items" && !lines.length) return { error: "ক্যাম্পেইনে অন্তত একটা বইয়ের কোড দিন (বা উপরে ক্যাটাগরি/প্রকাশনী/লেখক বাছুন)" };
  if (kind !== "freeship" && !disc && !lines.some((l) => l.pct)) return { error: "ছাড় কত % দেবেন লিখুন (ফ্রি শিপিং ছাড়া)" };
  if (scope === "all") lines = [];

  const dup = await db.execute(sql`select 1 from web_campaigns where slug = ${slug} ${id ? sql`and id <> ${id}` : sql``} limit 1`);
  if (dup.rows.length) return { error: `"${slug}" স্লাগটা অন্য ক্যাম্পেইনে আছে` };

  const vals = sql`${title}, ${slug}, ${kind}, ${s(p.subtitle, 300)}, ${s(p.description, 5000)}, ${url(p.imageUrl)}, ${url(p.bannerUrl)}, ${color}, ${s(p.badge, 40)},
    ${disc}, ${scope}, ${scope === "items" || scope === "all" ? null : scopeId},
    ${startsAt}::timestamp at time zone 'Asia/Dhaka', ${endsAt}::timestamp at time zone 'Asia/Dhaka', ${p.active !== false}`;
  let cid = id;
  if (id) {
    await db.execute(sql`update web_campaigns set (title, slug, kind, subtitle, description, image_url, banner_url, color, badge, discount_pct, scope, scope_id, starts_at, ends_at, active, updated_at)
      = (${vals}, now()) where id = ${id}`);
  } else {
    const r = await db.execute(sql`insert into web_campaigns (title, slug, kind, subtitle, description, image_url, banner_url, color, badge, discount_pct, scope, scope_id, starts_at, ends_at, active, sort_order)
      values (${vals}, (select coalesce(max(sort_order), 0) + 10 from web_campaigns)) returning id`);
    cid = Number((r.rows[0] as { id: number }).id);
  }
  await db.execute(sql`delete from web_campaign_items where campaign_id = ${cid}`);
  if (lines.length)
    await db.execute(sql`insert into web_campaign_items (campaign_id, item_id, discount_pct, sort_order) values
      ${sql.join(lines.map((l, k) => sql`(${cid}, ${l.itemId}, ${l.pct}, ${(k + 1) * 10})`), sql`, `)}`);

  // হোমপেইজে সারি: "ওয়েবসাইট সেকশন"-এ উৎস = ক্যাম্পেইন (ক্রম সেখান থেকে বদলানো যায়)
  const sec = await db.execute(sql`select id from web_sections where source = 'campaign' and (settings ->> 'campaignId')::int = ${cid} limit 1`);
  const secId = (sec.rows[0] as { id: number } | undefined)?.id;
  if (p.showHome && !secId) {
    await db.execute(sql`insert into web_sections (title_bn, title_en, slug, placement, source, sort_by, item_limit, layout, sort_order, settings, active)
      values (${title}, ${title}, ${"camp-" + slug}, 'home', 'campaign', 'manual', 20, 'carousel', 5, ${JSON.stringify({ campaignId: cid })}::jsonb, true)
      on conflict (slug) do update set source = 'campaign', settings = excluded.settings, active = true`);
  } else if (p.showHome && secId) {
    await db.execute(sql`update web_sections set title_bn = ${title}, active = true where id = ${secId}`);
  } else if (!p.showHome && secId) {
    await db.execute(sql`delete from web_sections where id = ${secId}`);
  }
  bust();
  redirect("/categories/campaigns?ok=saved");
}

export async function deleteCampaign(id: number) {
  await requirePerm("item-categories.delete");
  await db.execute(sql`delete from web_sections where source = 'campaign' and (settings ->> 'campaignId')::int = ${id}`);
  await db.execute(sql`delete from web_campaigns where id = ${id}`);
  bust();
  redirect("/categories/campaigns?ok=deleted");
}

export async function toggleCampaign(id: number, active: boolean) {
  await requirePerm("item-categories.edit");
  await db.execute(sql`update web_campaigns set active = ${active}, updated_at = now() where id = ${id}`);
  bust();
}

export async function moveCampaign(id: number, dir: "up" | "down") {
  await requirePerm("item-categories.edit");
  const r = await db.execute(sql`select id from web_campaigns order by sort_order, id`);
  const ids = (r.rows as { id: number }[]).map((x) => Number(x.id));
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await db.execute(sql`update web_campaigns w set sort_order = x.n from (values ${sql.join(ids.map((x, k) => sql`(${x}::int, ${(k + 1) * 10}::int)`), sql`, `)}) as x(id, n) where w.id = x.id`);
  bust();
}
