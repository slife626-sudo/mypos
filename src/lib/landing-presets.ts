import { newCol, newDoc, newEl, newSec, PALETTES, type El, type LpDoc, type LpProduct, type Props, type Sec, type Theme } from "./landing-shared";

/**
 * রেডি সেকশন আর পুরো পেইজের টেমপ্লেট — বিল্ডারের বাঁ পাশে আর "নতুন পেইজ"-এ।
 * আরও যোগ করতে SECTION_PRESETS বা PAGE_TEMPLATES-এ একটা এন্ট্রি দিলেই হয়।
 */

// ছোট করে লেখার জন্য
const H = (text: string, p: Props = {}, s: Props = {}): El => newEl("heading", { text, ...p }, s);
const T = (text: string, p: Props = {}, s: Props = {}): El => newEl("text", { html: text.startsWith("<") ? text : `<p>${text}</p>`, ...p }, s);
const B = (text: string, p: Props = {}, s: Props = {}): El => newEl("button", { text, ...p }, s);
const mid = { al: "center" };
const head = (title: string, sub = ""): El[] => [H(title, { fs: 34 }), ...(sub ? [T(sub, {}, { mw: 70 })] : [])];

/** টেমপ্লেটে বসানোর বই (নতুন পেইজে বাছা হলে) */
export type Seed = LpProduct | null;
const name = (b: Seed) => b?.name ?? "বইয়ের নাম এখানে";
const id = (b: Seed) => b?.id ?? 0;
const cover = (b: Seed, p: Props = {}, s: Props = {}) => newEl("image", { src: b?.image ?? "", alt: b?.name ?? "", w: 70, fx: "book", r: 4, ...p }, { al: "center", ...s });

export type SectionPreset = { key: string; bn: string; group: string; make: (b: Seed) => Sec };
export const PRESET_GROUPS = ["খালি লেআউট", "শুরুর অংশ", "বই ও অফার", "তথ্য ও ভরসা", "অর্ডার"] as const;

/** কলামের ভাগ — খালি সেকশন */
export const RATIOS: readonly { w: number[]; bn: string }[] = [
  { w: [1], bn: "এক কলাম" },
  { w: [1, 1], bn: "সমান দুই" },
  { w: [2, 1], bn: "বাঁয়ে বড়" },
  { w: [1, 2], bn: "ডানে বড়" },
  { w: [1, 1, 1], bn: "সমান তিন" },
  { w: [1, 2, 1], bn: "মাঝে বড়" },
  { w: [1, 1, 1, 1], bn: "সমান চার" },
  { w: [3, 1], bn: "বাঁয়ে অনেক বড়" },
  { w: [1, 3], bn: "ডানে অনেক বড়" },
  { w: [1, 1, 1, 1, 1, 1], bn: "সমান ছয়" },
];
export const blankSec = (w: number[]) => newSec(w.map((x) => newCol([], x)), { va: "start" });

export const SECTION_PRESETS: readonly SectionPreset[] = [
  // ── শুরুর অংশ ──
  {
    key: "hero-book",
    bn: "বইয়ের প্রচ্ছদ ও অর্ডার বোতাম",
    group: "শুরুর অংশ",
    make: (b) =>
      newSec(
        [
          newCol(
            [
              newEl("badge", { text: "নতুন প্রকাশিত" }),
              H(name(b), { tag: "h1", fs: 54, lh: 125 }),
              ...(b?.who ? [T(`<p>${[b.who, b.by].filter(Boolean).join(" · ")}</p>`, { fs: 19 })] : []),
              T("বইটি কাদের জন্য আর পড়লে কী পাওয়া যাবে, দুই-তিন লাইনে এখানে লিখুন।", { fs: 19 }),
              newEl("price", { item: id(b), c: "" }),
              B("এখনই অর্ডার করুন", { sz: "l" }),
            ],
            1.25,
            { gap: 18 },
          ),
          newCol([cover(b)], 1),
        ],
        { bgt: "color", bg: "pr", pt: 76, pb: 76, gap: 48, pat: "star", mob: "rev" },
        "শুরুর অংশ",
      ),
  },
  {
    key: "hero-center",
    bn: "মাঝখানে বড় শিরোনাম",
    group: "শুরুর অংশ",
    make: (b) =>
      newSec(
        [
          newCol(
            [
              H(b ? `*${b.name}*` : "এক লাইনে আপনার *মূল কথা*", { tag: "h1", fs: 60, lh: 125, hs: "mark" }),
              T("কী দিচ্ছেন আর কেন দরকার, সহজ ভাষায় এখানে লিখুন।", { fs: 20 }, { mw: 70 }),
              B("অর্ডার করুন", { sz: "l" }),
            ],
            1,
            { ...mid, gap: 22 },
          ),
        ],
        { bgt: "color", bg: "sf", pt: 92, pb: 92, w: "", pat: "dots" },
        "শুরুর অংশ",
      ),
  },
  {
    key: "hero-photo",
    bn: "পেছনে ছবি, উপরে লেখা",
    group: "শুরুর অংশ",
    make: (b) =>
      newSec(
        [
          newCol(
            [
              H(b ? b.name : "ছবির উপরে শিরোনাম", { tag: "h1", fs: 58, lh: 125 }),
              T("ডান পাশের \"চেহারা\" থেকে নিজের ছবি বসান।", { fs: 19 }),
              B("অর্ডার করুন", { sz: "l" }, { mt: 8 }),
            ],
            1.4,
            { gap: 18 },
          ),
          newCol([], 1),
        ],
        { bgt: "img", ov: "pr", ovo: 70, mh: "75", va: "center" },
        "শুরুর অংশ",
      ),
  },
  {
    key: "hero-offer",
    bn: "অফার ও কাউন্টডাউন",
    group: "শুরুর অংশ",
    make: (b) =>
      newSec(
        [
          newCol(
            [
              newEl("badge", { text: "সীমিত সময়ের অফার", shp: "ribbon", fs: 16 }),
              H(b ? b.name : "অফারের নাম *এখানে*", { tag: "h1", fs: 56, lh: 125 }),
              newEl("countdown", { c: "ac", fs: 34 }),
              B("অফারটি নিন", { sz: "l", fx: "shine" }, { mt: 8 }),
            ],
            1,
            { ...mid, gap: 22 },
          ),
        ],
        { bgt: "grad", bg: "pr", bg2: "#000000", ang: 160, pt: 80, pb: 88, pat: "lines", bot: "teeth" },
        "শুরুর অংশ",
      ),
  },
  {
    key: "topbar",
    bn: "উপরে লোগো ও কল বোতাম",
    group: "শুরুর অংশ",
    make: () =>
      newSec([newCol([newEl("logo")], 2), newCol([B("কল করুন", { act: "call", icon: "telephone-fill", sz: "s", c: "pr" })], 1, { al: "right" })], { pt: 12, pb: 12, mob: "keep", gap: 12 }, "লোগো"),
  },
  {
    key: "marquee",
    bn: "চলন্ত লেখার ফিতা",
    group: "শুরুর অংশ",
    make: () => newSec([newCol([newEl("marquee")])], { bgt: "color", bg: "ac", pt: 10, pb: 10, w: "full" }, "চলন্ত লেখা"),
  },
  // ── বই ও অফার ──
  {
    key: "about-book",
    bn: "বইটিতে যা আছে",
    group: "বই ও অফার",
    make: (b) =>
      newSec(
        [
          newCol([cover(b, { fx: "tilt", w: 62, sh: "l" })], 1),
          newCol(
            [
              H("বইটিতে যা আছে", { fs: 34 }),
              newEl("list", { items: ["প্রথম বিষয়", "দ্বিতীয় বিষয়", "তৃতীয় বিষয়", "চতুর্থ বিষয়"].map((text) => ({ text, icon: "" })) }),
              newEl("look", { item: id(b) }, { mt: 8 }),
            ],
            1.3,
          ),
        ],
        { gap: 52 },
        "বই সম্পর্কে",
      ),
  },
  {
    key: "book-specs",
    bn: "বইয়ের তথ্যের ছক",
    group: "বই ও অফার",
    make: (b) =>
      newSec(
        [
          newCol([H("বইটির তথ্য", { fs: 32 }), T("বই সম্পর্কে আরও কিছু বলার থাকলে এখানে লিখুন।")], 1),
          newCol(
            [
              newEl("table", {
                items: [
                  { a: "বই", b: name(b) },
                  { a: "লেখক", b: b?.who || "লেখকের নাম" },
                  { a: "প্রকাশনী", b: b?.by || "প্রকাশনীর নাম" },
                  { a: "পৃষ্ঠা", b: "" },
                  { a: "বাঁধাই", b: "" },
                ],
              }),
            ],
            1.4,
          ),
        ],
        { bgt: "color", bg: "sf", va: "start", gap: 48 },
        "বইয়ের তথ্য",
      ),
  },
  {
    key: "one-product",
    bn: "একটা বই (কার্টসহ)",
    group: "বই ও অফার",
    make: (b) => newSec([newCol([newEl("product", { item: id(b) })])], { w: "narrow" }, "একটা বই"),
  },
  {
    key: "books-grid",
    bn: "বইয়ের গ্রিড",
    group: "বই ও অফার",
    make: () => newSec([newCol([...head("আমাদের বই").map((e) => ({ ...e, s: { ...e.s, al: "center" } })), newEl("products", {}, { mt: 12 })])], {}, "বইয়ের গ্রিড"),
  },
  {
    key: "books-slide",
    bn: "বইয়ের সারি (পাশে সরে)",
    group: "বই ও অফার",
    make: () => newSec([newCol([H("বেস্টসেলার বই", { fs: 32 }), newEl("products", { src: "bestseller", v: "slide", n: 12 })])], { bgt: "color", bg: "sf" }, "বইয়ের সারি"),
  },
  {
    key: "price-box",
    bn: "দামের বাক্স",
    group: "বই ও অফার",
    make: (b) =>
      newSec(
        [
          newCol(
            [H("অফার মূল্যে সংগ্রহ করুন", { fs: 30 }), newEl("price", { item: id(b), fs: 60 }), newEl("countdown", { v: "flat", fs: 28 }), B("অর্ডার করুন", { sz: "l", full: true, fx: "shine" })],
            1,
            { ...mid, bg: "sf", pad: 40, rad: 20, bw: 3, bc: "ac", gap: 20 },
          ),
        ],
        { w: "narrow" },
        "দামের বাক্স",
      ),
  },
  // ── তথ্য ও ভরসা ──
  {
    key: "features",
    bn: "কেন আমাদের থেকে নেবেন",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([...head("কেন আমাদের থেকে নেবেন"), newEl("features", {}, { mt: 12 })], 1, mid)], { bgt: "color", bg: "sf" }, "বৈশিষ্ট্য"),
  },
  {
    key: "split",
    bn: "পাশে ছবি, পাশে লেখা",
    group: "তথ্য ও ভরসা",
    make: () =>
      newSec(
        [
          newCol([H("এই অংশের শিরোনাম", { fs: 34 }), T("<p>এখানে বিস্তারিত লিখুন।</p><p>আলাদা অনুচ্ছেদও দেওয়া যায়।</p>"), B("আরও জানুন", { v: "line", c: "pr", act: "url" })], 1),
          newCol([newEl("image", { ar: "4/3", r: 16 })], 1),
        ],
        { gap: 52, mob: "rev" },
        "ছবি ও লেখা",
      ),
  },
  {
    key: "author",
    bn: "লেখক পরিচিতি",
    group: "তথ্য ও ভরসা",
    make: (b) =>
      newSec(
        [newCol([newEl("image", { ar: "1/1", r: 200, w: 80 }, mid)], 1), newCol([newEl("badge", { text: "লেখক পরিচিতি", c: "", bg: "pr" }), H(b?.who || "লেখকের নাম", { fs: 34 }), T("লেখকের পরিচয় ও অন্যান্য বইয়ের কথা এখানে লিখুন।")], 2)],
        { bgt: "color", bg: "sf", gap: 44 },
        "লেখক পরিচিতি",
      ),
  },
  {
    key: "stats",
    bn: "সংখ্যার সারি",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([newEl("stats", { c: "", items: [{ n: "২০০", l: "পৃষ্ঠা" }, { n: "১২", l: "অধ্যায়" }, { n: "৩", l: "খণ্ড" }] })])], { bgt: "color", bg: "pr", pt: 44, pb: 44 }, "সংখ্যা"),
  },
  {
    key: "quote",
    bn: "উদ্ধৃতি",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([newEl("quote", { v: "big", text: "বই থেকে একটা সুন্দর লাইন এখানে দিন।", by: "বইয়ের নাম, পৃষ্ঠা" })])], { w: "narrow" }, "উদ্ধৃতি"),
  },
  {
    key: "video",
    bn: "ভিডিও",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([...head("ভিডিওতে দেখুন"), newEl("video", {}, { mt: 8 })], 1, mid)], { w: "narrow" }, "ভিডিও"),
  },
  {
    key: "gallery",
    bn: "ভেতরের পাতার ছবি",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([...head("ভেতরের কয়েকটা পাতা"), newEl("gallery", { ar: "3/4", cols: 4 }, { mt: 8 })], 1, mid)], {}, "গ্যালারি"),
  },
  {
    key: "reviews",
    bn: "পাঠকের মতামত",
    group: "তথ্য ও ভরসা",
    make: (b) => newSec([newCol([...head("পাঠকরা যা বলছেন"), newEl("reviews", { item: id(b) }, { mt: 8 })], 1, mid)], { bgt: "color", bg: "sf" }, "মতামত"),
  },
  {
    key: "faq",
    bn: "প্রশ্ন ও উত্তর",
    group: "তথ্য ও ভরসা",
    make: () => newSec([newCol([H("সাধারণ প্রশ্ন", { fs: 34 }, mid), newEl("faq", {}, { mt: 8 })])], { w: "narrow" }, "প্রশ্ন ও উত্তর"),
  },
  // ── অর্ডার ──
  {
    key: "steps",
    bn: "কীভাবে অর্ডার করবেন",
    group: "অর্ডার",
    make: () => newSec([newCol([H("যেভাবে অর্ডার করবেন", { fs: 32 }, mid), newEl("steps", {}, { mt: 16 })])], {}, "অর্ডারের ধাপ"),
  },
  {
    key: "order",
    bn: "অর্ডার ফর্ম",
    group: "অর্ডার",
    make: (b) => newSec([newCol([newEl("order", { items: b ? [b.id] : [] })])], { bgt: "color", bg: "sf", pt: 64, pb: 72 }, "অর্ডার ফর্ম"),
  },
  {
    key: "cta",
    bn: "শেষে বড় বোতাম",
    group: "অর্ডার",
    make: () =>
      newSec(
        [newCol([H("আজই সংগ্রহ করুন", { fs: 40 }), B("অর্ডার করুন", { sz: "l" })], 1, { ...mid, gap: 22 })],
        { bgt: "color", bg: "pr", pat: "star", pt: 68, pb: 68 },
        "শেষের বোতাম",
      ),
  },
  {
    key: "contact",
    bn: "কল ও WhatsApp",
    group: "অর্ডার",
    make: () =>
      newSec(
        [
          newCol([H("ফোনে অর্ডার করতে চান?", { fs: 28 }), T("কল করুন বা WhatsApp-এ লিখুন।")], 1.4, { gap: 6 }),
          newCol([B("কল করুন", { act: "call", icon: "telephone-fill", c: "pr", full: true })], 1),
          newCol([B("WhatsApp", { act: "wa", icon: "whatsapp", c: "#1f8f4e", full: true })], 1),
        ],
        { bgt: "color", bg: "sf", pt: 36, pb: 36, gap: 20 },
        "যোগাযোগ",
      ),
  },
];

const sec = (key: string, b: Seed, tweak?: (s: Sec) => unknown): Sec => {
  const s = SECTION_PRESETS.find((x) => x.key === key)!.make(b);
  tweak?.(s);
  return s;
};
const el = (s: Sec, t: string) => s.cols.flatMap((c) => c.els).find((e) => e.t === t);
const pal = (i: number): Partial<Theme> => {
  const { pr, ac, bg, sf, tx, mu } = PALETTES[i];
  return { pr, ac, bg, sf, tx, mu };
};

export type PageTemplate = { key: string; bn: string; desc: string; book: boolean; make: (b: Seed) => LpDoc };
export const PAGE_TEMPLATES: readonly PageTemplate[] = [
  { key: "blank", bn: "একদম খালি", desc: "নিজের মতো শুরু থেকে সাজান", book: false, make: () => newDoc() },
  {
    key: "book",
    bn: "একটা বই বিক্রি",
    desc: "প্রচ্ছদ, কী আছে, তথ্য, মতামত আর নিচে অর্ডার ফর্ম",
    book: true,
    make: (b) =>
      newDoc(
        ["topbar", "hero-book", "about-book", "features", "book-specs", "reviews", "steps", "order", "faq", "contact"].map((k) => sec(k, b, (s) => k === "book-specs" && (s.s.bgt = "none"))),
        { ...pal(0) },
        { bar: true, barNote: "" },
      ),
  },
  {
    key: "sale",
    bn: "অফার / ফ্ল্যাশ সেল",
    desc: "কাউন্টডাউন আর অফারের সব বই",
    book: false,
    make: (b) =>
      newDoc(
        [
          sec("marquee", b),
          sec("hero-offer", b, (s) => Object.assign(el(s, "button")!.p, { act: "sec" })),
          sec("books-grid", b, (s) => {
            el(s, "heading")!.p.text = "অফারের বইগুলো";
            Object.assign(el(s, "products")!.p, { src: "campaign", n: 20 });
          }),
          sec("features", b),
          sec("contact", b),
        ].map((s, _i, a) => {
          // "অফারটি নিন" → বইয়ের গ্রিড
          const btn = el(s, "button");
          if (btn?.p.act === "sec") btn.p.sec = a[2].id;
          return s;
        }),
        { ...pal(3), fh: "baloo", fb: "hind", rad: 16 },
        { foot: true },
      ),
  },
  {
    key: "preorder",
    bn: "প্রি-অর্ডার",
    desc: "আসছে এমন বই, শেষ তারিখ আর অগ্রিম অর্ডার",
    book: true,
    make: (b) =>
      newDoc(
        [
          sec("hero-book", b, (s) => {
            Object.assign(s.s, { bgt: "grad", bg: "pr", bg2: "#1a1030", ang: 150, pat: "", bot: "curve" });
            el(s, "badge")!.p.text = "প্রি-অর্ডার চলছে";
            el(s, "button")!.p.text = "প্রি-অর্ডার করুন";
            s.cols[0].els.splice(-1, 0, newEl("countdown", { label: "প্রি-অর্ডার শেষ হতে বাকি", v: "flat", c: "ac", fs: 28 }));
          }),
          sec("about-book", b),
          sec("author", b),
          sec("order", b, (s) => Object.assign(el(s, "order")!.p, { title: "প্রি-অর্ডার করতে ফর্মটি পূরণ করুন", btn: "প্রি-অর্ডার নিশ্চিত করুন" })),
          sec("faq", b),
        ],
        { ...pal(5), fh: "anek", fb: "hind", btn: "pill" },
        { bar: true, barText: "প্রি-অর্ডার করুন" },
      ),
  },
  {
    key: "bundle",
    bn: "কয়েকটা বই / প্যাকেজ",
    desc: "একাধিক বই থেকে কাস্টমার বেছে অর্ডার দেবে",
    book: true,
    make: (b) =>
      newDoc(
        [
          sec("topbar", b),
          sec("hero-center", null, (s) => (el(s, "heading")!.p.text = "পছন্দের বই *বেছে নিন*, অর্ডার করুন একবারেই")),
          sec("books-slide", b, (s) => {
            s.s.bgt = "none";
            el(s, "heading")!.p.text = "এই সংগ্রহের বইগুলো";
            el(s, "products")!.p.src = "new";
          }),
          sec("features", b, (s) => (s.s.bgt = "none")),
          sec("order", b, (s) => Object.assign(el(s, "order")!.p, { title: "বই বেছে অর্ডার করুন" })),
          sec("faq", b),
        ],
        { ...pal(4), fh: "hind", fb: "hind", rad: 18 },
      ),
  },
  {
    key: "kids",
    bn: "শিশুতোষ বই",
    desc: "হালকা রং, গোলগাল হরফ",
    book: true,
    make: (b) =>
      newDoc(
        [
          sec("hero-book", b, (s) => {
            Object.assign(s.s, { bg: "sf", pat: "dots", bot: "wave" });
            el(s, "price")!.p.c = "ac";
            const img = el(s, "image")!;
            Object.assign(img.p, { fx: "float", sh: "l", r: 16 });
          }),
          sec("features", b, (s) => {
            s.s.bgt = "none";
            el(s, "heading")!.p.text = "বাচ্চারা কেন পছন্দ করবে";
            Object.assign(el(s, "features")!.p, {
              card: "tint",
              items: [
                { icon: "palette", title: "রঙিন ছবি", text: "এখানে লিখুন", img: "" },
                { icon: "emoji-smile", title: "সহজ ভাষা", text: "এখানে লিখুন", img: "" },
                { icon: "book-half", title: "ছোট ছোট গল্প", text: "এখানে লিখুন", img: "" },
              ],
            });
          }),
          sec("gallery", b, (s) => Object.assign(s.s, { bgt: "color", bg: "sf" })),
          sec("order", b, (s) => Object.assign(s.s, { bgt: "none" })),
          sec("contact", b),
        ],
        { ...pal(7), fh: "baloo", fb: "baloo", rad: 24, btn: "pill" },
        { bar: true },
      ),
  },
  {
    key: "dark",
    bn: "গাঢ় ও অভিজাত",
    desc: "কালো পটভূমিতে সোনালি, দামি সেট বা বিশেষ সংস্করণের জন্য",
    book: true,
    make: (b) =>
      newDoc(
        [
          sec("hero-center", b, (s) => {
            Object.assign(s.s, { bgt: "none", pat: "star" });
            Object.assign(el(s, "heading")!.p, { hs: "c" });
            s.cols[0].els.splice(1, 0, cover(b, { fx: "", sh: "l", w: 30 }));
          }),
          sec("quote", b, (s) => Object.assign(s.s, { bgt: "color", bg: "sf" })),
          sec("book-specs", b, (s) => Object.assign(s.s, { bgt: "none" })),
          sec("gallery", b),
          sec("order", b),
        ],
        { ...pal(9), fh: "tiro", fb: "serif", rad: 4, btn: "square" },
      ),
  },
];
