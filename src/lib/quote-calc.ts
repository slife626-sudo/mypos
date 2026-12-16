/**
 * ছাপার আগাম খরচ ও দর (শুধু গণনা — ব্রাউজার ও সার্ভার দুই জায়গাতেই একই হিসাব)।
 * কিছু খরচ পুরো কাজে একবার (প্লেট), কিছু প্রতি কপিতে (বাঁধাই)। তাই পরিমাণ বাড়লে প্রতি কপির খরচ কমে।
 */
import { formas } from "./production-calc";

export type QLane = "inner" | "cover" | "final";
export type QStep = "plate" | "paper" | "print" | "work" | "bind" | "other";
export type QBasis = "once" | "copy" | "k" | "forma" | "formak" | "ream";
export type QLine = {
  lane: QLane;
  step: QStep;
  name: string;
  basis: QBasis;
  rate: string;
  /** রিম হিসাবে: এক শিটে কয়টা (খালি = ভিতরের মতো, প্রতি কপিতে যত ফর্মা তত শিট) */
  per: string;
  /** রিম হিসাবে: নষ্ট % */
  waste: string;
  on: boolean;
  /** দরের আইটেম থেকে নেওয়া হলে তার আইডি */
  rid?: number;
};
/** দরের আইটেম (প্রোডাকশন → দরের আইটেম) */
export type QPlace = "any" | "inner" | "cover";
export type QRate = { id: number; name: string; step: QStep; place: QPlace; basis: QBasis; rate: string; per: string; waste: string };
export type QShape = "book" | "flat";
export type QOpts = {
  markup: string;
  round: string;
  /** চূড়ান্ত মোট দাম হাতে দিলে */
  final: string;
  others: string;
  showOthers: boolean;
  validDays: string;
  mrp: string;
  disc: string;
};
export type QBase = { shape: QShape; qty: number; pages: number; formaPages: number; lines: QLine[]; opts: QOpts };

export const BASIS: Record<QBasis, string> = {
  once: "পুরো কাজে একবার",
  copy: "প্রতি কপিতে",
  k: "প্রতি হাজার কপিতে",
  forma: "প্রতি ফর্মায় (একবার)",
  formak: "প্রতি ফর্মা, প্রতি হাজারে",
  ream: "রিম হিসাবে (কাগজ)",
};
export const ROUNDS: [string, string][] = [["0", "রাউন্ড নয়"], ["1", "১ টাকায়"], ["5", "৫ টাকায়"], ["10", "১০ টাকায়"]];
export const NO_OPTS: QOpts = { markup: "", round: "1", final: "", others: "", showOthers: false, validDays: "7", mrp: "", disc: "" };

const BN = "০১২৩৪৫৬৭৮৯";
/** বাংলা/ইংরেজি সংখ্যা; খালি = 0, ভুল = NaN */
export const qn = (v: unknown): number => {
  const s = String(v ?? "").replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[,\s৳%]/g, "");
  if (!s) return 0;
  return /^\d{1,10}(\.\d{1,4})?$/.test(s) ? Number(s) : NaN;
};
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** এক লাইনের খরচ, আর কাগজ হলে কত শিট/রিম */
export function lineCost(l: QLine, qty: number, fm: number): { amount: number; sheets: number } {
  if (!l.on) return { amount: 0, sheets: 0 };
  const rate = qn(l.rate) || 0;
  const thousand = Math.max(1, qty / 1000);
  switch (l.basis) {
    case "once":
      return { amount: r2(rate), sheets: 0 };
    case "copy":
      return { amount: r2(rate * qty), sheets: 0 };
    case "k":
      return { amount: r2(rate * thousand), sheets: 0 };
    case "forma":
      return { amount: r2(rate * fm), sheets: 0 };
    case "formak":
      return { amount: r2(rate * fm * thousand), sheets: 0 };
    case "ream": {
      const per = qn(l.per) || 0;
      const sheets = Math.ceil((per > 0 ? qty / per : fm * qty) * (1 + (qn(l.waste) || 0) / 100) - 1e-9);
      return { amount: r2((sheets / 500) * rate), sheets };
    }
  }
}

const usable = (b: Pick<QBase, "shape">, l: QLine) => b.shape === "book" || l.lane !== "cover";
export const costAt = (b: QBase, qty: number) => r2(b.lines.filter((l) => usable(b, l)).reduce((a, l) => a + lineCost(l, qty, formas(b.pages, b.formaPages)).amount, 0));

/** লাভসহ প্রতি কপির দর, উপরের দিকে রাউন্ড। ১০ টাকার নিচের জিনিসে পয়সা রাখা হয় */
export function rateAt(b: QBase, qty: number): number {
  const raw = (costAt(b, qty) / qty) * (1 + (qn(b.opts.markup) || 0) / 100);
  const step = raw < 10 ? 0.01 : Number(b.opts.round) || 0.01;
  return r2(Math.ceil(r2(raw) / step - 1e-9) * step);
}

export type QCalc = { cost: number; unitCost: number; price: number; unitPrice: number; profit: number; pct: number };
export function quoteCalc(b: QBase): QCalc {
  const cost = costAt(b, b.qty);
  const final = qn(b.opts.final);
  const price = final > 0 ? r2(final) : r2(rateAt(b, b.qty) * b.qty);
  return { cost, unitCost: cost / b.qty, price, unitPrice: price / b.qty, profit: r2(price - cost), pct: cost > 0 ? ((price - cost) / cost) * 100 : 0 };
}

/** অন্য পরিমাণগুলো: "500, 2000" → [500, 1000, 2000] (এখনকারটাসহ) */
export function otherQtys(b: QBase): number[] {
  const l = b.opts.others.split(/[,;\n]+/).map((x) => qn(x)).filter((n) => Number.isInteger(n) && n > 0 && n <= 10_000_000);
  const d = l.length ? l : [Math.max(1, Math.round(b.qty / 2)), b.qty * 2, b.qty * 3];
  return [...new Set([...d.slice(0, 8), b.qty])].sort((x, y) => x - y);
}

const L = (lane: QLane, step: QStep, name: string, basis: QBasis, per = ""): QLine => ({ lane, step, name, basis, rate: "", per, waste: "", on: true });
export const newLine = (lane: QLane): QLine => ({ ...L(lane, lane === "final" ? "other" : "work", "", "copy") });
/** দর ছাড়া খালি তালিকা: প্রথমবার নিজের দর বসাতে হয় */
export const DEFAULT_LINES: Record<QShape, QLine[]> = {
  book: [
    L("inner", "plate", "ভিতরের প্লেট", "forma"),
    L("inner", "paper", "ভিতরের কাগজ", "ream"),
    L("inner", "print", "ভিতর ছাপা", "formak"),
    L("inner", "work", "ফর্মা ভাঁজ", "formak"),
    L("inner", "work", "সেলাই", "copy"),
    L("cover", "plate", "কভারের প্লেট", "once"),
    L("cover", "paper", "কভারের কাগজ", "ream", "8"),
    L("cover", "print", "কভার ছাপা", "k"),
    L("cover", "work", "লেমিনেশন (ম্যাট)", "copy"),
    L("cover", "work", "স্পট ইউভি", "copy"),
    L("cover", "work", "ফয়েল", "copy"),
    L("final", "bind", "বাঁধাই", "copy"),
    L("final", "other", "পরিবহন", "once"),
  ],
  flat: [
    L("inner", "plate", "প্লেট", "once"),
    L("inner", "paper", "কাগজ", "ream", "1"),
    L("inner", "print", "ছাপা", "k"),
    L("inner", "work", "লেমিনেশন", "copy"),
    L("final", "bind", "কাটিং ও প্যাকিং", "once"),
    L("final", "other", "পরিবহন", "once"),
  ],
};
export const STEP_BN: Record<QStep, string> = { plate: "প্লেট", paper: "কাগজ", print: "ছাপা", work: "অন্য কাজ", bind: "শেষ ধাপ", other: "অন্যান্য খরচ" };
export const qtNo = (id: number) => `QT-${String(id).padStart(6, "0")}`;

const LANES = ["inner", "cover", "final"], STEPS = ["plate", "paper", "print", "work", "bind", "other"];
/** বাইরে থেকে আসা লাইন পরিষ্কার করা; ভুল সংখ্যা থাকলে কোন লাইনে, তা জানানো */
export function cleanLines(v: unknown): { lines: QLine[]; bad: string | null } {
  let bad: string | null = null;
  const num = (x: unknown, name: string) => {
    const n = qn(x);
    if (Number.isNaN(n)) bad ??= name;
    return n ? String(n) : "";
  };
  const lines = (Array.isArray(v) ? v : []).slice(0, 60).flatMap((x: Partial<QLine>) => {
    const name = String(x?.name ?? "").trim().slice(0, 60);
    if (!name || !LANES.includes(String(x.lane)) || !STEPS.includes(String(x.step)) || !(String(x.basis) in BASIS)) return [];
    return [{ lane: x.lane!, step: x.step!, name, basis: x.basis!, rate: num(x.rate, name), per: x.basis === "ream" ? num(x.per, name) : "", waste: x.basis === "ream" ? num(x.waste, name) : "", on: x.on !== false, ...(Number.isInteger(x.rid) && x.rid! > 0 ? { rid: x.rid } : {}) }];
  });
  return { lines, bad };
}
export function cleanOpts(v: unknown): { opts: QOpts; bad: string | null } {
  const o = (v ?? {}) as Partial<QOpts>;
  let bad: string | null = null;
  const num = (x: unknown, name: string) => {
    const n = qn(x);
    if (Number.isNaN(n)) bad ??= name;
    return n ? String(n) : "";
  };
  return {
    opts: {
      markup: num(o.markup, "লাভের হার"), round: ["0", "1", "5", "10"].includes(String(o.round)) ? String(o.round) : "1", final: num(o.final, "চূড়ান্ত দাম"), others: String(o.others ?? "").slice(0, 120),
      showOthers: o.showOthers === true, validDays: num(o.validDays, "মেয়াদ"), mrp: num(o.mrp, "গায়ের দাম"), disc: num(o.disc, "গড় ছাড়"),
    },
    bad,
  };
}

/* ───────── দরের আইটেম ───────── */
export const RATE_STEPS: { step: QStep; title: string; basis: QBasis; places: boolean }[] = [
  { step: "paper", title: "কাগজ", basis: "ream", places: true },
  { step: "plate", title: "প্লেট", basis: "forma", places: true },
  { step: "print", title: "ছাপা", basis: "formak", places: true },
  { step: "work", title: "ভাঁজ, সেলাই, লেমিনেশন ও অন্য কাজ", basis: "copy", places: true },
  { step: "bind", title: "বাঁধাই / শেষ ধাপ", basis: "copy", places: false },
  { step: "other", title: "পরিবহন ও অন্যান্য", basis: "once", places: false },
];
const C = (step: QStep, place: QPlace, basis: QBasis, names: string[]) => names.map((name) => ({ name, step, place, basis, rate: "", per: "", waste: "" }));
/** শুধু নাম, দর ফাঁকা: নিজেরটা বসাতে হয় */
export const COMMON_RATES: Omit<QRate, "id">[] = [
  ...C("paper", "any", "ream", ["অফসেট ৭০ গ্রাম", "অফসেট ৮০ গ্রাম", "অফসেট ১০০ গ্রাম", "ক্রিম কাগজ ৭০ গ্রাম"]),
  ...C("paper", "cover", "ream", ["আর্ট পেপার ১২০ গ্রাম", "আর্ট কার্ড ৩০০ গ্রাম"]),
  ...C("plate", "inner", "forma", ["ভিতরের প্লেট"]),
  ...C("plate", "cover", "once", ["কভারের প্লেট"]),
  ...C("print", "inner", "formak", ["ভিতর ছাপা (১ রঙ)", "ভিতর ছাপা (৪ রঙ)"]),
  ...C("print", "cover", "k", ["কভার ছাপা (৪ রঙ)"]),
  ...C("work", "inner", "formak", ["ফর্মা ভাঁজ"]),
  ...C("work", "inner", "copy", ["সেলাই"]),
  ...C("work", "cover", "copy", ["লেমিনেশন (ম্যাট)", "লেমিনেশন (গ্লসি)", "স্পট ইউভি", "ফয়েল", "এমবোস", "ডাই কাট"]),
  ...C("bind", "any", "copy", ["বাঁধাই (পেপারব্যাক)", "বাঁধাই (বোর্ড)", "কাটিং ও প্যাকিং"]),
  ...C("other", "any", "once", ["পরিবহন", "ডিজাইন"]),
];

/** আইটেমের দর লাইনে বসানো। "এক শিটে কয়টা" আইটেমে না থাকলে লাইনেরটা থাকে */
export const applyRate = (l: QLine, r: QRate): QLine => ({ ...l, rid: r.id, name: r.name, basis: r.basis, rate: r.rate, per: r.basis === "ream" ? r.per || (l.basis === "ream" ? l.per : "") : "", waste: r.basis === "ream" ? r.waste || (l.basis === "ream" ? l.waste : "") : "" });
/** সেভ করা সেট বা আগের হিসাব থেকে শুরু হলে তালিকার এখনকার দর; কয়টা বদলাল তা-ও */
export function freshLines(lines: QLine[], rates: QRate[]): { lines: QLine[]; changed: number } {
  let changed = 0;
  const out = lines.map((l) => {
    const r = l.rid ? rates.find((x) => x.id === l.rid && x.step === l.step) : undefined;
    if (!r || !qn(r.rate)) return l;
    if (qn(r.rate) !== qn(l.rate) || r.basis !== l.basis) changed++;
    return applyRate(l, r);
  });
  return { lines: out, changed };
}
/** এই লাইনে কোন আইটেমগুলো খাটে */
export const ratesFor = (l: QLine, rates: QRate[], shape: QShape) =>
  rates.filter((r) => r.step === l.step && (shape === "flat" ? r.basis !== "forma" && r.basis !== "formak" : r.place === "any" || l.lane === "final" || r.place === l.lane));

export function cleanRate(x: Partial<Omit<QRate, "id">>): Omit<QRate, "id"> | { error: string } {
  const name = String(x?.name ?? "").trim().slice(0, 60);
  if (!name) return { error: "একটা আইটেমের নাম ফাঁকা আছে" };
  if (!STEPS.includes(String(x.step)) || !(String(x.basis) in BASIS)) return { error: `"${name}": ধরন ঠিক নেই` };
  const [rate, per, waste] = [qn(x.rate), x.basis === "ream" ? qn(x.per) : 0, x.basis === "ream" ? qn(x.waste) : 0];
  if (Number.isNaN(rate)) return { error: `"${name}": দর সংখ্যায় লিখুন` };
  if (Number.isNaN(per) || per > 100000) return { error: `"${name}": এক শিটে কয়টা, সংখ্যায় লিখুন` };
  if (Number.isNaN(waste) || waste > 100) return { error: `"${name}": নষ্টের হার ০ থেকে ১০০-এর মধ্যে লিখুন` };
  const t = (n: number) => (n ? String(n) : "");
  const place = x.step === "bind" || x.step === "other" ? "any" : x.place === "inner" || x.place === "cover" ? x.place : "any";
  return { name, step: x.step!, place, basis: x.basis!, rate: t(rate), per: t(per), waste: t(waste) };
}
