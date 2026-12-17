/**
 * প্রেস চালানোর হিসাব (শুধু গণনা, ব্রাউজারেও চলে): সময়সূচি, কাগজের দরকার, আনুমানিক বনাম আসল খরচ।
 */
import { isFlat, stepTitle, type Calc, type Lane, type PStep } from "./production-calc";
import { lineCost, type QLine, type QStep } from "./quote-calc";

/* ───────── সময়সূচি ───────── */
export type Caps = {
  /** দিনে কয় ফর্মা ছাপা হয় (১ ফর্মা × ১ কপি = ১) */
  press: number;
  /** দিনে কয়টা বই বাঁধাই হয় */
  bind: number;
  /** ছাপা আর বাঁধাইয়ের মাঝে ভাঁজ, সেলাই, লেমিনেশনে কয় দিন */
  mid: number;
  /** শুক্রবার বন্ধ */
  fri: boolean;
};
export const CAPS: Caps = { press: 8000, bind: 800, mid: 2, fri: true };
export function cleanCaps(v: unknown): Caps {
  const o = (v ?? {}) as Partial<Caps>;
  const n = (x: unknown, d: number, lo: number, hi: number) => (Number.isFinite(Number(x)) && x !== null && x !== undefined && x !== "" ? Math.min(hi, Math.max(lo, Math.round(Number(x)))) : d);
  return { press: n(o.press, CAPS.press, 500, 1_000_000), bind: n(o.bind, CAPS.bind, 50, 200_000), mid: n(o.mid, CAPS.mid, 0, 30), fri: o.fri !== false };
}
export type Task = { id: number; title: string; who: string | null; due: string | null; rush: boolean; /** ছাপা বাকি (ফর্মা × কপি) */ press: number; /** মাঝের কাজ বাকি */ mid: boolean; /** বাঁধাই বাকি */ bind: number; /** শেষ হয়েছে, শুধু দেওয়া বাকি */ ready: number };
export type Slot = { t: Task; press: [number, number] | null; bind: [number, number] | null; end: string; late: number };
export type Plan = { slots: Slot[]; days: string[] };

const DAY = 86_400_000;
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY);

/** যেটা জরুরি ও আগে দেওয়ার কথা সেটা আগে; প্রেস ও বাঁধাইখানায় একটার পর একটা */
export function plan(tasks: Task[], caps: Caps, today: string): Plan {
  const open = (d: string) => !caps.fri || new Date(`${d}T00:00:00Z`).getUTCDay() !== 5;
  const days: string[] = [];
  const dayAt = (n: number) => {
    for (let d = days.length ? addDays(days[days.length - 1], 1) : today; days.length <= n; d = addDays(d, 1)) if (open(d)) days.push(d);
    return days[n];
  };
  const half = (x: number) => Math.max(0.5, Math.ceil(x * 2 - 1e-9) / 2);
  let pf = 0, bf = 0;
  const order = [...tasks].sort((a, b) => Number(b.rush) - Number(a.rush) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.id - b.id);
  const slots = order.map((t): Slot => {
    let press: Slot["press"] = null, bind: Slot["bind"] = null, at = 0;
    if (t.press > 0) {
      press = [pf, pf + half(t.press / caps.press)];
      at = pf = press[1];
    }
    if (t.bind > 0) {
      if (t.mid) at += caps.mid;
      const s = Math.max(bf, at);
      bind = [s, s + half(t.bind / caps.bind)];
      at = bf = bind[1];
    }
    const end = dayAt(Math.max(0, Math.ceil(at - 1e-9) - 1));
    return { t, press, bind, end, late: t.due ? Math.max(0, dayDiff(end, t.due)) : 0 };
  });
  dayAt(Math.max(9, Math.ceil(Math.max(pf, bf)) - 1));
  return { slots, days };
}
/** দেরি হলে: বাঁধাই বা ছাপা দিনে কত হলে সব সময়ে হবে */
export function fixLate(tasks: Task[], caps: Caps, today: string): Partial<Caps> | null {
  const ok = (c: Caps) => plan(tasks, c, today).slots.every((s) => !s.late);
  const up = (n: number, k: number) => Math.ceil((n * k) / 50) * 50;
  for (let k = 1.1; k <= 4; k += 0.1) if (ok({ ...caps, bind: up(caps.bind, k) })) return { bind: up(caps.bind, k) };
  for (let k = 1.1; k <= 4; k += 0.1) if (ok({ ...caps, press: up(caps.press, k) })) return { press: up(caps.press, k) };
  for (let k = 1.2; k <= 4; k += 0.2) if (ok({ ...caps, press: up(caps.press, k), bind: up(caps.bind, k) })) return { press: up(caps.press, k), bind: up(caps.bind, k) };
  return null;
}

/** অর্ডারের এখনকার অবস্থা থেকে কত কাজ বাকি */
export function taskOf(o: { id: number; title: string; customer: string | null; due: string | null; rush: boolean; innerQty: number; coverQty: number }, steps: PStep[], c: Calc, fm: number): Task {
  const flat = isFlat(steps);
  const got = (s: PStep) => {
    const x = c.steps.get(s.id);
    return (x?.good ?? 0) + (x?.carried ?? 0);
  };
  const want = (l: Lane) => (l === "cover" ? o.coverQty : o.innerQty);
  const books = flat ? o.innerQty : Math.min(...[o.innerQty, o.coverQty].filter((n) => n > 0), Infinity);
  const total = Number.isFinite(books) ? books : 0;
  const made = c.bind.good + c.bind.carried;
  const bind = Math.max(0, total - made);
  const left = (l: Lane) => {
    const p = steps.find((s) => s.lane === l && s.kind === "print");
    // অন্য অর্ডার থেকে পরের ধাপে আনা মালও ধরা হয়, সেগুলো আর ছাপতে হবে না
    const later = steps.filter((s) => s.lane === l && s.kind === "work").reduce((a, s) => a + (c.steps.get(s.id)?.carried ?? 0), 0);
    return p && bind > 0 ? Math.max(0, want(l) - got(p) - later) : 0;
  };
  return {
    id: o.id, title: o.title, who: o.customer, due: o.due, rush: o.rush,
    press: left("inner") * Math.max(1, flat ? 1 : fm) + (flat ? 0 : left("cover")),
    mid: bind > 0 && steps.some((s) => s.kind === "work" && got(s) < Math.min(want(s.lane) || Infinity, total)),
    bind, ready: Math.max(0, c.bind.wait),
  };
}

/* ───────── কাগজ ───────── */
export type PaperUse = { lane: Lane; rid?: number; name: string; sheet?: string; reams: number };
/** কোটেশনের লাইন থেকে কোন কাগজ কত রিম */
export const papersOf = (lines: QLine[], qty: number, fm: number, flat: boolean): PaperUse[] =>
  lines.filter((l) => l.on && l.step === "paper" && l.basis === "ream" && (!flat || l.lane !== "cover")).map((l) => ({ lane: l.lane, rid: l.rid, name: l.name, sheet: l.sheet, reams: lineCost(l, qty, fm).sheets / 500 }));
/** এখনো কত রিম লাগবে: ছাপতে দেওয়া অংশ আর স্টক থেকে লেখা কাগজ বাদ */
export function paperLeft(u: PaperUse, steps: PStep[], c: Calc, plan: { innerQty: number; coverQty: number }, used: number): number {
  const p = steps.find((s) => s.lane === u.lane && s.kind === "print");
  const want = u.lane === "cover" ? plan.coverQty : plan.innerQty;
  const r = p ? c.steps.get(p.id) : undefined;
  const done = want > 0 ? Math.min(1, ((r?.given ?? 0) + (r?.carried ?? 0)) / want) : 0;
  return Math.max(0, Math.min(u.reams * (1 - done), u.reams - used));
}

/* ───────── আনুমানিক বনাম আসল ───────── */
export type CostIn = { stepId: number; kind: "work" | "paper" | "other"; amount: number };
export type CmpRow = { k: string; step: QStep; name: string; est: number; act: number };
export function compareRows(q: { qty: number; formas: number; lines: QLine[] }, steps: PStep[], costs: CostIn[]): CmpRow[] {
  const rows: CmpRow[] = [];
  const put = (k: string, step: QStep, name: string, est: number, act: number) => {
    const r = rows.find((x) => x.k === k);
    if (r) {
      r.est += est;
      r.act += act;
    } else rows.push({ k, step, name, est, act });
  };
  const bind = steps.find((s) => s.kind === "bind")?.name ?? "বাঁধাই";
  for (const l of q.lines) if (l.on && (l.lane !== "cover" || !isFlat(steps))) put(l.step === "other" ? "other" : l.step === "work" ? `${l.lane}|${l.name}` : l.step === "bind" ? "bind" : `${l.lane}|${l.step}`, l.step, l.step === "other" ? "অন্যান্য" : l.step === "bind" ? bind : l.name, lineCost(l, q.qty, q.formas).amount, 0);
  for (const c of costs) {
    const s = steps.find((x) => x.id === c.stepId);
    if (!s) continue;
    const k = c.kind === "other" ? "other" : c.kind === "paper" ? `${s.lane}|paper` : s.kind === "bind" ? "bind" : s.kind === "work" ? `${s.lane}|${s.name}` : `${s.lane}|${s.kind}`;
    put(k, c.kind === "other" ? "other" : c.kind === "paper" ? "paper" : (s.kind as QStep), c.kind === "other" ? "অন্যান্য" : c.kind === "paper" ? stepTitle(steps, s.lane, "কাগজ") : stepTitle(steps, s.lane, s.name), 0, c.amount);
  }
  return rows;
}

/* ───────── পুনর্মুদ্রণ ───────── */
export type Reprint = { id: number; name: string; sku: string; pages: number; price: number; stock: number; coming: number; month: number; /** কয় দিনে ফুরাবে; বিক্রি না থাকলে null */ days: number | null; need: boolean; want: number; cost: number; disc: number; plates: boolean };
/** ছাপতে কত দিন লাগে ধরে, আর কয় মাসের মতো ছাপতে চান */
export const reprintOf = (stock: number, coming: number, month: number, lead: number, months: number) => {
  const days = month > 0 ? Math.floor((Math.max(0, stock) / month) * 30) : null;
  const all = month > 0 ? ((Math.max(0, stock) + coming) / month) * 30 : Infinity;
  const want = month > 0 ? Math.max(500, Math.ceil((month * months - Math.max(0, stock) - coming) / 500) * 500) : 0;
  return { days, need: month >= 1 && all <= lead + 30, want };
};
