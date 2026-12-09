/** /api/items/search থেকে আসা আইটেম */
export type ItemHit = {
  id: number;
  sku: string;
  barcode: string | null;
  name: string;
  nameBn: string | null;
  unit: string;
  salePrice: string;
  purchasePrice: string;
  stock: string | null;
  publisher?: string | null;
  author?: string | null;
  /** বারকোডের বিবরণ (যেমন "হার্ডকভার", "নতুন দাম") — একাধিক থাকলে " / " দিয়ে জোড়া */
  vdesc?: string | null;
  /** প্রাইস লিস্ট: ক্যাটাগরি → কমিশন % */
  tiers?: Record<string, number> | null;
  /** একাধিক বারকোড থাকলে: প্রতিটা বারকোড, বিবরণ, দাম ও এই ওয়্যারহাউসে স্টক */
  variants?: HitVariant[] | null;
};

export type HitVariant = { barcode: string; description: string | null; price: string; status: string; stock: string | null };

/** লাইনে নামের নিচের ছোট লেখা: প্রকাশনী - লেখক, আর একটাই বারকোড হলে তার বিবরণ (একাধিক হলে বাছাইয়ের ড্রপডাউনে দেখায়) */
export function hitMeta(it: Pick<ItemHit, "publisher" | "author" | "vdesc" | "variants">, sep = " - "): string {
  const multi = Boolean(it.variants && it.variants.length > 1);
  const d = !multi && it.vdesc?.trim() ? `【${it.vdesc.trim()}】` : "";
  return [[it.publisher, it.author].filter(Boolean).join(sep), d].filter(Boolean).join(" ");
}
