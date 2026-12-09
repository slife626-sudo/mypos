import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Noto_Serif_Bengali } from "next/font/google";
import { catIndex, getSite, shopBase } from "@/lib/shop";
import { Footer, Header } from "./_c/Header";
import "./shop.css";

const serif = Noto_Serif_Bengali({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--font-shop", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return {
    title: { default: site.name, template: `%s | ${site.name}` },
    description: site.tagline,
    robots: { index: true, follow: true },
    openGraph: { siteName: site.name, type: "website" },
    icons: site.logoUrl ? { icon: site.logoUrl } : undefined,
  };
}

/** পাবলিক ওয়েবসাইট (দোকান) — ERP-র মেনু/লগইন ছাড়া আলাদা চেহারা */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [site, base, idx] = await Promise.all([getSite(), shopBase(), catIndex()]);
  const menu = idx.cats.filter((c) => c.inMenu);
  return (
    <div className={`shop ${serif.variable}`} style={{ "--pr": site.primaryColor, "--ac": site.accentColor } as CSSProperties}>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" precedence="default" />
      <Header site={site} base={base} menu={menu} />
      <main>{children}</main>
      <Footer site={site} base={base} />
    </div>
  );
}
