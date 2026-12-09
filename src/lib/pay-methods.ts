/**
 * টাকা দেওয়া-নেওয়ার মাধ্যম (বিক্রয়/ক্রয়/ফেরত) = Account list-এর নগদ/ব্যাংক খাতগুলো।
 *  - সিস্টেমের ৪টা খাত আগের মতো নামে সংরক্ষিত হয়: cash, bkash, nagad, bank
 *  - পরে যোগ করা যেকোনো নগদ/ব্যাংক খাত: "acc:<id>" (sql: pay_acct এটা চেনে)
 *  - খাত নিষ্ক্রিয় করলে নতুন বাছাইয়ের তালিকা থেকে সরে যায়; পুরনো ডকুমেন্টে নাম দেখায়
 *  - "card" পুরনো মান (ব্যাংক খাতে গেছে) — শুধু নাম দেখানোর জন্য
 */
export type PayMethod = { v: string; label: string; active: boolean };

const SYS = ["cash", "bkash", "nagad", "bank"] as const;
const DEF: Record<string, { bn: string; en: string }> = {
  cash: { bn: "নগদ ক্যাশ", en: "Cash in hand" },
  bkash: { bn: "বিকাশ", en: "bKash" },
  nagad: { bn: "নগদ (মোবাইল)", en: "Nagad" },
  bank: { bn: "ব্যাংক", en: "Bank" },
  card: { bn: "কার্ড (ব্যাংকে জমা)", en: "Card (to bank)" },
};

export const isAccMethod = (v: string) => /^acc:\d{1,9}$/.test(v);

/** বাছাইয়ের তালিকা: সক্রিয় খাত + (এডিটের সময়) এখনকার মানটা, তালিকায় না থাকলেও */
export const pickable = (ms: PayMethod[], current?: string) => ms.filter((m) => (m.active && m.v !== "card") || m.v === current);

export function defaultPayMethods(lang: "bn" | "en"): PayMethod[] {
  return [...SYS, "card"].map((v) => ({ v, label: DEF[v][lang], active: v !== "card" }));
}

export const methodLabel = (ms: PayMethod[], v: string) => ms.find((m) => m.v === v)?.label ?? v;

/** Account list থেকে (সার্ভারে) — নিষ্ক্রিয়গুলোও আসে, তবে active=false */
export async function payMethods(lang: "bn" | "en"): Promise<PayMethod[]> {
  const { db } = await import("@/db");
  const { accounts } = await import("@/db/schema");
  const { asc, eq } = await import("drizzle-orm");
  const rows = await db
    .select({ id: accounts.id, key: accounts.sysKey, name: accounts.name, nameBn: accounts.nameBn, active: accounts.active })
    .from(accounts)
    .where(eq(accounts.isCash, true))
    .orderBy(asc(accounts.code));
  const out: PayMethod[] = rows.map((r) => ({
    v: r.key && (SYS as readonly string[]).includes(r.key) ? r.key : `acc:${r.id}`,
    label: lang === "bn" ? r.nameBn || r.name : r.name,
    active: r.active,
  }));
  const bank = out.find((m) => m.v === "bank")?.label;
  out.push({ v: "card", label: bank ? (lang === "bn" ? `কার্ড (${bank})` : `Card (${bank})`) : DEF.card[lang], active: false });
  return out;
}

/** ফর্ম থেকে আসা মাধ্যম যাচাই — সক্রিয় নগদ/ব্যাংক খাত না হলে null */
export async function checkPayMethod(v: unknown): Promise<string | null> {
  const s = String(v ?? "").trim();
  if ((SYS as readonly string[]).includes(s) || s === "card") return s;
  if (!isAccMethod(s)) return null;
  const { db } = await import("@/db");
  const { accounts } = await import("@/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const [a] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, Number(s.slice(4))), eq(accounts.isCash, true), eq(accounts.active, true)));
  return a ? s : null;
}
