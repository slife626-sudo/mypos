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
  /** রিম / হাজার হিসাবে: এক শিটে কয়টা (রিমে খালি = বইয়ের ভিতরের মতো, ফর্মা ধরে) */
  per: string;
  /** রিম হিসাবে: নষ্ট % */
  waste: string;
  on: boolean;
  /** দরের আইটেম থেকে নেওয়া হলে তার আইডি */
  rid?: number;
  /** বইয়ের ভিতরের কাগজে: এক শিটে কয় ফর্মা (না থাকলে ১, আগের হিসাবগুলো এভাবেই) */
  fps?: string;
  /** কয় পাতা বা কয় পিঠ: প্লেট, কাগজ ও ছাপা এত গুণ */
  n?: number;
  /** কাগজের শিট, যেমন 23x36 */
  sheet?: string;
};
/** সহজ হিসাবের মাপ: কী জিনিস, কত বড় */
export type QType = "book" | "cal" | "leaf";
export type QGeo = { type: QType; w: string; h: string; leaves: number; sides: number };
/** দরের আইটেম (প্রোডাকশন → দরের আইটেম) */
export type QPlace = "any" | "inner" | "cover";
export type QRate = { id: number; name: string; step: QStep; place: QPlace; basis: QBasis; rate: string; per: string; waste: string; sheet: string };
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
  /** লেখকের সম্মানী, গায়ের দামের % */
  roy?: string;
  /** সহজ হিসাবের মাপ; না থাকলে হাতে সাজানো হিসাব */
  geo?: QGeo | null;
};
export type QBase = { shape: QShape; qty: number; pages: number; formaPages: number; lines: QLine[]; opts: QOpts };

export const BASIS: Record<QBasis, string> = {
  once: "পুরো কাজে একবার",
  copy: "প্রতি কপিতে",
  k: "প্রতি হাজার কপিতে",
  forma: "প্রতি ফর্মায় (কপি যতই হোক)",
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
  const n = l.n || 1, per = qn(l.per) || 0;
  const thousand = Math.max(1, qty / 1000);
  switch (l.basis) {
    case "once":
      return { amount: r2(rate * n), sheets: 0 };
    case "copy":
      return { amount: r2(rate * qty), sheets: 0 };
    case "k":
      return { amount: r2(rate * n * Math.max(1, qty / (per || 1) / 1000)), sheets: 0 };
    case "forma":
      return { amount: r2(rate * fm), sheets: 0 };
    case "formak":
      return { amount: r2(rate * fm * thousand), sheets: 0 };
    case "ream": {
      const sheets = Math.max(0, Math.ceil((per > 0 ? (qty * n) / per : (fm * qty) / (qn(l.fps) || 1)) * (1 + (qn(l.waste) || 0) / 100) - 1e-9));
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
    return [{ lane: x.lane!, step: x.step!, name, basis: x.basis!, rate: num(x.rate, name), per: x.basis === "ream" || x.basis === "k" ? num(x.per, name) : "", waste: x.basis === "ream" ? num(x.waste, name) : "", on: x.on !== false,
      ...(Number.isInteger(x.rid) && x.rid! > 0 ? { rid: x.rid } : {}), ...(qn(x.fps) > 0 ? { fps: String(qn(x.fps)) } : {}), ...(Number.isInteger(x.n) && x.n! > 1 && x.n! <= 500 ? { n: x.n } : {}), ...(sheetOf(x.sheet) ? { sheet: x.sheet } : {}) }];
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
      showOthers: o.showOthers === true, validDays: num(o.validDays, "মেয়াদ"), mrp: num(o.mrp, "গায়ের দাম"), disc: num(o.disc, "গড় ছাড়"), roy: num(o.roy, "লেখকের সম্মানী"), geo: cleanGeo(o.geo),
    },
    bad,
  };
}

/* ───────── মাপ থেকে শিটের হিসাব ───────── */
export const SHEETS = ["23x36", "20x30", "22x28", "24x36", "25x36", "18x23", "28x40"];
export const sheetOf = (s: unknown): [number, number] | null => {
  const m = /^(\d{1,2}(?:\.\d)?)x(\d{1,2}(?:\.\d)?)$/.exec(String(s ?? ""));
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? [Number(m[1]), Number(m[2])] : null;
};
export const TYPES: Record<QType, { name: string; shape: QShape; sizes: [string, string, string][]; qty: number[] }> = {
  book: { name: "বই", shape: "book", sizes: [["5.5", "8.5", "সাধারণ বই"], ["7.25", "9.5", "বড় বই"], ["8.5", "11", "গাইড / খাতা"]], qty: [500, 1000, 2000, 3000] },
  cal: { name: "ক্যালেন্ডার", shape: "flat", sizes: [["17", "22", "বড়"], ["11", "17", "মাঝারি"], ["8.5", "11", "ছোট"]], qty: [300, 500, 1000, 2000] },
  leaf: { name: "লিফলেট / পোস্টার", shape: "flat", sizes: [["8.5", "11", "A4-এর মতো"], ["5.5", "8.5", "অর্ধেক"], ["11", "17", "বড়"], ["17", "22", "পোস্টার"]], qty: [1000, 2000, 5000, 10000] },
};
export const newGeo = (type: QType): QGeo => ({ type, w: TYPES[type].sizes[0][0], h: TYPES[type].sizes[0][1], leaves: 6, sides: 1 });
function cleanGeo(v: unknown): QGeo | null {
  const g = (v ?? {}) as Partial<QGeo>;
  if (!(String(g.type) in TYPES)) return null;
  const [w, h] = [qn(g.w), qn(g.h)];
  const int = (x: unknown, max: number) => Math.min(max, Math.max(1, Math.round(Number(x) || 1)));
  return { type: g.type!, w: w > 0 && w < 60 ? String(w) : "", h: h > 0 && h < 60 ? String(h) : "", leaves: int(g.leaves, 100), sides: int(g.sides, 2) };
}
export type QLay = { cols: number; rows: number; x: number; y: number; W: number; H: number; up: number; use: number };
/** এক শিটের এক পিঠে কয়টা বসে, দুই দিকে ঘুরিয়ে যেটা বেশি। fold: বইয়ের ফর্মা, তাই ভাঁজের জন্য ১, ২, ৪, ৮… */
function lay(w: number, h: number, sheet: string | undefined, fold: boolean): QLay {
  const [W, H] = sheetOf(sheet) ?? [23, 36];
  const f = (n: number) => (fold && n >= 1 ? 2 ** Math.floor(Math.log2(n)) : n);
  const g = (x: number, y: number) => ({ cols: f(Math.floor(W / x + 1e-9)), rows: f(Math.floor(H / y + 1e-9)), x, y });
  const [a, b] = [g(w, h), g(h, w)];
  const c = a.cols * a.rows >= b.cols * b.rows ? a : b;
  const up = c.cols * c.rows;
  return { ...c, W, H, up, use: (up * w * h * 100) / (W * H) };
}
const first = (lines: QLine[], lane: QLane, step: QStep) => lines.find((l) => l.lane === lane && l.step === step && l.on);
/** বইয়ের পুট (মিমি), আনুমানিক: কাগজের গ্রাম নামে লেখা থাকলে সেটা ধরে */
export function spineMm(lines: QLine[], pages: number): number {
  const gsm = Number(/(\d{2,3})/.exec((first(lines, "inner", "paper")?.name ?? "").replace(/[০-৯]/g, (d) => String(BN.indexOf(d))))?.[1]) || 75;
  return Math.max(1, Math.round((pages / 2) * gsm * 0.0013 + (/বোর্ড|হার্ড/.test(first(lines, "final", "bind")?.name ?? "") ? 4 : 0.5)));
}
export const coverWidth = (geo: QGeo, spine: number) => qn(geo.w) * 2 + spine / 25.4;
/** এই কাগজে এই জিনিস যেভাবে বসবে। মাপ লেখা না থাকলে null */
export function layFor(l: QLine, geo: QGeo, spine: number): QLay | null {
  const [w, h] = [qn(geo.w), qn(geo.h)];
  if (!(w > 0 && h > 0)) return null;
  if (geo.type !== "book") return lay(w + 0.25, h + 0.25, l.sheet, false);
  return l.lane === "cover" ? lay(coverWidth(geo, spine) + 0.25, h + 0.25, l.sheet, false) : lay(w + 0.25, h + 0.5, l.sheet, true);
}
/** মাপ, পৃষ্ঠা বা কাগজ বদলালে: এক শিটে কয় ফর্মা / কয়টা, আর কয় পাতা, সব লাইনে বসানো */
export function fitLines(lines: QLine[], geo: QGeo | null | undefined, pages: number, formaPages: number): QLine[] {
  // মাপ এখনো লেখা না হলে আগের হিসাব যেমন ছিল তেমনই
  if (!geo || !(qn(geo.w) > 0 && qn(geo.h) > 0)) return lines;
  const sp = spineMm(lines, pages);
  const n4 = (x: number) => (x > 0 ? String(Math.round(x * 10000) / 10000) : "");
  if (geo.type === "book")
    return lines.map((l) => {
      if (l.basis !== "ream" || l.lane === "final") return l;
      const up = layFor(l, geo, sp)?.up ?? 0;
      return l.lane === "cover" ? { ...l, per: n4(up) || l.per } : { ...l, per: "", fps: n4((up * 2) / formaPages) || undefined };
    });
  const paper = lines.find((l) => l.step === "paper" && l.basis === "ream" && l.on);
  const up = paper ? (layFor(paper, geo, 0)?.up ?? 0) : 0;
  const n = geo.type === "cal" ? geo.leaves : geo.sides;
  const many = n > 1 ? n : undefined;
  return lines.map((l) => {
    if (l.step === "paper" && l.basis === "ream") return { ...l, per: n4(layFor(l, geo, 0)?.up ?? 0) || l.per, n: geo.type === "cal" ? many : undefined };
    if (l.step === "plate") return { ...l, n: many };
    if (l.step === "print") return { ...l, n: many, per: l.basis === "k" ? n4(up) : "" };
    return l;
  });
}
/** যে কাগজে এই মাপ ধরেই না */
export const tooBig = (lines: QLine[], geo: QGeo | null | undefined, pages: number) => (geo ? lines.filter((l) => l.on && l.basis === "ream" && (geo.type === "book" || l.lane !== "cover") && layFor(l, geo, spineMm(lines, pages))?.up === 0) : []);

/* ───────── দরের আইটেম ───────── */
export const RATE_STEPS: { step: QStep; title: string; basis: QBasis; places: boolean }[] = [
  { step: "paper", title: "কাগজ", basis: "ream", places: true },
  { step: "plate", title: "প্লেট", basis: "forma", places: true },
  { step: "print", title: "ছাপা", basis: "formak", places: true },
  { step: "work", title: "ভাঁজ, সেলাই, লেমিনেশন ও অন্য কাজ", basis: "copy", places: true },
  { step: "bind", title: "বাঁধাই / শেষ ধাপ", basis: "copy", places: false },
  { step: "other", title: "পরিবহন ও অন্যান্য", basis: "once", places: false },
];
const C = (step: QStep, place: QPlace, basis: QBasis, names: string[]) => names.map((name) => ({ name, step, place, basis, rate: "", per: "", waste: "", sheet: SHEETS[0] }));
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
  ...C("bind", "any", "copy", ["বাঁধাই (পেপারব্যাক)", "বাঁধাই (বোর্ড)", "স্পাইরাল", "টিনের পট্টি", "কাটিং ও প্যাকিং"]),
  ...C("other", "any", "once", ["পরিবহন", "ডিজাইন"]),
];

/** আইটেমের দর লাইনে বসানো। "এক শিটে কয়টা" আইটেমে না থাকলে লাইনেরটা থাকে */
export const applyRate = (l: QLine, r: QRate): QLine => ({ ...l, rid: r.id > 0 ? r.id : undefined, name: r.name, basis: r.basis, rate: r.rate, sheet: r.basis === "ream" ? r.sheet : undefined, per: r.basis === "ream" ? r.per || (l.basis === "ream" ? l.per : "") : l.basis === r.basis ? l.per : "", waste: r.basis === "ream" ? r.waste || (l.basis === "ream" ? l.waste : "") : "" });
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
  const [rate, per, waste] = [qn(x.rate), x.basis === "ream" && x.place === "cover" ? qn(x.per) : 0, x.basis === "ream" ? qn(x.waste) : 0];
  if (Number.isNaN(rate)) return { error: `"${name}": দর সংখ্যায় লিখুন` };
  if (Number.isNaN(per) || per > 100000) return { error: `"${name}": এক শিটে কয়টা, সংখ্যায় লিখুন` };
  if (Number.isNaN(waste) || waste > 100) return { error: `"${name}": নষ্টের হার ০ থেকে ১০০-এর মধ্যে লিখুন` };
  const t = (n: number) => (n ? String(n) : "");
  const place = x.step === "bind" || x.step === "other" ? "any" : x.place === "inner" || x.place === "cover" ? x.place : "any";
  return { name, step: x.step!, place, basis: x.basis!, rate: t(rate), per: t(per), waste: t(waste), sheet: sheetOf(x.sheet) ? x.sheet! : SHEETS[0] };
}

/** দরের পাশে যা লেখা থাকে */
export const UNIT: Record<QBasis, string> = { once: "পুরো কাজে", copy: "প্রতি কপি", k: "প্রতি হাজার", forma: "প্রতি ফর্মা", formak: "ফর্মা, হাজারে", ream: "প্রতি রিম" };
/** লাইনের পাশে ছোট করে: কত রিম, কত ফর্মা */
export function lineInfo(l: QLine, qty: number, fm: number): string {
  const t = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  const n = l.n && l.n > 1 ? `${t(l.n)} × ` : "";
  switch (l.basis) {
    case "ream":
      return `${t(lineCost(l, qty, fm).sheets / 500)} রিম`;
    case "copy":
      return `${t(qty)} কপি`;
    case "forma":
      return `${t(fm)} ফর্মা`;
    case "formak":
      return `${t(fm)} ফর্মা × ${t(Math.max(1, qty / 1000))} হাজার`;
    case "k":
      return `${n}${t(Math.max(1, qty / (qn(l.per) || 1) / 1000))} হাজার`;
    default:
      return l.n && l.n > 1 ? `${t(l.n)} সেট` : "একবার";
  }
}
/** তালিকায় থাকলে সেগুলো, না থাকলে প্রচলিত নাম (দর ফাঁকা, আইডি ঋণাত্মক) */
export function choices(l: Pick<QLine, "lane" | "step">, rates: QRate[], shape: QShape): QRate[] {
  const real = ratesFor(l as QLine, rates, shape);
  if (real.length) return real;
  return ratesFor(l as QLine, COMMON_RATES.map((c, i) => ({ ...c, id: -i - 1 })), shape);
}
/** নতুন হিসাবের শুরুর লাইন: দরের তালিকা থেকে যা মেলে বসিয়ে, না মিললে প্রচলিত নাম (দর ফাঁকা) */
export function startLines(type: QType, rates: QRate[]): QLine[] {
  const shape = TYPES[type].shape;
  const common: QRate[] = COMMON_RATES.map((c, i) => ({ ...c, id: -i - 1 }));
  return DEFAULT_LINES[shape].map((d) => {
    const l = type === "cal" && d.step === "bind" ? { ...d, name: "স্পাইরাল", basis: "copy" as const } : d;
    const work = l.step === "work" || l.step === "other";
    const find = (all: QRate[]) => {
      const c = ratesFor(l, all, shape).filter((r) => (shape === "flat" ? l.step !== "bind" : l.lane !== "cover" || r.place === "cover"));
      const own = [...c.filter((r) => r.place === (shape === "flat" ? "cover" : l.lane)), ...c];
      return ratesFor(l, all, shape).find((r) => r.name === l.name) ?? (work ? undefined : (own.find((r) => qn(r.rate) > 0) ?? own[0]));
    };
    const hit = find(rates) ?? (l.step === "plate" ? undefined : find(common));
    const x = hit ? applyRate(l, hit) : l;
    // বাড়তি কাজ (স্পট, ফয়েল, পরিবহন…) শুরুতে বন্ধ, দরকার হলে চাপ দিয়ে চালু
    const extra = l.step === "other" || (l.step === "work" && (shape === "flat" || (l.lane === "cover" && !/^লেমিনেশন/.test(l.name))));
    return { ...x, on: !extra };
  });
}
/** ক্যালেন্ডার বা লিফলেটে "কভারের প্লেট" না দেখিয়ে শুধু "প্লেট" */
export const shownName = (name: string, shape: QShape) => (shape === "flat" ? name.replace(/^কভার(ের)?\s+/, "") : name);
/** ক্লায়েন্টের জন্য বিবরণ, যা বাছা হয়েছে তা থেকে */
export function autoSpec(lines: QLine[], geo: QGeo | null | undefined): string {
  const book = !geo || geo.type === "book";
  const on = (lane: QLane, step: QStep) => lines.filter((l) => l.lane === lane && l.step === step && l.on).map((l) => shownName(l.name, book ? "book" : "flat")).join(", ");
  return [
    geo && qn(geo.w) && qn(geo.h) ? `মাপ: ${qn(geo.w)} × ${qn(geo.h)} ইঞ্চি${geo.type === "cal" ? `, ${geo.leaves} পাতা` : geo.type === "leaf" ? (geo.sides > 1 ? ", দুই পিঠে ছাপা" : ", এক পিঠে ছাপা") : ""}` : "",
    on("inner", "paper") && `${book ? "ভিতরের কাগজ" : "কাগজ"}: ${on("inner", "paper")}`,
    book && (on("cover", "paper") || on("cover", "work")) ? `কভার: ${[on("cover", "paper"), on("cover", "work")].filter(Boolean).join(", ")}` : !book ? on("inner", "work") : "",
    on("final", "bind") && `${book ? "বাঁধাই" : "শেষ কাজ"}: ${on("final", "bind")}`,
  ].filter(Boolean).join("\n");
}
