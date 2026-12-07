/** দামের কমিশন স্তর (Price lists) — পুরনো সিস্টেমের মতো */
export const TIERS = [
  { key: "local_a", label: "স্থানীয়-A", def: 5 },
  { key: "local_b", label: "স্থানীয়-B", def: 6 },
  { key: "outside_a", label: "বাহিরের-A", def: 7 },
  { key: "outside_b", label: "বাহিরের-B", def: 8 },
  { key: "ecomm", label: "ecomm", def: 5 },
] as const;

export type TierKey = (typeof TIERS)[number]["key"];
export const TIER_KEYS = TIERS.map((t) => t.key) as readonly string[];

/** কমিশন বাদে দাম, পূর্ণ সংখ্যায় রাউন্ড (400.015 → 400) */
export const tierPrice = (price: number, pct: number) => Math.round(price - (price * pct) / 100);

export const defaultTiers = (): Record<string, number> => Object.fromEntries(TIERS.map((t) => [t.key, t.def]));
