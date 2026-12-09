/** ওয়েবসাইট সেকশনের ধরন/সাজানো — ক্লায়েন্ট ও সার্ভার দুই জায়গাতেই */
export const SECTION_SOURCES = [
  { v: "category", bn: "একটা ক্যাটাগরির বই" },
  { v: "new", bn: "নতুন বই (সর্বশেষ যোগ / পিন করা)" },
  { v: "bestseller", bn: "বেস্টসেলার (বেস্টসেলার টিক + গত ৯০ দিনের বিক্রি)" },
  { v: "featured", bn: "ফিচার্ড (আইটেমে ফিচার্ড টিক)" },
  { v: "preorder", bn: "প্রি-অর্ডার" },
  { v: "manual", bn: "হাতে বাছাই করা বই" },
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

