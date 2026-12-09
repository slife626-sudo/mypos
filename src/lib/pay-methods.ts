/**
 * টাকা দেওয়া-নেওয়ার মাধ্যম (বিক্রয়/ক্রয়/ফেরত) — নাম আসে হিসাবের খাত (Accounts) থেকে,
 * তাই "হাতে নগদ", "বিকাশ"… সব জায়গায় একই নাম; Accounts-এ নাম বদলালে এখানেও বদলায়।
 * card → ব্যাংক খাতে যায় (sql: pay_acct)।
 */
export type PayMethod = { v: string; label: string };

const DEF: Record<string, { bn: string; en: string }> = {
  cash: { bn: "নগদ ক্যাশ", en: "Cash in hand" },
  bkash: { bn: "বিকাশ", en: "bKash" },
  nagad: { bn: "নগদ (মোবাইল)", en: "Nagad" },
  bank: { bn: "ব্যাংক", en: "Bank" },
  card: { bn: "কার্ড (ব্যাংকে জমা)", en: "Card (to bank)" },
};

export const PAY_KEYS = ["cash", "bkash", "nagad", "bank", "card"] as const;

export function defaultPayMethods(lang: "bn" | "en"): PayMethod[] {
  return PAY_KEYS.map((v) => ({ v, label: DEF[v][lang] }));
}

/** খাতের আসল নাম দিয়ে (সার্ভারে) */
export async function payMethods(lang: "bn" | "en"): Promise<PayMethod[]> {
  const { db } = await import("@/db");
  const { accounts } = await import("@/db/schema");
  const { inArray } = await import("drizzle-orm");
  const rows = await db
    .select({ key: accounts.sysKey, name: accounts.name, nameBn: accounts.nameBn })
    .from(accounts)
    .where(inArray(accounts.sysKey, ["cash", "bkash", "nagad", "bank"]));
  const nm = new Map(rows.map((r) => [r.key, lang === "bn" ? r.nameBn || r.name : r.name]));
  return PAY_KEYS.map((v) => {
    if (v === "card") {
      const b = nm.get("bank");
      return { v, label: b ? (lang === "bn" ? `কার্ড (${b}-এ জমা)` : `Card (to ${b})`) : DEF.card[lang] };
    }
    return { v, label: nm.get(v) ?? DEF[v][lang] };
  });
}
