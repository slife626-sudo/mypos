import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Noto_Naskh_Arabic, Noto_Serif_Bengali } from "next/font/google";
import { catIndex, erpUrl, getSite, shopBase } from "@/lib/shop";
import { Footer, Header } from "./_c/Header";
import { MobileNav } from "./_c/MobileNav";
import "./shop.css";

const serif = Noto_Serif_Bengali({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--font-shop", display: "swap" });
// বিবরণে "আরবি" ফন্ট দেওয়া লেখার জন্য
const naskh = Noto_Naskh_Arabic({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-ar", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return {
    title: { default: site.name, template: `%s | ${site.name}` },
    description: site.tagline,
    robots: { index: true, follow: true },
    openGraph: { siteName: site.name, type: "website" },
    icons: site.logoUrl ? { icon: site.logoUrl, apple: site.logoUrl } : undefined,
    // মোবাইলে "হোম স্ক্রিনে যোগ করুন" দিলে অ্যাপের মতো খোলে
    manifest: `${await shopBase()}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: site.shortName || site.name, statusBarStyle: "default" },
  };
}

/** মোবাইল ব্রাউজারের উপরের বারের রং (কম্পিউটারে কোনো প্রভাব নেই) */
export async function generateViewport(): Promise<Viewport> {
  const site = await getSite();
  return { themeColor: site.primaryColor, width: "device-width", initialScale: 1, viewportFit: "cover" };
}

/** পাবলিক ওয়েবসাইট (দোকান) — ERP-র মেনু/লগইন ছাড়া আলাদা চেহারা */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [site, base, idx, erp] = await Promise.all([getSite(), shopBase(), catIndex(), erpUrl()]);
  const menu = idx.cats.filter((c) => c.inMenu);
  return (
    <div className={`shop ${serif.variable} ${naskh.variable}`} style={{ "--pr": site.primaryColor, "--ac": site.accentColor } as CSSProperties}>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" precedence="default" />
      <Header site={site} base={base} menu={menu} />
      <main>{children}</main>
      <Footer site={site} base={base} erp={erp} />
      <MobileNav base={base} whatsapp={site.whatsapp || ""} />
    </div>
  );
}
