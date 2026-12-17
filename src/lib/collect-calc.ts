/** আদায় সহকারীর হিসাব (শুধু গণনা): বাকির বয়স, কথা রাখা-না-রাখা, কার সাথে আগে কথা বলবেন */
export type Ages = [number, number, number, number];
export const AGE_BN = ["৩০ দিন পর্যন্ত", "৩১ থেকে ৬০ দিন", "৬১ থেকে ৯০ দিন", "৯০ দিনের বেশি"] as const;
export type Follow = { id: number; date: string; promise: string | null; amount: number | null; note: string | null; by: string | null; /** কথা দেওয়ার পরে যত টাকা এসেছে */ paid: number };
export type PromiseState = "none" | "wait" | "today" | "broken" | "kept";
export type Party = {
  kind: "customer" | "loan";
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number;
  /** বাকির কোন অংশ কত দিনের */
  ages: Ages;
  /** সবচেয়ে পুরোনো বাকিটা কত দিনের */
  oldest: number;
  lastPay: string | null;
  pays: number;
  /** সাধারণত কত দিন পরপর টাকা দেন (৩ বার বা বেশি দিলে) */
  every: number | null;
  follows: Follow[];
  /** একই মানুষকে আপনার দেনা (সে সাপ্লায়ারও), আর তাকে দেওয়া ধার */
  owe: number;
  loan: number;
};
const DAY = 86_400_000;
export const daysFrom = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY);

export function stateOf(f: Follow, today: string): PromiseState {
  if (!f.promise) return "none";
  if (f.paid >= (f.amount ?? 0.01) - 0.005) return "kept";
  return f.promise < today ? "broken" : f.promise === today ? "today" : "wait";
}
/** follows নতুন থেকে পুরোনো */
export const lastPromise = (p: Party) => p.follows.find((f) => f.promise);
export const brokenCount = (p: Party, today: string) => p.follows.filter((f) => stateOf(f, today) === "broken").length;

export type Pick = { p: Party; score: number; why: string; state: PromiseState; promise: Follow | undefined };
const bn = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });

/**
 * আজ কার সাথে কথা বলবেন। আগে আজকের কথা, তারপর কথা রাখেনি, তারপর বয়স, নিয়ম ভাঙা আর অঙ্ক।
 * সামনে তারিখ দেওয়া থাকলে, বা গত ৭ দিনে কথা হয়ে থাকলে বিরক্ত করা হয় না।
 */
export function pickToday(list: Party[], today: string, fmt: (d: string) => string): Pick[] {
  const out: Pick[] = [];
  for (const p of list) {
    if (p.balance < 100) continue;
    const f = lastPromise(p), state = f ? stateOf(f, today) : "none";
    if (state === "wait") continue;
    const talk = p.follows[0] ? daysFrom(today, p.follows[0].date) : Infinity;
    if (state !== "today" && talk < (state === "broken" && p.follows[0] === f ? 1 : 7)) continue;
    const why: string[] = [];
    let score = 0;
    if (state === "today") {
      score += 1000;
      why.push(f!.amount ? `আজ ${bn(f!.amount)} টাকা দেওয়ার কথা দিয়েছেন` : "আজ টাকা দেওয়ার কথা দিয়েছেন");
    } else if (state === "broken") {
      const n = brokenCount(p, today);
      score += 700 + n * 50;
      why.push(`${fmt(f!.promise!)} দেওয়ার কথা ছিল, ${f!.paid > 0 ? `এসেছে ${bn(f!.paid)}` : "আসেনি"}${n > 1 ? `। মোট ${bn(n)} বার কথা রাখেননি` : ""}`);
    }
    if (p.oldest >= 90) score += 500;
    else if (p.oldest >= 60) score += 350;
    else if (p.oldest >= 30) score += 150;
    const since = p.lastPay ? daysFrom(today, p.lastPay) : null;
    if (p.every && since !== null && since >= p.every * 1.5 && since >= p.every + 7) {
      score += 200;
      why.push(`সাধারণত ${bn(p.every)} দিনে একবার দেন, এবার ${bn(since)} দিন হলো`);
    }
    if (p.oldest >= 30) why.push(p.kind === "loan" ? `ধার দেওয়ার ${bn(p.oldest)} দিন হলো` : `${bn(p.oldest)} দিনের পুরোনো বাকি আছে`);
    if (p.oldest >= 30 && !p.pays) why.push("এখনো একবারও টাকা দেননি");
    if (score < 150) continue;
    out.push({ p, score: score + Math.min(200, p.balance / 500), why: why.slice(0, 2).join("। "), state, promise: f });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** ঠিকানা থেকে এলাকার নাম: কমা দিয়ে ভাগ করে যেগুলো দুজন বা বেশি জনের মধ্যে আছে */
export function areas(list: { address: string | null }[]): { name: string; n: number }[] {
  const m = new Map<string, number>();
  for (const x of list) {
    const parts = new Set((x.address ?? "").split(/[,;।|\n/()-]+/).map((s) => s.replace(/[০-৯0-9:.#]+/g, " ").replace(/\s+/g, " ").trim()).filter((s) => s.length >= 3 && s.length <= 28 && !/^(বাংলাদেশ|bangladesh|থানা|জেলা|রোড|road)$/i.test(s)));
    for (const s of parts) m.set(s, (m.get(s) ?? 0) + 1);
  }
  return [...m].filter(([, n]) => n >= 2).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 14);
}

/** ভদ্র ভাষায় মনে করিয়ে দেওয়া */
export function reminder(p: Party, company: string, state: PromiseState, f: Follow | undefined, fmt: (d: string) => string): string {
  const amt = p.balance.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const first = `আসসালামু আলাইকুম ${p.name},`;
  const due = p.kind === "loan" ? `আপনার কাছে ধারের ৳${amt} পাওনা আছে।` : `${company}-এ আপনার হিসাবে বর্তমানে ৳${amt} বাকি আছে।`;
  const ask = state === "today" ? `আজ ${f?.amount ? `৳${f.amount.toLocaleString("en-IN")} ` : ""}দেওয়ার কথা বলেছিলেন, মনে করিয়ে দিলাম।` : state === "broken" ? `${fmt(f!.promise!)} দেওয়ার কথা হয়েছিল। কবে দিতে পারবেন, একটু জানাবেন।` : "সুবিধামতো পরিশোধ করলে উপকৃত হব। কবে দিতে পারবেন, একটু জানাবেন।";
  return [first, "", due, ask, "", "ধন্যবাদ।"].join("\n");
}

export const LOAN_TYPES = { loan: "ধার", staff: "কর্মচারীর অগ্রিম", deposit: "জামানত", none: "ঋণ নয় (আসবাব, মেশিন…)" } as const;
export type LoanType = keyof typeof LOAN_TYPES;
export const isLoanType = (v: unknown): v is LoanType => typeof v === "string" && v in LOAN_TYPES;
