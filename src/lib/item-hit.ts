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
  /** প্রাইস লিস্ট: ক্যাটাগরি → কমিশন % */
  tiers?: Record<string, number> | null;
  /** একাধিক বারকোড থাকলে: প্রতিটা বারকোড, বিবরণ, দাম ও এই ওয়্যারহাউসে স্টক */
  variants?: HitVariant[] | null;
};

export type HitVariant = { barcode: string; description: string | null; price: string; status: string; stock: string | null };
