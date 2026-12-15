import Link from "next/link";

/** ক্যাটাগরি অংশের ট্যাব: গাছ · ফিল্ড সেটআপ · ওয়েবসাইট সেকশন · ব্যানার · ল্যান্ডিং পেইজ */
export function CatTabs({ active }: { active: "tree" | "fields" | "sections" | "banners" | "campaigns" | "landing" | "reviews" | "site" }) {
  const T: [typeof active, string, string][] = [
    ["tree", "/categories", "🌳 ক্যাটাগরি"],
    ["fields", "/categories/fields", "🧩 পণ্যের ফিল্ড সেটআপ"],
    ["sections", "/categories/sections", "🌐 ওয়েবসাইট সেকশন"],
    ["banners", "/categories/banners", "🖼 ব্যানার"],
    ["campaigns", "/categories/campaigns", "🏷 ক্যাম্পেইন"],
    ["landing", "/categories/landing", "🚀 ল্যান্ডিং পেইজ"],
    ["reviews", "/categories/reviews", "⭐ রিভিউ"],
    ["site", "/categories/site", "⚙ সাইট সেটিং"],
  ];
  return (
    <div className="flex flex-wrap gap-1 border-b">
      {T.map(([k, href, l]) => (
        <Link
          key={k}
          href={href}
          className={`-mb-px rounded-t-lg border px-4 py-2 text-sm ${active === k ? "border-gray-200 border-b-white bg-white font-semibold text-brand" : "border-transparent text-gray-600 hover:text-brand"}`}
        >
          {l}
        </Link>
      ))}
    </div>
  );
}
