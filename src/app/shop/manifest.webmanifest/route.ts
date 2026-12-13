import { getSite, shopBase } from "@/lib/shop";

/** ওয়েব-অ্যাপ ম্যানিফেস্ট — মোবাইলে "হোম স্ক্রিনে যোগ করুন" দিলে ব্রাউজারের বার ছাড়া অ্যাপের মতো খোলে */
export async function GET() {
  const [site, base] = await Promise.all([getSite(), shopBase()]);
  const start = base || "/";
  const icons = site.logoUrl
    ? [
        { src: site.logoUrl, sizes: "192x192", purpose: "any" },
        { src: site.logoUrl, sizes: "512x512", purpose: "any" },
      ]
    : [];
  return new Response(
    JSON.stringify({
      name: site.name,
      short_name: site.shortName || site.name,
      description: site.tagline,
      lang: "bn",
      start_url: start,
      scope: start,
      display: "standalone",
      orientation: "portrait",
      background_color: "#ffffff",
      theme_color: site.primaryColor,
      icons,
    }),
    { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" } },
  );
}
