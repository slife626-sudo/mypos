/** ওয়েবসাইট সেকশনের ধরন/সাজানো — ক্লায়েন্ট ও সার্ভার দুই জায়গাতেই */
export const SECTION_SOURCES = [
  { v: "category", bn: "একটা ক্যাটাগরির বই" },
  { v: "new", bn: "নতুন বই (সর্বশেষ যোগ / পিন করা)" },
  { v: "bestseller", bn: "বেস্টসেলার (বেস্টসেলার টিক + গত ৯০ দিনের বিক্রি)" },
  { v: "featured", bn: "ফিচার্ড (আইটেমে ফিচার্ড টিক)" },
  { v: "preorder", bn: "প্রি-অর্ডার" },
  { v: "manual", bn: "হাতে বাছাই করা বই" },
  { v: "campaign", bn: "🏷 ক্যাম্পেইন / অফারের বই (রঙিন হেডারসহ)" },
  { v: "catrank", bn: "🏆 ক্যাটাগরিভিত্তিক সেরা বই (নম্বর দেওয়া কলাম)" },
  { v: "catbox", bn: "▦ ক্যাটাগরিভিত্তিক বই-বাক্স (প্রতি বাক্সে ৪টা বই)" },
  { v: "hero", bn: "🖼 ব্যানার স্লাইডার (ব্যানার ট্যাব থেকে)" },
  { v: "trust", bn: "✔ ভরসার স্ট্রিপ (ডেলিভারি, পেমেন্ট…)" },
  { v: "catgrid", bn: "▦ ক্যাটাগরি গ্রিড (ফিচার্ড ক্যাটাগরি + সাব)" },
  { v: "authors", bn: "👤 জনপ্রিয় লেখক" },
  { v: "publishers", bn: "🏢 জনপ্রিয় প্রকাশনী" },
] as const;
/** যেসব সেকশনে বই আসে (বাকিগুলোতে ব্যানার / লেখক / ক্যাটাগরি) */
export const ITEM_SOURCES = ["category", "new", "bestseller", "featured", "preorder", "manual", "campaign"];
/** ক্যাটাগরি ধরে কয়েকটা দলে বই (কলাম / বাক্স) */
export const isCatColSource = (s: string) => s === "catrank" || s === "catbox";
export const isItemSource = (s: string) => ITEM_SOURCES.includes(s);
export type TrustItem = { icon: string; title: string; sub: string };
export const DEFAULT_TRUST: TrustItem[] = [
  { icon: "truck", title: "দ্রুত ডেলিভারি", sub: "সারা বাংলাদেশে" },
  { icon: "journals", title: "১০,০০০+ বই", sub: "বিশাল সংগ্রহ" },
  { icon: "patch-check-fill", title: "বিশ্বস্ত বই", sub: "সহীহ আকীদার বই" },
  { icon: "shield-check", title: "নিরাপদ পেমেন্ট", sub: "bKash ও SSLCommerz" },
];
/** "আইকন | শিরোনাম | নিচের লেখা" — প্রতি লাইনে একটা */
export const trustToText = (l: TrustItem[]) => l.map((x) => [x.icon, x.title, x.sub].join(" | ")).join("\n");
export const textToTrust = (t: string): TrustItem[] =>
  t
    .split("\n")
    .map((ln) => ln.split("|").map((x) => x.trim()))
    .filter((a) => a.some(Boolean))
    .slice(0, 8)
    .map(([icon = "", title = "", sub = ""]) => ({ icon: icon.slice(0, 40), title: title.slice(0, 60), sub: sub.slice(0, 80) }));
export const BANNER_PLACEMENTS = [
  { v: "home", bn: "হোমপেইজের স্লাইডার" },
  { v: "category", bn: "একটা ক্যাটাগরি পাতার উপরে" },
] as const;
export const SECTION_SORTS = [
  { v: "newest", bn: "নতুন আগে" },
  { v: "bestseller", bn: "বেশি বিক্রি আগে" },
  { v: "price_asc", bn: "দাম কম থেকে বেশি" },
  { v: "price_desc", bn: "দাম বেশি থেকে কম" },
  { v: "name", bn: "নাম অনুযায়ী" },
  { v: "random", bn: "এলোমেলো (প্রতিবার আলাদা)" },
  { v: "manual", bn: "হাতে সাজানো ক্রম" },
] as const;
export const SECTION_PLACEMENTS = [
  { v: "home", bn: "হোমপেইজ" },
  { v: "category", bn: "ক্যাটাগরি পাতা" },
  { v: "sidebar", bn: "সাইডবার" },
  { v: "landing", bn: "আলাদা অফার/ল্যান্ডিং পাতা" },
] as const;
export const SECTION_LAYOUTS = [
  { v: "carousel", bn: "স্লাইডার (পাশাপাশি সরে)" },
  { v: "grid", bn: "গ্রিড (কয়েক সারি)" },
  { v: "list", bn: "তালিকা" },
  { v: "banner", bn: "ব্যানার + বই" },
] as const;

