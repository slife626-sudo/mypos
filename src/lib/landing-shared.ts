/**
 * ল্যান্ডিং পেইজের গঠন — বিল্ডার (ব্রাউজার), ওয়েবসাইট আর সেভের যাচাই (সার্ভার) তিন জায়গাতেই এই এক ফাইল।
 *
 *   পেইজ → সেকশন → কলাম → এলিমেন্ট
 *
 * নতুন এলিমেন্ট যোগ করতে: ১) নিচের ELEMENTS-এ একটা এন্ট্রি, ২) app/shop/_lp/Render.tsx-এ তার চেহারা।
 * এডিটরের ফর্ম আর সেভের যাচাই এই তালিকা থেকে নিজে নিজেই হয়।
 */

// ───────────────────────── ঘরের ধরন ─────────────────────────
export type Props = Record<string, unknown>;
export type Opt = readonly [value: string, label: string];
export type Fld = {
  k: string;
  l: string;
  t: "text" | "area" | "rich" | "color" | "img" | "num" | "sel" | "seg" | "bool" | "icon" | "link" | "item" | "items" | "list" | "date" | "cat" | "camp" | "section" | "align" | "pixel";
  d?: unknown;
  opts?: readonly Opt[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  ph?: string;
  hint?: string;
  /** "list"-এর প্রতিটা সারির ঘর */
  of?: readonly Fld[];
  /** কখন দেখাবে */
  on?: (p: Props) => boolean;
  /** "চেহারা" ট্যাবে যাবে (না দিলে "লেখা ও তথ্য") */
  look?: boolean;
};

export type El = { id: string; t: string; p: Props; s: Props };
export type Col = { id: string; w: number; s: Props; els: El[] };
export type Sec = { id: string; name: string; s: Props; cols: Col[] };
export type LpDoc = { v: 1; theme: Theme; opts: Props; secs: Sec[] };
export type Theme = {
  pr: string;
  ac: string;
  bg: string;
  sf: string;
  tx: string;
  mu: string;
  fh: string;
  fb: string;
  rad: number;
  btn: string;
  w: number;
  fs: number;
};

export const LIMITS = { secs: 60, cols: 6, els: 40, list: 40, bytes: 600_000 };

// ───────────────────────── থিম ─────────────────────────
export const FONTS: readonly Opt[] = [
  ["serif", "নোটো সেরিফ (ওয়েবসাইটের ফন্ট)"],
  ["sans", "নোটো সান্স"],
  ["hind", "হিন্দ শিলিগুড়ি"],
  ["anek", "অনেক বাংলা"],
  ["baloo", "বালু দা (গোলগাল)"],
  ["tiro", "তিরো বাংলা (বইয়ের মতো)"],
  ["galada", "গালাডা (হাতের লেখা)"],
];
export const THEME_FIELDS: readonly Fld[] = [
  { k: "pr", l: "মূল রং", t: "color", d: "#134621" },
  { k: "ac", l: "নজরকাড়া রং (বোতাম, ছাড়)", t: "color", d: "#F26A30" },
  { k: "bg", l: "পেইজের পটভূমি", t: "color", d: "#ffffff" },
  { k: "sf", l: "হালকা অংশের পটভূমি", t: "color", d: "#f3f6f4" },
  { k: "tx", l: "লেখার রং", t: "color", d: "#1d2a22" },
  { k: "mu", l: "ছোট লেখার রং", t: "color", d: "#5d6b63" },
  { k: "fh", l: "শিরোনামের ফন্ট", t: "sel", d: "serif", opts: FONTS },
  { k: "fb", l: "সাধারণ লেখার ফন্ট", t: "sel", d: "serif", opts: FONTS },
  { k: "fs", l: "লেখার মাপ", t: "num", d: 17, min: 14, max: 22, unit: "px" },
  { k: "rad", l: "কোণার গোলভাব", t: "num", d: 12, min: 0, max: 32, unit: "px" },
  {
    k: "btn",
    l: "বোতামের আকার",
    t: "seg",
    d: "round",
    opts: [
      ["square", "চৌকো"],
      ["round", "গোল কোণা"],
      ["pill", "ক্যাপসুল"],
    ],
  },
  { k: "w", l: "পেইজের চওড়া", t: "num", d: 1100, min: 720, max: 1400, step: 20, unit: "px" },
];

export type Palette = { name: string; pr: string; ac: string; bg: string; sf: string; tx: string; mu: string };
export const PALETTES: readonly Palette[] = [
  { name: "সবুজ ও কমলা", pr: "#134621", ac: "#f26a30", bg: "#ffffff", sf: "#f3f6f4", tx: "#1d2a22", mu: "#5d6b63" },
  { name: "নীল ও হলুদ", pr: "#123a73", ac: "#f5b301", bg: "#ffffff", sf: "#f1f5fb", tx: "#17233a", mu: "#5a6780" },
  { name: "মেরুন ও সোনালি", pr: "#6d1a2b", ac: "#c9962b", bg: "#fffdf9", sf: "#f8f0e6", tx: "#2f1a1c", mu: "#7a6362" },
  { name: "লাল অফার", pr: "#b3131b", ac: "#ffc21a", bg: "#ffffff", sf: "#fff3f2", tx: "#2a1414", mu: "#7b5f5f" },
  { name: "ফিরোজা", pr: "#0b5d63", ac: "#ef7d4a", bg: "#ffffff", sf: "#eef7f6", tx: "#12292b", mu: "#54696b" },
  { name: "বেগুনি", pr: "#4b2a86", ac: "#f0567a", bg: "#ffffff", sf: "#f5f1fb", tx: "#241a38", mu: "#685f7d" },
  { name: "গোলাপি শিশুতোষ", pr: "#c72c6a", ac: "#2aa7a1", bg: "#fffafc", sf: "#fdeef4", tx: "#3a1a28", mu: "#7d5f6c" },
  { name: "আকাশি শিশুতোষ", pr: "#1273b8", ac: "#ff8a3c", bg: "#fbfeff", sf: "#e8f5fd", tx: "#14293a", mu: "#57707f" },
  { name: "কফি", pr: "#4a3222", ac: "#c8722c", bg: "#fffcf8", sf: "#f4ebe1", tx: "#2c2019", mu: "#75665a" },
  { name: "রাতের কালো", pr: "#e2b34b", ac: "#e2b34b", bg: "#12161c", sf: "#1c222b", tx: "#eef1f5", mu: "#9ca7b4" },
  { name: "গাঢ় সবুজ রাত", pr: "#57c08a", ac: "#f2c14e", bg: "#0c1f17", sf: "#143026", tx: "#eaf5ef", mu: "#9bb8aa" },
  { name: "সাদাকালো", pr: "#16181b", ac: "#d62828", bg: "#ffffff", sf: "#f4f4f5", tx: "#16181b", mu: "#63676e" },
];

/** রঙের ঘরে থিমের রং বাছলে (pr, ac…) থিম বদলালে সেটাও বদলায় */
export const TOKENS: readonly Opt[] = [
  ["pr", "মূল রং"],
  ["ac", "নজরকাড়া"],
  ["tx", "লেখা"],
  ["mu", "ছোট লেখা"],
  ["bg", "পটভূমি"],
  ["sf", "হালকা"],
];
const isToken = (v: string): v is "pr" | "ac" | "tx" | "mu" | "bg" | "sf" => TOKENS.some(([t]) => t === v);
/** রঙের মান → CSS */
export const css = (v: unknown): string | undefined => {
  const x = String(v ?? "");
  return !x ? undefined : isToken(x) ? `var(--l-${x})` : x;
};
export const hexOf = (v: unknown, th: Theme): string => {
  const x = String(v ?? "");
  return isToken(x) ? String(th[x]) : x;
};
/** এই রঙের উপর কোন রঙের লেখা ভালো পড়া যাবে */
export function ink(v: unknown, th: Theme): string {
  const h = hexOf(v, th);
  if (!/^#[0-9a-f]{6}/i.test(h)) return "#ffffff";
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  // সাদা আর গাঢ় — যেটার সাথে পার্থক্য বেশি (সাদাকে সামান্য এগিয়ে রাখা, কমলা/লাল বোতামে সাদাই মানায়)
  return (1.05 / (lum + 0.05)) * 2 >= (lum + 0.05) / 0.06 ? "#ffffff" : "#16181b";
}

// ───────────────────────── বারবার লাগা ঘর ─────────────────────────
const ACTIONS: readonly Opt[] = [
  ["order", "অর্ডার ফর্মে যাবে"],
  ["sec", "এই পেইজের একটা সেকশনে যাবে"],
  ["url", "একটা লিংক খুলবে"],
  ["buy", "বই কার্টে দিয়ে চেকআউটে যাবে"],
  ["call", "ফোন করবে"],
  ["wa", "WhatsApp খুলবে"],
];
export const actionFields = (pre = ""): Fld[] => {
  const a = `${pre}act`;
  return [
    { k: a, l: "চাপ দিলে কী হবে", t: "sel", d: "order", opts: ACTIONS },
    { k: `${pre}sec`, l: "কোন সেকশন", t: "section", d: "", on: (p) => p[a] === "sec" },
    { k: `${pre}url`, l: "লিংক", t: "link", d: "", ph: "/offers বা https://…", on: (p) => p[a] === "url" },
    { k: `${pre}item`, l: "কোন বই", t: "item", d: 0, on: (p) => p[a] === "buy" },
    { k: `${pre}tel`, l: "নম্বর (খালি = সাইটের নম্বর)", t: "text", d: "", max: 20, on: (p) => p[a] === "call" || p[a] === "wa" },
    { k: `${pre}msg`, l: "WhatsApp-এ আগে থেকে লেখা বার্তা", t: "text", d: "", max: 200, on: (p) => p[a] === "wa" },
  ];
};
const SHADOW: readonly Opt[] = [
  ["", "নেই"],
  ["s", "হালকা"],
  ["m", "মাঝারি"],
  ["l", "বেশি"],
];
const HIDE: readonly Opt[] = [
  ["", "সবখানে দেখাবে"],
  ["m", "মোবাইলে লুকাবে"],
  ["d", "কম্পিউটারে লুকাবে"],
];
const COLS = (d: number, max = 6): Fld => ({ k: "cols", l: "এক সারিতে কয়টা (কম্পিউটার)", t: "num", d, min: 1, max, look: true });
const MCOLS = (d: number): Fld => ({ k: "mcols", l: "এক সারিতে কয়টা (মোবাইল)", t: "num", d, min: 1, max: 3, look: true });

// ───────────────────────── সেকশন ও কলামের চেহারা ─────────────────────────
const SHAPES: readonly Opt[] = [
  ["", "সোজা"],
  ["wave", "ঢেউ"],
  ["curve", "বাঁকা"],
  ["slant", "তেরছা"],
  ["teeth", "খাঁজকাটা"],
];
export const SEC_FIELDS: readonly Fld[] = [
  {
    k: "bgt",
    l: "পটভূমি",
    t: "seg",
    d: "none",
    opts: [
      ["none", "নেই"],
      ["color", "রং"],
      ["grad", "দুই রং"],
      ["img", "ছবি"],
    ],
  },
  { k: "bg", l: "রং", t: "color", d: "sf", on: (p) => p.bgt === "color" || p.bgt === "grad" },
  { k: "bg2", l: "দ্বিতীয় রং", t: "color", d: "pr", on: (p) => p.bgt === "grad" },
  { k: "ang", l: "রং মেশার দিক", t: "num", d: 135, min: 0, max: 360, step: 15, unit: "°", on: (p) => p.bgt === "grad" },
  { k: "img", l: "পটভূমির ছবি", t: "img", d: "", on: (p) => p.bgt === "img" },
  { k: "ov", l: "ছবির উপর রঙের পর্দা", t: "color", d: "#0b1a12", on: (p) => p.bgt === "img" },
  { k: "ovo", l: "পর্দা কতটা গাঢ়", t: "num", d: 55, min: 0, max: 95, step: 5, unit: "%", on: (p) => p.bgt === "img" },
  {
    k: "pat",
    l: "নকশা",
    t: "sel",
    d: "",
    opts: [
      ["", "নেই"],
      ["dots", "ফোঁটা"],
      ["grid", "গ্রাফ কাগজ"],
      ["star", "আট কোণা তারা (ইসলামী)"],
      ["lines", "তেরছা দাগ"],
    ],
  },
  { k: "tx", l: "লেখার রং (খালি = নিজে ঠিক হবে)", t: "color", d: "" },
  { k: "pt", l: "উপরে ফাঁকা", t: "num", d: 56, min: 0, max: 200, step: 4, unit: "px" },
  { k: "pb", l: "নিচে ফাঁকা", t: "num", d: 56, min: 0, max: 200, step: 4, unit: "px" },
  {
    k: "w",
    l: "চওড়া",
    t: "seg",
    d: "",
    opts: [
      ["narrow", "সরু"],
      ["", "সাধারণ"],
      ["wide", "চওড়া"],
      ["full", "পুরো"],
    ],
  },
  { k: "gap", l: "কলামের মাঝে ফাঁকা", t: "num", d: 32, min: 0, max: 96, step: 4, unit: "px" },
  {
    k: "va",
    l: "কলামগুলো উপর-নিচে",
    t: "seg",
    d: "center",
    opts: [
      ["start", "উপরে"],
      ["center", "মাঝে"],
      ["end", "নিচে"],
      ["stretch", "সমান"],
    ],
  },
  {
    k: "mh",
    l: "কমপক্ষে কত উঁচু",
    t: "sel",
    d: "",
    opts: [
      ["", "ভেতরের জিনিস অনুযায়ী"],
      ["50", "পর্দার অর্ধেক"],
      ["75", "পর্দার বেশিরভাগ"],
      ["100", "পুরো পর্দা"],
    ],
  },
  { k: "top", l: "উপরের কিনারা", t: "sel", d: "", opts: SHAPES },
  { k: "topc", l: "উপরের কিনারার রং", t: "color", d: "bg", on: (p) => Boolean(p.top) },
  { k: "bot", l: "নিচের কিনারা", t: "sel", d: "", opts: SHAPES },
  { k: "botc", l: "নিচের কিনারার রং", t: "color", d: "bg", on: (p) => Boolean(p.bot) },
  {
    k: "mob",
    l: "মোবাইলে কলামগুলো",
    t: "sel",
    d: "1",
    opts: [
      ["1", "একটার নিচে একটা"],
      ["rev", "একটার নিচে একটা, উল্টো ক্রমে"],
      ["2", "পাশাপাশি দুইটা"],
      ["keep", "কম্পিউটারের মতোই"],
    ],
  },
  { k: "hide", l: "কোথায় দেখাবে", t: "sel", d: "", opts: HIDE },
];

export const COL_FIELDS: readonly Fld[] = [
  { k: "al", l: "ভেতরের সব কোন পাশে", t: "align", d: "" },
  { k: "bg", l: "কলামের পটভূমি", t: "color", d: "" },
  { k: "tx", l: "লেখার রং (খালি = নিজে ঠিক হবে)", t: "color", d: "" },
  { k: "pad", l: "ভেতরে ফাঁকা", t: "num", d: 0, min: 0, max: 80, step: 4, unit: "px" },
  { k: "rad", l: "কোণার গোলভাব", t: "num", d: 0, min: 0, max: 48, step: 2, unit: "px" },
  { k: "bw", l: "বর্ডার", t: "num", d: 0, min: 0, max: 8, unit: "px" },
  { k: "bc", l: "বর্ডারের রং", t: "color", d: "pr", on: (p) => Number(p.bw) > 0 },
  { k: "sh", l: "ছায়া", t: "seg", d: "", opts: SHADOW },
  { k: "gap", l: "এলিমেন্টের মাঝে ফাঁকা", t: "num", d: 16, min: 0, max: 64, step: 2, unit: "px" },
  {
    k: "va",
    l: "ভেতরের জিনিস উপর-নিচে",
    t: "seg",
    d: "start",
    opts: [
      ["start", "উপরে"],
      ["center", "মাঝে"],
      ["end", "নিচে"],
    ],
  },
];

/** প্রতিটা এলিমেন্টের সাধারণ চেহারা */
export const EL_FIELDS: readonly Fld[] = [
  { k: "al", l: "কোন পাশে (খালি = কলামের মতো)", t: "align", d: "" },
  { k: "mw", l: "সর্বোচ্চ চওড়া", t: "num", d: 100, min: 20, max: 100, step: 5, unit: "%" },
  { k: "mt", l: "উপরে বাড়তি ফাঁকা", t: "num", d: 0, min: -80, max: 120, step: 4, unit: "px" },
  { k: "mb", l: "নিচে বাড়তি ফাঁকা", t: "num", d: 0, min: -80, max: 120, step: 4, unit: "px" },
  { k: "bg", l: "পেছনের রং", t: "color", d: "" },
  { k: "pad", l: "ভেতরে ফাঁকা", t: "num", d: 0, min: 0, max: 60, step: 4, unit: "px" },
  { k: "rad", l: "কোণার গোলভাব", t: "num", d: 0, min: 0, max: 48, step: 2, unit: "px" },
  {
    k: "an",
    l: "আসার অ্যানিমেশন",
    t: "sel",
    d: "",
    opts: [
      ["", "নেই"],
      ["fade", "আস্তে ভেসে ওঠা"],
      ["up", "নিচ থেকে"],
      ["left", "বাম থেকে"],
      ["right", "ডান থেকে"],
      ["zoom", "ছোট থেকে বড়"],
    ],
  },
  { k: "hide", l: "কোথায় দেখাবে", t: "sel", d: "", opts: HIDE },
];

// ───────────────────────── পেইজের সেটিং ─────────────────────────
export const OPT_FIELDS: readonly Fld[] = [
  { k: "head", l: "ওয়েবসাইটের হেডার ও মেনু দেখাবে", t: "bool", d: false },
  { k: "foot", l: "ওয়েবসাইটের ফুটার দেখাবে", t: "bool", d: true },
  { k: "nav", l: "মোবাইলের নিচের মেনু দেখাবে", t: "bool", d: false },
  { k: "wa", l: "মোবাইলে ভাসমান WhatsApp বোতাম", t: "bool", d: true },
  { k: "bar", l: "মোবাইলে নিচে লেগে থাকা অর্ডার বোতাম", t: "bool", d: false },
  { k: "barNote", l: "বোতামের পাশের লেখা", t: "text", d: "", max: 60, ph: "যেমন: মাত্র ৳ ৪৫০", on: (p) => Boolean(p.bar) },
  { k: "barText", l: "বোতামের লেখা", t: "text", d: "অর্ডার করুন", max: 40, on: (p) => Boolean(p.bar) },
  ...actionFields("bar_").map((f) => ({ ...f, on: (p: Props) => Boolean(p.bar) && (f.on ? f.on(p) : true) })),
  { k: "seoTitle", l: "গুগল ও শেয়ারের শিরোনাম (খালি = পেইজের নাম)", t: "text", d: "", max: 150 },
  { k: "seoDesc", l: "গুগল ও শেয়ারের বর্ণনা", t: "area", d: "", max: 300 },
  { k: "seoImg", l: "ফেসবুকে শেয়ার করলে যে ছবি আসবে (১২০০×৬৩০)", t: "img", d: "" },
  { k: "pixel", l: "এই পেইজের আলাদা Facebook Pixel ID", t: "pixel", d: "", ph: "খালি = সাইট সেটিংয়েরটা" },
  { k: "noindex", l: "গুগলে যেন না আসে", t: "bool", d: false },
];

// ───────────────────────── এলিমেন্ট ─────────────────────────
export type ElDef = { t: string; bn: string; icon: string; group: "basic" | "book" | "promo"; f: readonly Fld[]; s?: Props };

const IMG_RATIO: readonly Opt[] = [
  ["", "ছবির নিজের মাপ"],
  ["1/1", "চারকোনা"],
  ["4/3", "৪:৩"],
  ["16/9", "১৬:৯ (চওড়া)"],
  ["3/4", "৩:৪ (লম্বা)"],
  ["2/3", "২:৩ (বইয়ের মতো)"],
];
const CARD: readonly Opt[] = [
  ["plain", "খোলা"],
  ["card", "কার্ড"],
  ["line", "বর্ডার"],
  ["tint", "হালকা রং"],
];
const N = (k: string, l: string, d: number, min: number, max: number, unit = "px", step = 1): Fld => ({ k, l, t: "num", d, min, max, unit, step, look: true });
const C = (k: string, l: string, d = ""): Fld => ({ k, l, t: "color", d, look: true });
const SOURCE: readonly Opt[] = [
  ["manual", "হাতে বাছাই করা বই"],
  ["category", "একটা ক্যাটাগরির বই"],
  ["campaign", "একটা ক্যাম্পেইনের বই"],
  ["new", "নতুন বই"],
  ["bestseller", "বেস্টসেলার"],
  ["featured", "ফিচার্ড"],
  ["preorder", "প্রি-অর্ডার"],
];

export const ELEMENTS: readonly ElDef[] = [
  // ── সাধারণ ──
  {
    t: "heading",
    bn: "শিরোনাম",
    icon: "type-h1",
    group: "basic",
    f: [
      { k: "text", l: "লেখা", t: "area", d: "এখানে শিরোনাম লিখুন", max: 400, hint: "*তারা* চিহ্নের ভেতরের লেখা আলাদা রঙে দেখাবে" },
      {
        k: "tag",
        l: "গুরুত্ব (গুগলের জন্য)",
        t: "seg",
        d: "h2",
        opts: [
          ["h1", "মূল"],
          ["h2", "বড়"],
          ["h3", "ছোট"],
        ],
      },
      N("fs", "মাপ", 36, 14, 110),
      N("mfs", "মোবাইলে মাপ (০ = নিজে ঠিক হবে)", 0, 0, 80),
      {
        k: "fw",
        l: "মোটা",
        t: "seg",
        d: "700",
        look: true,
        opts: [
          ["400", "পাতলা"],
          ["600", "মাঝারি"],
          ["700", "মোটা"],
        ],
      },
      C("c", "রং"),
      C("hc", "*তারা* দেওয়া লেখার রং", "ac"),
      {
        k: "hs",
        l: "*তারা* দেওয়া লেখার ধরন",
        t: "sel",
        d: "c",
        look: true,
        opts: [
          ["c", "শুধু রং"],
          ["mark", "হাইলাইটার"],
          ["line", "নিচে দাগ"],
          ["box", "রঙিন বাক্স"],
        ],
      },
      N("lh", "লাইনের উচ্চতা", 130, 90, 200, "%", 5),
    ],
  },
  {
    t: "text",
    bn: "লেখা",
    icon: "text-paragraph",
    group: "basic",
    f: [
      { k: "html", l: "লেখা", t: "rich", d: "<p>এখানে বিস্তারিত লিখুন।</p>", max: 20000 },
      N("fs", "মাপ (০ = থিমের মাপ)", 0, 0, 40),
      C("c", "রং"),
      N("lh", "লাইনের উচ্চতা", 175, 110, 240, "%", 5),
    ],
  },
  {
    t: "image",
    bn: "ছবি",
    icon: "image",
    group: "basic",
    f: [
      { k: "src", l: "ছবি", t: "img", d: "" },
      { k: "alt", l: "ছবিতে কী আছে (গুগল ও দৃষ্টিহীনদের জন্য)", t: "text", d: "", max: 200 },
      { k: "url", l: "ছবিতে চাপলে যে লিংক খুলবে (ঐচ্ছিক)", t: "link", d: "" },
      N("w", "চওড়া", 100, 10, 100, "%", 5),
      { k: "ar", l: "আকার", t: "sel", d: "", opts: IMG_RATIO, look: true },
      { k: "r", l: "গোল কোণা", t: "num", d: 12, min: 0, max: 200, unit: "px", look: true },
      { k: "sh", l: "ছায়া", t: "seg", d: "", opts: SHADOW, look: true },
      {
        k: "fx",
        l: "ভঙ্গি",
        t: "sel",
        d: "",
        look: true,
        opts: [
          ["", "সাধারণ"],
          ["book", "খাড়া বইয়ের মতো (3D)"],
          ["tilt", "একটু কাত"],
          ["float", "ভাসমান (নড়বে)"],
        ],
      },
    ],
  },
  {
    t: "button",
    bn: "বোতাম",
    icon: "hand-index-thumb",
    group: "basic",
    f: [
      { k: "text", l: "বোতামের লেখা", t: "text", d: "এখনই অর্ডার করুন", max: 80 },
      ...actionFields(),
      { k: "icon", l: "আইকন", t: "icon", d: "" },
      { k: "note", l: "বোতামের নিচে ছোট লেখা", t: "text", d: "", max: 120 },
      {
        k: "v",
        l: "ধরন",
        t: "seg",
        d: "solid",
        look: true,
        opts: [
          ["solid", "ভরাট"],
          ["line", "বর্ডার"],
          ["soft", "হালকা"],
          ["link", "শুধু লেখা"],
        ],
      },
      C("c", "রং", "ac"),
      C("tc", "লেখার রং (খালি = নিজে ঠিক হবে)"),
      {
        k: "sz",
        l: "মাপ",
        t: "seg",
        d: "m",
        look: true,
        opts: [
          ["s", "ছোট"],
          ["m", "মাঝারি"],
          ["l", "বড়"],
        ],
      },
      { k: "full", l: "পুরো চওড়া", t: "bool", d: false, look: true },
      {
        k: "fx",
        l: "নজর কাড়ার জন্য",
        t: "sel",
        d: "",
        look: true,
        opts: [
          ["", "নেই"],
          ["pulse", "আলতো কাঁপবে"],
          ["shine", "আলো ঝলকাবে"],
        ],
      },
    ],
  },
  {
    t: "list",
    bn: "আইকনসহ তালিকা",
    icon: "list-check",
    group: "basic",
    f: [
      {
        k: "items",
        l: "লাইন",
        t: "list",
        d: [{ text: "প্রথম কথা" }, { text: "দ্বিতীয় কথা" }, { text: "তৃতীয় কথা" }],
        of: [
          { k: "text", l: "লেখা", t: "text", d: "", max: 300 },
          { k: "icon", l: "আলাদা আইকন (ঐচ্ছিক)", t: "icon", d: "" },
        ],
      },
      { k: "icon", l: "সবগুলোর আইকন", t: "icon", d: "check-circle-fill" },
      C("ic", "আইকনের রং", "ac"),
      C("c", "লেখার রং"),
      N("fs", "মাপ (০ = থিমের মাপ)", 0, 0, 32),
      COLS(1, 4),
    ],
  },
  {
    t: "badge",
    bn: "ছোট লেবেল",
    icon: "tag",
    group: "basic",
    f: [
      { k: "text", l: "লেখা", t: "text", d: "নতুন প্রকাশিত", max: 80 },
      { k: "icon", l: "আইকন", t: "icon", d: "" },
      C("bg", "রং", "ac"),
      C("c", "লেখার রং (খালি = নিজে ঠিক হবে)"),
      N("fs", "মাপ", 14, 10, 32),
      {
        k: "shp",
        l: "আকার",
        t: "seg",
        d: "pill",
        look: true,
        opts: [
          ["pill", "ক্যাপসুল"],
          ["square", "চৌকো"],
          ["ribbon", "ফিতা"],
        ],
      },
    ],
  },
  {
    t: "divider",
    bn: "দাগ",
    icon: "hr",
    group: "basic",
    f: [
      {
        k: "v",
        l: "ধরন",
        t: "sel",
        d: "line",
        opts: [
          ["line", "সোজা দাগ"],
          ["dash", "কাটা কাটা"],
          ["dots", "ফোঁটা"],
          ["star", "মাঝে তারা"],
        ],
      },
      C("c", "রং", "ac"),
      N("w", "চওড়া", 100, 5, 100, "%", 5),
      N("h", "মোটা", 2, 1, 12),
    ],
  },
  {
    t: "spacer",
    bn: "ফাঁকা জায়গা",
    icon: "arrows-expand",
    group: "basic",
    f: [{ k: "h", l: "উচ্চতা", t: "num", d: 32, min: 4, max: 300, step: 4, unit: "px" }],
  },
  {
    t: "video",
    bn: "ইউটিউব ভিডিও",
    icon: "play-btn",
    group: "basic",
    f: [
      { k: "url", l: "ইউটিউবের লিংক", t: "link", d: "", ph: "https://youtu.be/…" },
      { k: "title", l: "ভিডিওর নাম", t: "text", d: "ভিডিও", max: 150 },
      { k: "r", l: "গোল কোণা", t: "num", d: 12, min: 0, max: 40, unit: "px", look: true },
    ],
  },
  {
    t: "gallery",
    bn: "ছবির গ্যালারি",
    icon: "images",
    group: "basic",
    f: [
      {
        k: "items",
        l: "ছবি",
        t: "list",
        d: [],
        of: [
          { k: "src", l: "ছবি", t: "img", d: "" },
          { k: "cap", l: "নিচের লেখা", t: "text", d: "", max: 120 },
        ],
      },
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "grid",
        look: true,
        opts: [
          ["grid", "গ্রিড"],
          ["slide", "পাশে সরে"],
        ],
      },
      COLS(3),
      MCOLS(2),
      { k: "ar", l: "ছবির আকার", t: "sel", d: "1/1", opts: IMG_RATIO, look: true },
    ],
  },
  {
    t: "table",
    bn: "তথ্যের ছক",
    icon: "table",
    group: "basic",
    f: [
      {
        k: "items",
        l: "সারি",
        t: "list",
        d: [
          { a: "লেখক", b: "লেখকের নাম" },
          { a: "পৃষ্ঠা", b: "২০০" },
        ],
        of: [
          { k: "a", l: "নাম", t: "text", d: "", max: 120 },
          { k: "b", l: "মান", t: "text", d: "", max: 300 },
        ],
      },
      { k: "z", l: "এক সারি পরপর হালকা রং", t: "bool", d: true, look: true },
    ],
  },
  {
    t: "quote",
    bn: "উদ্ধৃতি",
    icon: "quote",
    group: "basic",
    f: [
      { k: "ar", l: "আরবি (ঐচ্ছিক)", t: "area", d: "", max: 1500 },
      { k: "text", l: "লেখা", t: "area", d: "এখানে উদ্ধৃতি লিখুন", max: 1500 },
      { k: "by", l: "কার / কোথা থেকে", t: "text", d: "", max: 150 },
      {
        k: "v",
        l: "ধরন",
        t: "seg",
        d: "bar",
        look: true,
        opts: [
          ["bar", "পাশে দাগ"],
          ["card", "কার্ড"],
          ["big", "বড় লেখা"],
        ],
      },
      C("c", "দাগ/চিহ্নের রং", "ac"),
    ],
  },
  {
    t: "logo",
    bn: "ওয়েবসাইটের লোগো",
    icon: "shop",
    group: "basic",
    f: [
      { k: "name", l: "নামসহ", t: "bool", d: true },
      { k: "go", l: "চাপলে হোমপেইজে যাবে", t: "bool", d: true },
      N("h", "উচ্চতা", 44, 20, 120),
    ],
  },
  // ── বই ও অর্ডার ──
  {
    t: "product",
    bn: "একটা বই (বড় করে)",
    icon: "book",
    group: "book",
    f: [
      { k: "item", l: "বই", t: "item", d: 0 },
      { k: "title", l: "নাম (খালি = বইয়ের নাম)", t: "text", d: "", max: 200 },
      { k: "note", l: "নামের নিচে লেখা", t: "area", d: "", max: 600 },
      { k: "by", l: "লেখক ও প্রকাশনী দেখাবে", t: "bool", d: true },
      { k: "btn", l: "বোতামের লেখা", t: "text", d: "এখনই কিনুন", max: 60 },
      // "item" ঘরটা উপরেই আছে — "কার্টে দিয়ে চেকআউট" মানে এই বইটাই
      ...actionFields()
        .filter((f) => f.k !== "item")
        .map((f) => (f.k === "act" ? { ...f, d: "buy" } : f)),
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "side",
        look: true,
        opts: [
          ["side", "পাশে ছবি"],
          ["top", "উপরে ছবি"],
        ],
      },
      N("iw", "ছবির চওড়া", 220, 80, 480, "px", 10),
    ],
  },
  {
    t: "products",
    bn: "অনেক বই",
    icon: "grid-3x3-gap",
    group: "book",
    f: [
      { k: "src", l: "কোন বইগুলো", t: "sel", d: "new", opts: SOURCE },
      { k: "items", l: "বই বাছুন", t: "items", d: [], on: (p) => p.src === "manual" },
      { k: "cat", l: "ক্যাটাগরি", t: "cat", d: 0, on: (p) => p.src === "category" },
      { k: "camp", l: "ক্যাম্পেইন", t: "camp", d: 0, on: (p) => p.src === "campaign" },
      {
        k: "sort",
        l: "ক্রম",
        t: "sel",
        d: "",
        on: (p) => p.src !== "manual",
        opts: [
          ["", "নিজে থেকে"],
          ["newest", "নতুন আগে"],
          ["bestseller", "বেশি বিক্রি আগে"],
          ["price_asc", "দাম কম থেকে বেশি"],
          ["price_desc", "দাম বেশি থেকে কম"],
          ["name", "নাম অনুযায়ী"],
        ],
      },
      { k: "n", l: "কয়টা বই", t: "num", d: 8, min: 1, max: 40, on: (p) => p.src !== "manual" },
      { k: "stock", l: "শুধু স্টকে আছে এমন", t: "bool", d: true, on: (p) => p.src !== "manual" },
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "grid",
        look: true,
        opts: [
          ["grid", "গ্রিড"],
          ["slide", "পাশে সরে"],
          ["row", "তালিকা"],
        ],
      },
      COLS(4),
      MCOLS(2),
      { k: "card", l: "কার্ডের ধরন", t: "seg", d: "card", opts: CARD, look: true },
      { k: "btn", l: "কেনার বোতাম দেখাবে", t: "bool", d: true, look: true },
      { k: "who", l: "লেখকের নাম দেখাবে", t: "bool", d: true, look: true },
    ],
  },
  {
    t: "price",
    bn: "দাম",
    icon: "cash-coin",
    group: "book",
    f: [
      { k: "item", l: "বই (দাম নিজে আসবে)", t: "item", d: 0, hint: "বই না বাছলে নিচের হাতে লেখা দাম দেখাবে" },
      { k: "old", l: "আগের দাম", t: "num", d: 0, min: 0, max: 1000000, on: (p) => !Number(p.item) },
      { k: "now", l: "এখনকার দাম", t: "num", d: 0, min: 0, max: 1000000, on: (p) => !Number(p.item) },
      { k: "label", l: "সামনের লেখা", t: "text", d: "অফার মূল্য", max: 60 },
      { k: "save", l: "কত টাকা বাঁচল দেখাবে", t: "bool", d: true },
      N("fs", "দামের মাপ", 44, 18, 110),
      C("c", "রং", "ac"),
    ],
  },
  {
    t: "order",
    bn: "অর্ডার ফর্ম",
    icon: "bag-check",
    group: "book",
    f: [
      { k: "items", l: "কোন বইয়ের অর্ডার নেবে", t: "items", d: [], hint: "একাধিক দিলে কাস্টমার বেছে নিতে পারবে" },
      {
        k: "mode",
        l: "একাধিক বই থাকলে",
        t: "sel",
        d: "multi",
        opts: [
          ["multi", "যতগুলো ইচ্ছা নিতে পারবে"],
          ["one", "যেকোনো একটা বাছবে (যেমন প্যাকেজ)"],
        ],
      },
      { k: "all", l: "শুরুতে সব বইয়ে টিক দেওয়া থাকবে", t: "bool", d: false, on: (p) => p.mode === "multi" },
      { k: "title", l: "ফর্মের শিরোনাম", t: "text", d: "অর্ডার করতে নিচের ফর্মটি পূরণ করুন", max: 150 },
      { k: "btn", l: "বোতামের লেখা", t: "text", d: "অর্ডার নিশ্চিত করুন", max: 60 },
      { k: "note", l: "\"কিছু বলার থাকলে\" ঘর দেখাবে", t: "bool", d: false },
      { k: "done", l: "অর্ডারের পর ধন্যবাদ বার্তা (খালি = সাইট সেটিংয়ের লেখা)", t: "area", d: "", max: 500 },
      C("c", "বোতামের রং", "ac"),
      { k: "card", l: "ফর্মের ধরন", t: "seg", d: "card", opts: CARD, look: true },
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "two",
        look: true,
        opts: [
          ["two", "দুই কলাম"],
          ["one", "এক কলাম"],
        ],
      },
    ],
  },
  {
    t: "look",
    bn: "একটু পড়ে দেখুন",
    icon: "eyeglasses",
    group: "book",
    f: [
      { k: "item", l: "বই", t: "item", d: 0, hint: "আইটেমে Look inside PDF বা Drive লিংক দেওয়া থাকতে হবে" },
      { k: "text", l: "বোতামের লেখা", t: "text", d: "একটু পড়ে দেখুন", max: 60 },
      C("c", "রং", "pr"),
    ],
  },
  // ── প্রচার ──
  {
    t: "countdown",
    bn: "কাউন্টডাউন",
    icon: "stopwatch",
    group: "promo",
    f: [
      {
        k: "by",
        l: "কখন শেষ",
        t: "seg",
        d: "date",
        opts: [
          ["date", "তারিখ দেব"],
          ["camp", "ক্যাম্পেইন থেকে"],
        ],
      },
      { k: "end", l: "শেষের তারিখ ও সময় (ঢাকা)", t: "date", d: "", on: (p) => p.by === "date" },
      { k: "camp", l: "ক্যাম্পেইন", t: "camp", d: 0, on: (p) => p.by === "camp" },
      { k: "label", l: "উপরের লেখা", t: "text", d: "অফার শেষ হতে বাকি", max: 100 },
      { k: "over", l: "সময় শেষ হলে যা দেখাবে", t: "text", d: "অফারের সময় শেষ হয়ে গেছে", max: 150 },
      {
        k: "v",
        l: "ধরন",
        t: "seg",
        d: "box",
        look: true,
        opts: [
          ["box", "বাক্স"],
          ["ring", "গোল"],
          ["flat", "শুধু লেখা"],
        ],
      },
      C("c", "রং", "pr"),
      N("fs", "মাপ", 32, 16, 72),
    ],
  },
  {
    t: "features",
    bn: "বৈশিষ্ট্য",
    icon: "stars",
    group: "promo",
    f: [
      {
        k: "items",
        l: "বৈশিষ্ট্য",
        t: "list",
        d: [
          { icon: "truck", title: "দ্রুত ডেলিভারি", text: "সারা বাংলাদেশে" },
          { icon: "cash-coin", title: "ক্যাশ অন ডেলিভারি", text: "বই হাতে পেয়ে টাকা দিন" },
          { icon: "patch-check", title: "আসল বই", text: "সরাসরি প্রকাশনী থেকে" },
        ],
        of: [
          { k: "icon", l: "আইকন", t: "icon", d: "star" },
          { k: "title", l: "শিরোনাম", t: "text", d: "", max: 120 },
          { k: "text", l: "লেখা", t: "area", d: "", max: 500 },
          { k: "img", l: "আইকনের বদলে ছবি (ঐচ্ছিক)", t: "img", d: "" },
        ],
      },
      COLS(3),
      MCOLS(1),
      { k: "card", l: "কার্ডের ধরন", t: "seg", d: "card", opts: CARD, look: true },
      {
        k: "v",
        l: "আইকন কোথায়",
        t: "seg",
        d: "top",
        look: true,
        opts: [
          ["top", "উপরে"],
          ["side", "পাশে"],
        ],
      },
      C("ic", "আইকনের রং", "pr"),
      N("is", "আইকনের মাপ", 30, 16, 90),
    ],
  },
  {
    t: "stats",
    bn: "সংখ্যা",
    icon: "bar-chart",
    group: "promo",
    f: [
      {
        k: "items",
        l: "সংখ্যা",
        t: "list",
        d: [
          { n: "২০০", l: "পৃষ্ঠা" },
          { n: "১২", l: "অধ্যায়" },
        ],
        of: [
          { k: "n", l: "সংখ্যা", t: "text", d: "", max: 30 },
          { k: "l", l: "কিসের", t: "text", d: "", max: 80 },
        ],
      },
      C("c", "সংখ্যার রং", "pr"),
      N("fs", "সংখ্যার মাপ", 44, 18, 100),
      MCOLS(2),
    ],
  },
  {
    t: "steps",
    bn: "ধাপ",
    icon: "list-ol",
    group: "promo",
    f: [
      {
        k: "items",
        l: "ধাপ",
        t: "list",
        d: [
          { title: "ফর্ম পূরণ করুন", text: "নাম, মোবাইল ও ঠিকানা দিন" },
          { title: "আমরা ফোন করব", text: "অর্ডার নিশ্চিত করা হবে" },
          { title: "বই পৌঁছে যাবে", text: "হাতে পেয়ে টাকা দিন" },
        ],
        of: [
          { k: "title", l: "শিরোনাম", t: "text", d: "", max: 120 },
          { k: "text", l: "লেখা", t: "area", d: "", max: 400 },
        ],
      },
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "row",
        look: true,
        opts: [
          ["row", "পাশাপাশি"],
          ["col", "উপর-নিচে"],
        ],
      },
      C("c", "নম্বরের রং", "pr"),
    ],
  },
  {
    t: "reviews",
    bn: "পাঠকের মতামত",
    icon: "chat-quote",
    group: "promo",
    f: [
      {
        k: "by",
        l: "মতামত কোথা থেকে",
        t: "seg",
        d: "item",
        opts: [
          ["item", "বইয়ের রিভিউ থেকে"],
          ["manual", "নিজে লিখব"],
        ],
      },
      { k: "item", l: "কোন বইয়ের অনুমোদিত রিভিউ", t: "item", d: 0, on: (p) => p.by === "item" },
      { k: "n", l: "কয়টা", t: "num", d: 6, min: 1, max: 24, on: (p) => p.by === "item" },
      {
        k: "items",
        l: "মতামত",
        t: "list",
        d: [],
        on: (p) => p.by === "manual",
        hint: "শুধু আসল পাঠকের মতামত লিখুন",
        of: [
          { k: "name", l: "নাম", t: "text", d: "", max: 80 },
          { k: "sub", l: "পরিচয়", t: "text", d: "", max: 80 },
          { k: "text", l: "মতামত", t: "area", d: "", max: 800 },
          { k: "star", l: "তারা (০ = দেখাবে না)", t: "num", d: 5, min: 0, max: 5 },
          { k: "img", l: "ছবি / স্ক্রিনশট", t: "img", d: "" },
        ],
      },
      {
        k: "v",
        l: "সাজানো",
        t: "seg",
        d: "grid",
        look: true,
        opts: [
          ["grid", "গ্রিড"],
          ["slide", "পাশে সরে"],
        ],
      },
      COLS(3, 4),
      { k: "card", l: "কার্ডের ধরন", t: "seg", d: "card", opts: CARD, look: true },
    ],
  },
  {
    t: "faq",
    bn: "প্রশ্ন ও উত্তর",
    icon: "question-circle",
    group: "promo",
    f: [
      {
        k: "items",
        l: "প্রশ্ন",
        t: "list",
        d: [
          { q: "কত দিনে বই পাব?", a: "এখানে উত্তর লিখুন।" },
          { q: "টাকা কীভাবে দেব?", a: "এখানে উত্তর লিখুন।" },
        ],
        of: [
          { k: "q", l: "প্রশ্ন", t: "text", d: "", max: 250 },
          { k: "a", l: "উত্তর", t: "area", d: "", max: 1500 },
        ],
      },
      { k: "open", l: "প্রথমটা খোলা থাকবে", t: "bool", d: true },
      { k: "card", l: "ধরন", t: "seg", d: "line", opts: CARD, look: true },
      C("c", "চিহ্নের রং", "ac"),
    ],
  },
  {
    t: "marquee",
    bn: "চলন্ত লেখা",
    icon: "text-wrap",
    group: "promo",
    f: [
      { k: "text", l: "লেখা", t: "text", d: "সারা দেশে ক্যাশ অন ডেলিভারি", max: 300 },
      N("sec", "এক চক্করে কত সেকেন্ড", 20, 6, 80, "সে."),
      N("fs", "মাপ", 18, 12, 60),
      C("c", "রং"),
    ],
  },
];

export const elDef = (t: string) => ELEMENTS.find((e) => e.t === t);

// ───────────────────────── নতুন বানানো ─────────────────────────
export const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
export const defaults = (f: readonly Fld[]): Props => Object.fromEntries(f.map((x) => [x.k, structuredClone(x.d ?? "")]));
/** শুধু যা সাধারণের চেয়ে আলাদা তা দিলেই চলে */
export function newEl(t: string, p: Props = {}, s: Props = {}): El {
  const d = elDef(t);
  return { id: uid(), t, p: { ...defaults(d?.f ?? []), ...p }, s: { ...defaults(EL_FIELDS), ...s } };
}
export const newCol = (els: El[] = [], w = 1, s: Props = {}): Col => ({ id: uid(), w, s: { ...defaults(COL_FIELDS), ...s }, els });
export const newSec = (cols: Col[], s: Props = {}, name = ""): Sec => ({ id: uid(), name, s: { ...defaults(SEC_FIELDS), ...s }, cols });
export const defaultTheme = (): Theme => defaults(THEME_FIELDS) as unknown as Theme;
export const newDoc = (secs: Sec[] = [], theme: Partial<Theme> = {}, opts: Props = {}): LpDoc => ({
  v: 1,
  theme: { ...defaultTheme(), ...theme },
  opts: { ...defaults(OPT_FIELDS), ...opts },
  secs,
});
/** কপি: সব id নতুন; সেকশনের id বদলালে ভেতরের "এই সেকশনে যাও" বোতামও ঠিক থাকে */
export const cloneEl = (e: El): El => ({ ...structuredClone(e), id: uid() });
export const cloneCol = (c: Col): Col => ({ ...structuredClone(c), id: uid(), els: c.els.map(cloneEl) });
export const cloneSec = (s: Sec): Sec => ({ ...structuredClone(s), id: uid(), cols: s.cols.map(cloneCol) });
export function cloneDoc(d: LpDoc): LpDoc {
  const map = new Map<string, string>();
  const secs = d.secs.map((s) => {
    const n = cloneSec(s);
    map.set(s.id, n.id);
    return n;
  });
  for (const s of secs)
    for (const c of s.cols)
      for (const e of c.els) if (typeof e.p.sec === "string" && map.has(e.p.sec)) e.p.sec = map.get(e.p.sec)!;
  const opts = structuredClone(d.opts);
  if (typeof opts.bar_sec === "string" && map.has(opts.bar_sec)) opts.bar_sec = map.get(opts.bar_sec)!;
  return { v: 1, theme: { ...d.theme }, opts, secs };
}

export function eachEl(d: LpDoc, f: (e: El) => void) {
  for (const s of d.secs) for (const c of s.cols) c.els.forEach(f);
}

/** পেইজের মূল বই: অর্ডার ফর্ম বা "একটা বই" থেকে */
export function mainItem(d: LpDoc): number {
  let id = 0;
  eachEl(d, (e) => {
    if (id) return;
    if (e.t === "order" && Array.isArray(e.p.items)) id = Number(e.p.items[0]) || 0;
    else if (["product", "price"].includes(e.t)) id = Number(e.p.item) || 0;
  });
  return id;
}

// ───────────────────────── যাচাই (সেভের আগে সার্ভারে) ─────────────────────────
const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** ছবি/লিংকে এমন কিছু নয় যা CSS বা HTML ভেঙে দেয় */
const cleanUrl = (v: unknown) => {
  const x = String(v ?? "").trim().slice(0, 1000);
  return /^(https?:\/\/|\/(?!\/))[^\s"'()<>\\]*$/i.test(x) ? x : "";
};
const cleanLink = (v: unknown) => {
  const x = String(v ?? "").trim().slice(0, 1000);
  return /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)[^\s"'<>\\]*$/i.test(x) ? x : "";
};

const TAGS = new Set(["p", "div", "br", "b", "strong", "i", "em", "u", "s", "span", "a", "ul", "ol", "li", "h3", "h4", "blockquote"]);
const STYLES = new Set(["color", "background-color", "font-size", "font-weight", "font-style", "text-align", "text-decoration", "text-decoration-line"]);
/** লেখার ঘরের HTML: শুধু অনুমোদিত ট্যাগ ও স্টাইল রেখে নতুন করে বানানো (বাকি সব বাদ) */
export function cleanRich(raw: unknown, max = 20000): string {
  const src = String(raw ?? "")
    .slice(0, max * 2)
    .replace(/<(script|style|iframe|svg|math|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, "");
  const out: string[] = [];
  const open: string[] = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[<>]|[^<>]+/gi;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const [all, close, name, attrs] = m;
    if (!name) {
      if (!all.startsWith("<!--")) out.push(all === "<" ? "&lt;" : all === ">" ? "&gt;" : all);
      continue;
    }
    let tag = name.toLowerCase();
    if (tag === "font") tag = "span";
    if (!TAGS.has(tag)) continue;
    if (tag === "br") {
      out.push("<br>");
      continue;
    }
    if (close) {
      const i = open.lastIndexOf(tag);
      if (i < 0) continue;
      while (open.length > i) out.push(`</${open.pop()}>`);
      continue;
    }
    const attr = (n: string) => {
      const a = new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
      return (a?.[1] ?? a?.[2] ?? "").replace(/&quot;/g, "'").replace(/&amp;/g, "&");
    };
    const st = attr("style")
      .split(";")
      .map((x) => {
        const i = x.indexOf(":");
        return [x.slice(0, i).trim().toLowerCase(), x.slice(i + 1).trim()] as const;
      })
      .filter(([k, v]) => STYLES.has(k) && /^[#\w\s.,%()-]{1,60}$/.test(v) && !/url|expression|var/i.test(v))
      .map(([k, v]) => `${k}:${v}`);
    const fc = name.toLowerCase() === "font" ? attr("color") : "";
    if (HEX.test(fc)) st.push(`color:${fc}`);
    const href = tag === "a" ? cleanLink(attr("href")) : "";
    out.push(`<${tag}${href ? ` href="${href.replace(/&/g, "&amp;")}"` : ""}${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ""}${st.length ? ` style="${st.join(";")}"` : ""}>`);
    open.push(tag);
  }
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join("");
}

/** Facebook Pixel ID: শুধু সংখ্যা (বাংলা অঙ্কও চলে); খালি = "" ; ভুল হলে null */
export function pixelId(v: unknown): string | null {
  const x = String(v ?? "")
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/\s/g, "");
  return x === "" || /^\d{8,20}$/.test(x) ? x : null;
}

const obj = (v: unknown): Props => (v && typeof v === "object" && !Array.isArray(v) ? (v as Props) : {});
const posInt = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0;
};

function cleanVal(f: Fld, v: unknown): unknown {
  if (v === undefined || v === null) return structuredClone(f.d ?? "");
  switch (f.t) {
    case "text":
      return String(v).replace(/[\u0000-\u001f]+/g, " ").slice(0, f.max ?? 200);
    case "area":
      return String(v).replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").slice(0, f.max ?? 1000);
    case "rich":
      return cleanRich(v, f.max);
    case "color": {
      const x = String(v);
      return x === "" || isToken(x) || HEX.test(x) ? x : (f.d ?? "");
    }
    case "img":
      return cleanUrl(v);
    case "link":
      return cleanLink(v);
    case "num": {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(f.min ?? 0, Math.min(f.max ?? 9999, Math.round(n * 100) / 100)) : (f.d ?? 0);
    }
    case "sel":
    case "seg":
      return (f.opts ?? []).some(([o]) => o === String(v)) ? String(v) : (f.d ?? "");
    case "align":
      return ["", "left", "center", "right"].includes(String(v)) ? String(v) : "";
    case "bool":
      return v === true;
    case "icon":
      return String(v).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    case "pixel":
      return pixelId(v) ?? "";
    case "section":
      return /^[a-z0-9]{4,16}$/.test(String(v)) ? String(v) : "";
    case "item":
    case "cat":
    case "camp":
      return posInt(v);
    case "items":
      return [...new Set((Array.isArray(v) ? v : []).map(posInt).filter(Boolean))].slice(0, LIMITS.list);
    case "date":
      return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v)) ? String(v) : "";
    case "list":
      return (Array.isArray(v) ? v : []).slice(0, LIMITS.list).map((x) => cleanProps(f.of ?? [], x));
  }
}
export function cleanProps(fields: readonly Fld[], raw: unknown): Props {
  const r = obj(raw);
  return Object.fromEntries(fields.map((f) => [f.k, cleanVal(f, r[f.k])]));
}

/** ব্রাউজার থেকে আসা পেইজ: অচেনা সব বাদ, প্রতিটা মান নিজের ধরনে */
export function cleanDoc(raw: unknown): LpDoc {
  const r = obj(raw);
  const seen = new Set<string>();
  const id = (v: unknown) => {
    let x = String(v ?? "");
    if (!/^[a-z0-9]{4,16}$/.test(x) || seen.has(x)) x = uid();
    seen.add(x);
    return x;
  };
  const arr = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).map(obj);
  const theme = cleanProps(THEME_FIELDS, r.theme) as unknown as Theme;
  // থিমের রং খালি বা আরেকটা থিম-রঙের নাম হতে পারে না
  const dt = defaultTheme();
  for (const k of ["pr", "ac", "bg", "sf", "tx", "mu"] as const) if (!HEX.test(theme[k])) theme[k] = dt[k];
  return {
    v: 1,
    theme,
    opts: cleanProps(OPT_FIELDS, r.opts),
    secs: arr(r.secs, LIMITS.secs).map((s) => ({
      id: id(s.id),
      name: String(s.name ?? "").slice(0, 80),
      s: cleanProps(SEC_FIELDS, s.s),
      cols: arr(s.cols, LIMITS.cols).map((c) => ({
        id: id(c.id),
        w: Math.max(1, Math.min(12, Math.round((Number(c.w) || 1) * 10) / 10)),
        s: cleanProps(COL_FIELDS, c.s),
        els: arr(c.els, LIMITS.els)
          .filter((e) => elDef(String(e.t)))
          .map((e) => ({ id: id(e.id), t: String(e.t), p: cleanProps(elDef(String(e.t))!.f, e.p), s: cleanProps(EL_FIELDS, e.s) })),
      })),
    })),
  };
}

// ───────────────────────── পেইজের সাথে লাগা ডাটা (দাম, ছবি, রিভিউ) ─────────────────────────
export type LpItem = {
  id: number;
  name: string;
  image: string | null;
  mrp: number;
  price: number;
  discount: number;
  who: string;
  inStock: boolean;
  preorder: boolean;
  upcoming: boolean;
  variantCount: number;
};
export type LpVariant = { id: number; label: string; mrp: number; price: number; ok: boolean };
export type LpProduct = LpItem & { by: string; variants: LpVariant[]; ok: boolean; look: { kind: "pdf" | "drive"; src: string } | null };
export type LpReview = { name: string; rating: number; body: string };
export type LpSite = { name: string; logo: string; hotline: string; whatsapp: string; pixel?: string };
export type LpShop = { zones: { name: string; charge: number }[]; freeOver: number; bkash: string; orderNote: string };
export type LpData = {
  /** "অনেক বই" এলিমেন্টের id → বইগুলো */
  lists: Record<string, LpItem[]>;
  /** আইটেমের id → পুরো তথ্য */
  products: Record<number, LpProduct>;
  camps: Record<number, { title: string; endsAt: string | null; live: boolean }>;
  reviews: Record<number, LpReview[]>;
  site: LpSite;
  shop: LpShop;
};

/** এই অংশ বদলালে তবেই ডাটা আবার আনতে হয় (লেখা/রং বদলালে নয়) */
export function dataNeeds(d: LpDoc) {
  const lists: { id: string; p: Props }[] = [];
  const products = new Set<number>();
  const camps = new Set<number>();
  const reviews = new Set<number>();
  const add = (v: unknown) => posInt(v) && products.add(posInt(v));
  eachEl(d, (e) => {
    const p = e.p;
    if (e.t === "products") lists.push({ id: e.id, p: { src: p.src, items: p.items, cat: p.cat, camp: p.camp, sort: p.sort, n: p.n, stock: p.stock } });
    if (["product", "price", "look"].includes(e.t)) add(p.item);
    if (e.t === "order" && Array.isArray(p.items)) p.items.slice(0, 20).forEach(add);
    if (p.act === "buy") add(p.item);
    if (e.t === "countdown" && p.by === "camp" && posInt(p.camp)) camps.add(posInt(p.camp));
    if (e.t === "reviews" && p.by === "item" && posInt(p.item)) reviews.add(posInt(p.item));
  });
  if (d.opts.bar && d.opts.bar_act === "buy") add(d.opts.bar_item);
  return { lists, products: [...products].sort((a, b) => a - b), camps: [...camps].sort((a, b) => a - b), reviews: [...reviews].sort((a, b) => a - b) };
}

export const tk = (n: number) => `৳ ${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
