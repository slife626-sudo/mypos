"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { pixelId } from "@/lib/landing-shared";
import { DEFAULT_SITE, type SitePage, type SiteSettings } from "@/lib/shop";

type State = { error?: string } | null;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const color = (v: unknown, d: string) => (/^#[0-9a-f]{6}$/i.test(String(v ?? "")) ? String(v) : d);
const link = (v: string) => /^(https?:\/\/|\/|mailto:|tel:)/i.test(v);

/** ওয়েবসাইটের সেটিং ও লেখার পাতা সেভ */
export async function saveSite(_prev: State, fd: FormData): Promise<State> {
  await requirePerm("item-categories.edit");
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি" };
  }
  const name = s(p.name, 120);
  if (!name) return { error: "সাইটের নাম লিখুন" };
  const footerLinks = String(p.footerLinksText ?? "")
    .split("\n")
    .map((ln) => ln.split("|").map((x) => x.trim()))
    .filter(([a, b]) => a && b)
    .slice(0, 12)
    .map(([label, url]) => ({ label: label.slice(0, 60), url: url.slice(0, 300) }));
  const bad = footerLinks.find((l) => !link(l.url));
  if (bad) return { error: `"${bad.label}" — লিংক / বা https:// দিয়ে শুরু হতে হবে` };
  for (const k of ["facebook", "youtube", "logoUrl"] as const) {
    const v = s(p[k], 500);
    if (v && !/^https?:\/\//i.test(v)) return { error: `${k === "logoUrl" ? "লোগো" : k} লিংক https:// দিয়ে শুরু হতে হবে` };
  }
  const shipZones = String(p.shipZonesText ?? "")
    .split("\n")
    .map((ln) => ln.split("|").map((x) => x.trim()))
    .filter(([a]) => a)
    .slice(0, 12)
    .map(([n, c]) => ({ name: n.slice(0, 80), charge: Math.max(0, Math.round(Number(String(c ?? "").replace(/[^\d.]/g, "")) || 0)) }));
  if (!shipZones.length) return { error: "অন্তত একটা ডেলিভারি এলাকা লিখুন (যেমন: রাজশাহী সিটির ভেতরে | 60)" };
  const fbPixel = pixelId(p.fbPixel);
  if (fbPixel === null) return { error: "Facebook Pixel ID শুধু সংখ্যা হবে (সাধারণত ১৫-১৬ অঙ্ক) — পুরো কোড নয়" };
  const site: SiteSettings = {
    name,
    shortName: s(p.shortName, 60) || name,
    tagline: s(p.tagline, 200),
    hotline: s(p.hotline, 40),
    whatsapp: s(p.whatsapp, 20).replace(/[^\d]/g, ""),
    email: s(p.email, 120),
    address: s(p.address, 300),
    logoUrl: s(p.logoUrl, 500),
    facebook: s(p.facebook, 300),
    youtube: s(p.youtube, 300),
    footerAbout: s(p.footerAbout, 600),
    primaryColor: color(p.primaryColor, DEFAULT_SITE.primaryColor),
    accentColor: color(p.accentColor, DEFAULT_SITE.accentColor),
    freeShipNote: s(p.freeShipNote, 200),
    footerLinks,
    shipZones,
    freeShipOver: Math.max(0, Math.round(Number(p.freeShipOver) || 0)),
    bkash: s(p.bkash, 40),
    orderNote: s(p.orderNote, 500),
    productTrust: (Array.isArray(p.productTrust) ? (p.productTrust as Record<string, unknown>[]) : [])
      .slice(0, 3)
      .map((x) => ({ icon: String(x?.icon ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 40) || "check2-circle", top: s(x?.top, 60), title: s(x?.title, 60) }))
      .filter((x) => x.title),
    fbPixel,
  };
  const pagesIn = Array.isArray(p.pages) ? (p.pages as Record<string, unknown>[]) : [];
  const pages: SitePage[] = [];
  for (const x of pagesIn.slice(0, 30)) {
    const slug = s(x.slug, 60)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const title = s(x.title, 120);
    if (!slug && !title) continue;
    if (!slug || !title) return { error: "প্রতিটা পাতার শিরোনাম আর স্লাগ (ইংরেজিতে) দুটোই লাগবে" };
    if (pages.some((y) => y.slug === slug)) return { error: `"${slug}" স্লাগ দুইবার আছে` };
    pages.push({ slug, title, body: s(x.body, 20000) });
  }
  await db.execute(sql`
    insert into site_settings (key, value, updated_at) values ('site', ${JSON.stringify(site)}::jsonb, now()), ('pages', ${JSON.stringify(pages)}::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`);
  revalidateTag("shop-site");
  revalidatePath("/categories/site");
  redirect("/categories/site?ok=saved");
}
