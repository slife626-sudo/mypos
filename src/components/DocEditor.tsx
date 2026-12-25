"use client";

import { scrollHi } from "@/lib/ui-keys";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { hitMeta, type HitVariant, type ItemHit } from "@/lib/item-hit";
import { VariantPick } from "@/components/VariantPick";
import { ContactForm } from "@/components/ContactForm";
import { emptyContact, type ContactInput } from "@/lib/contact-types";
import { TIERS } from "@/lib/tiers";
import { DRAFT_SOURCES } from "@/lib/draft-sources";
import { EMPTY_SHIP, type ShipInfo } from "@/lib/shipping";
import { ShipToggle } from "@/components/ShipFields";
import { BillPhotos } from "@/components/BillPhotos";
import { defaultPayMethods, pickable, type PayMethod } from "@/lib/pay-methods";
import { MAX_PARTS, splitSum, type SplitPart } from "@/lib/pay-split";

export type DocMode = "sale" | "purchase" | "transfer" | "adjust";
export type ActionState = { error?: string } | null;
type Opt = { id: number; name: string };
export type PartyOpt = Opt & { phone?: string | null; balance?: number; priceTier?: string | null; /** বাকির সীমা (০ বা খালি = সীমা নেই) */ limit?: number };

export type EditorLine = {
  itemId: number;
  sku: string;
  name: string;
  unit: string;
  qty: string;
  price: string;
  discount: string;
  stock: string | null;
  /** বিক্রয়: আইটেমের প্রাইস লিস্ট (ক্যাটাগরি → কমিশন %) */
  base?: number;
  tiers?: Record<string, number> | null;
  /** বিক্রয়: ছাড়ের ক্যাটাগরি ("" = হাতে দেওয়া ছাড়) */
  tier?: string;
  /** ছাড় ক্যাটাগরি থেকে নিজে হিসাব হচ্ছে (হাতে বদলালে false) */
  discAuto?: boolean;
  /** হাতে দেওয়া ছাড় % (পরিমাণ বদলালেও % ঠিক থাকে) */
  pct?: string;
  /** ছাড়ের পরের একক রেট হাতে দেওয়া হলে (ক্রয়ে শেষ কেনা দাম) — ছাড়ের টাকা এটা থেকে হুবহু হিসাব, % এর রাউন্ডিংয়ে পয়সার গরমিল হয় না */
  rate?: string;
  /** কোন বারকোডের কপি (বিবরণের ঘরেও দেখায়) */
  barcode?: string | null;
  /** একই বইয়ের একাধিক বারকোড থাকলে তালিকা (প্রতিটার স্টকসহ) */
  variants?: HitVariant[] | null;
  mrp?: number;
  cost?: number;
  meta?: string;
  /** লাইনের মন্তব্য */
  remarks?: string;
};

export type EditorInitial = {
  docDate: string;
  warehouseId: number | null;
  toWarehouseId?: number | null;
  partyId?: number | null;
  supplierRef?: string;
  discount?: string;
  serviceCharge?: string;
  paid?: string;
  paymentMethod?: string;
  /** একাধিক মাধ্যম (নগদ ১০ + বিকাশ ৫) */
  paySplit?: SplitPart[] | null;
  note?: string;
  adjustKind?: "opening" | "adjust";
  /** বিক্রয়: পুরো ভাউচারের প্রাইস লিস্ট */
  priceTier?: string;
  /** ড্রাফট: অর্ডারের উৎস ও যোগাযোগ */
  draftSource?: string;
  contact?: string;
  /** বিক্রয়: শিপিং / প্রাপক ও প্রেরক */
  ship?: ShipInfo;
  lines: EditorLine[];
};

/** ড্রাফট সেভের সার্ভার অ্যাকশন */
export type DraftSaver = (input: { draftId: number | null; data: unknown }) => Promise<{ ok: true; id: number } | { ok: false; error: string }>;

const L = {
  bn: {
    date: "তারিখ", warehouse: "ওয়্যারহাউস", from: "যেখান থেকে", to: "যেখানে", customer: "কাস্টমার", supplier: "সাপ্লায়ার",
    walkIn: "— সাধারণ (নগদ) কাস্টমার —", noSupplier: "— সাপ্লায়ার বাছুন —", filter: "নাম/ফোন দিয়ে খুঁজুন",
    supplierRef: "সাপ্লায়ারের চালান নং", scan: "বারকোড স্ক্যান করুন বা নাম/SKU লিখুন…", item: "আইটেম", qty: "পরিমাণ",
    price: "দাম", cost: "ক্রয়মূল্য", unitCost: "একক মূল্য", lineDisc: "ছাড়", total: "মোট", stock: "স্টক",
    subtotal: "সাবটোটাল", discount: "অতিরিক্ত ছাড়", charge: "সার্ভিস চার্জ", noTier: "— ছাড় —", grand: "সর্বমোট", paid: "পরিশোধ", due: "বাকি", change: "ফেরত দিতে হবে",
    method: "পেমেন্ট মাধ্যম", note: "নোট", save: "সেভ করুন", saving: "সেভ হচ্ছে…", empty: "অন্তত একটা আইটেম যোগ করুন",
    noHit: "কিছু পাওয়া যায়নি", fullPaid: "পুরো", adjustHint: "স্টক বাড়াতে + আর কমাতে − (যেমন -2) লিখুন",
    overStock: "স্টকের চেয়ে বেশি", remove: "সরান",
  },
  en: {
    date: "Date", warehouse: "Warehouse", from: "From", to: "To", customer: "Customer", supplier: "Supplier",
    walkIn: "— Walk-in (cash) customer —", noSupplier: "— Select supplier —", filter: "Filter by name/phone",
    supplierRef: "Supplier invoice no.", scan: "Scan barcode or type name/SKU…", item: "Item", qty: "Qty",
    price: "Price", cost: "Cost", unitCost: "Unit cost", lineDisc: "Disc.", total: "Total", stock: "Stock",
    subtotal: "Subtotal", discount: "Extra discount", charge: "Service charge", noTier: "— None —", grand: "Grand total", paid: "Paid", due: "Due", change: "Change to return",
    method: "Payment method", note: "Note", save: "Save", saving: "Saving…", empty: "Add at least one item",
    noHit: "Nothing found", fullPaid: "Full", adjustHint: "Use + to add stock and − to reduce (e.g. -2)",
    overStock: "More than stock", remove: "Remove",
  },
};


const n = (s: string) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DocEditor({
  mode,
  lang,
  methods,
  action,
  warehouses,
  parties = [],
  initial,
  saveDraft,
  draftId,
  reqIds,
  canSplit = false,
  bills = false,
}: {
  mode: DocMode;
  lang: "bn" | "en";
  /** মাধ্যমের নাম (হিসাবের খাত থেকে) */
  methods?: PayMethod[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  warehouses: Opt[];
  parties?: PartyOpt[];
  initial: EditorInitial;
  /** দিলে "ড্রাফট সেভ" বোতাম আসে (নতুন বিক্রয়) */
  saveDraft?: DraftSaver;
  draftId?: number | null;
  /** ক্রয়ের চাহিদা তালিকা থেকে এলে সেই সারিগুলোর id (ক্রয় হলে "কেনা হয়েছে" হবে) */
  reqIds?: number[];
  /** একাধিক মাধ্যমে টাকা (split-pay.sql চালানো থাকলে) */
  canSplit?: boolean;
  /** নতুন ক্রয়ে বিলের ছবি (attachments.sql চালানো থাকলে) */
  bills?: boolean;
}) {
  const t = L[lang];
  const [state, formAction, pending] = useActionState(action, null);

  const [docDate, setDocDate] = useState(initial.docDate);
  const [warehouseId, setWarehouseId] = useState<number | null>(initial.warehouseId ?? warehouses[0]?.id ?? null);
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(initial.toWarehouseId ?? null);
  const [partyId, setPartyId] = useState<number | null>(initial.partyId ?? null);
  const [partyList, setPartyList] = useState<PartyOpt[]>(parties);
  const [supplierRef, setSupplierRef] = useState(initial.supplierRef ?? "");
  const [discount, setDiscount] = useState(initial.discount ?? "0");
  const [discPct, setDiscPct] = useState("");
  const [charge, setCharge] = useState(initial.serviceCharge ?? "0");
  const [paid, setPaid] = useState(initial.paid ?? "0");
  // বিক্রয়: ডিফল্ট বাকি (পরিশোধ ০); ক্রয়: আগের মতো পুরো পরিশোধ ধরে নেওয়া
  const [paidTouched, setPaidTouched] = useState(mode === "sale" || mode === "purchase" || Boolean(initial.paid && initial.lines.length));
  const [method, setMethod] = useState(initial.paymentMethod ?? "cash");
  // একাধিক মাধ্যম: থাকলে পরিশোধ = ভাগের যোগফল, মাধ্যম = সবচেয়ে বড় ভাগ
  const [split, setSplitRaw] = useState<SplitPart[] | null>(initial.paySplit && initial.paySplit.length >= 2 ? initial.paySplit : null);
  const setSplit = (l: SplitPart[] | null) => {
    if (l && l.length < 2) {
      if (l[0]) {
        setMethod(l[0].m);
        setPaid(l[0].a || "0");
      }
      l = null;
    }
    setSplitRaw(l);
    if (l) {
      setPaid(String(splitSum(l)));
      setPaidTouched(true);
      setMethod([...l].sort((a, b) => n(b.a) - n(a.a))[0].m);
    }
  };
  const [note, setNote] = useState(initial.note ?? "");
  const [ship, setShip] = useState<ShipInfo>(initial.ship ?? EMPTY_SHIP);
  const [adjustKind, setAdjustKind] = useState<"opening" | "adjust">(initial.adjustKind ?? "adjust");
  const [lines, setLines] = useState<EditorLine[]>(initial.lines);
  const [lineWh, setLineWh] = useState<number | null>(initial.warehouseId ?? warehouses[0]?.id ?? null);

  const hasMoney = mode === "sale" || mode === "purchase";
  // কাস্টমারের ডিফল্ট দামের ক্যাটাগরি → প্রতিটা লাইনের ছাড়
  // পুরো ভাউচারের একটাই প্রাইস লিস্ট — কাস্টমার বাছাই করলে তার ডিফল্ট, চাইলে হাতে বদলানো যায়
  const custTier = mode === "sale" ? (partyList.find((p) => p.id === partyId)?.priceTier ?? "") : "";
  const [docTier, setDocTier] = useState<string>(initial.priceTier ?? custTier);
  const tier = docTier;
  const applyTier = (k: string) => {
    setDocTier(k);
    setLines((ls) => ls.map((l) => ({ ...withTier(l, k), pct: undefined })));
  };
  const custRef = useRef(custTier);
  useEffect(() => {
    if (custRef.current === custTier) return;
    custRef.current = custTier;
    applyTier(custTier);
  }, [custTier]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasPrice = mode !== "transfer";
  const showStock = mode === "sale" || mode === "transfer" || mode === "adjust";

  const lineTotal = (l: EditorLine) => (hasPrice ? n(l.qty) * n(l.price) - (hasMoney ? n(l.discount) : 0) : 0);
  const subtotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines]); // eslint-disable-line react-hooks/exhaustive-deps
  const grossTotal = Math.max(0, subtotal - n(discount) + (hasMoney ? n(charge) : 0));
  // বিক্রয়ে সর্বমোট পূর্ণ টাকা: দশমিক অংশ ভাংতি ছাড় (সবসময় কমিয়ে) — সার্ভারেও একই হিসাব
  const roundOff = mode === "sale" ? (Math.round(grossTotal * 100) % 100) / 100 : 0;
  const grand = Math.round((grossTotal - roundOff) * 100) / 100;

  // % দিয়ে অতিরিক্ত ছাড় দিলে সাবটোটাল বদলালে টাকাও বদলায়
  useEffect(() => {
    if (discPct.trim() !== "") setDiscount(r2((subtotal * n(discPct)) / 100));
  }, [subtotal, discPct]);

  // কাস্টমার পুরো টাকা দিচ্ছে ধরে নেওয়া — ইউজার নিজে বদলালে আর বদলাবে না
  useEffect(() => {
    if (hasMoney && !paidTouched) setPaid(grand.toFixed(2));
  }, [grand, hasMoney, paidTouched]);

  // ওয়্যারহাউস বদলালে আগের স্টক সংখ্যা আর প্রযোজ্য নয়
  useEffect(() => {
    if (warehouseId !== lineWh) {
      setLines((ls) => ls.map((l) => ({ ...l, stock: null })));
      setLineWh(warehouseId);
    }
  }, [warehouseId, lineWh]);

  /* ───── আইটেম খোঁজা ───── */
  const [q, setQ] = useState("");
  const [searchNonce, setSearchNonce] = useState(0);
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [hi, setHi] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setHits([]);
      return;
    }
    const id = ++reqId.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}&wh=${warehouseId ?? 0}`, { cache: "no-store" });
        const j = r.ok ? await r.json() : { items: [] };
        if (id === reqId.current) {
          setHits(j.items ?? []);
          setHi(0);
        }
      } finally {
        if (id === reqId.current) setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [q, warehouseId, searchNonce]);

  const addItem = (it: ItemHit) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.itemId === it.id && (l.barcode ?? "") === (it.barcode ?? ""));
      if (i >= 0) {
        const copy = [...ls];
        const m = { ...copy[i], qty: String(n(copy[i].qty) + 1), stock: it.stock };
        // ছাড় % থাকলে নতুন পরিমাণে ছাড়ের টাকা আবার হিসাব (না হলে রেট কমে যেত)
        if (m.tier && m.discAuto) m.discount = r2((n(m.qty) * n(m.price) * tierPct(m, m.tier)) / 100);
        else if (m.rate !== undefined && m.rate.trim() !== "") m.discount = r2(n(m.qty) * Math.max(0, n(m.price) - n(m.rate)));
        else if (m.pct !== undefined && m.pct.trim() !== "") m.discount = r2((n(m.qty) * n(m.price) * n(m.pct)) / 100);
        copy[i] = m;
        return copy;
      }
      if (mode === "sale") {
        const base = Number(it.salePrice);
        const line: EditorLine = { itemId: it.id, sku: it.sku, name: it.name, unit: it.unit, qty: "1", price: String(base), discount: "0", stock: it.stock, base, tiers: it.tiers ?? null, ...details(it) };
        return [...ls, withTier(line, tier)];
      }
      return [...ls, { itemId: it.id, sku: it.sku, name: it.name, unit: it.unit, qty: "1", stock: it.stock, ...details(it), ...costAsDiscount(Number(it.salePrice), Number(it.purchasePrice)) }];
    });
    setQ("");
    setHits([]);
    searchRef.current?.focus();
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // ফর্ম সাবমিট হবে না
      if (hits[hi]) {
        addItem(hits[hi]);
        return;
      }
      // বারকোড স্ক্যানার দ্রুত Enter পাঠায় — ফলাফল আসার আগেই হলে সাথে সাথে খুঁজে হুবহু মিল যোগ করা
      const code = q.trim();
      if (!code) return;
      reqId.current++;
      fetch(`/api/items/search?q=${encodeURIComponent(code)}&wh=${warehouseId ?? 0}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((j: { items?: ItemHit[] }) => {
          const exact = (j.items ?? []).find((it) => it.barcode === code || it.sku === code);
          if (exact) addItem(exact);
          else setHits(j.items ?? []);
        });
    } else if (e.key === "Escape") {
      setHits([]);
    }
  };

  // পরিমাণ/দাম বদলালে ক্যাটাগরির ছাড় নতুন করে হিসাব
  const setLine = (i: number, patch: Partial<EditorLine>) =>
    setLines((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        const m = { ...l, ...patch };
        if (m.tier && m.discAuto) return { ...m, discount: r2((n(m.qty) * n(m.price) * tierPct(m, m.tier)) / 100) };
        if (m.rate !== undefined && m.rate.trim() !== "") return { ...m, discount: r2(n(m.qty) * Math.max(0, n(m.price) - n(m.rate))) };
        if (m.pct !== undefined && m.pct.trim() !== "") return { ...m, discount: r2((n(m.qty) * n(m.price) * n(m.pct)) / 100) };
        return m;
      }),
    );


  const payload = JSON.stringify({
    docDate,
    warehouseId,
    toWarehouseId,
    partyId,
    supplierRef,
    discount,
    serviceCharge: hasMoney ? charge : "0",
    paid,
    paymentMethod: method,
    paySplit: split,
    note,
    adjustKind,
    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, price: l.price, discount: l.discount, priceTier: l.tier || null, remarks: l.remarks ?? "", barcode: l.barcode ?? null })),
  });

  const due = grand - n(paid);

  /* ───── স্টক যাচাই, রিফ্রেশ ও ড্রাফট (বিক্রয়) ───── */
  const shortLines = mode === "sale" ? lines.filter((l) => l.stock !== null && n(l.qty) > n(l.stock)) : [];
  // ক্রয়মূল্যের কমে বিক্রি: লাইনের ছাড় আর নিচের অতিরিক্ত ছাড় দুটোই ধরে (আটকায় না, শুধু সতর্ক করে)
  const keep = mode === "sale" && subtotal > 0 ? Math.max(0, 1 - n(discount) / subtotal) : 1;
  const lossLines = mode === "sale" ? lines.filter((l) => belowCost(l, keep)) : [];
  const loss = lossLines.reduce((a, l) => a + n(l.qty) * ((l.cost ?? 0) - rateOf(l) * keep), 0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string>("");
  /** অন্য ট্যাবে স্টক ঠিক করা / নতুন আইটেম যোগের পরে: লাইনের স্টক ও তথ্য নতুন করে, খোঁজাও আবার */
  const refreshStock = async () => {
    setSearchNonce((x) => x + 1);
    const stamp = () => setRefreshedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    if (!lines.length) return stamp();
    setRefreshing(true);
    try {
      const r = await fetch(`/api/items/byids?wh=${warehouseId ?? 0}&ids=${lines.map((l) => l.itemId).join(",")}`, { cache: "no-store" });
      const j: { items?: ItemHit[] } = r.ok ? await r.json() : {};
      const by = new Map((j.items ?? []).map((it) => [Number(it.id), it]));
      setLines((ls) =>
        ls.map((l) => {
          const it = by.get(l.itemId);
          if (!it) return l;
          const base = { ...l, stock: it.stock, name: it.name, sku: it.sku, unit: it.unit, ...details(it), remarks: l.remarks, tiers: it.tiers ?? l.tiers };
          // একাধিক বারকোড: লাইনের বারকোডটাই রাখা, তার স্টক
          const vs = it.variants;
          if (vs && vs.length > 1) {
            const v = vs.find((x) => x.barcode === l.barcode) ?? vs.find((x) => x.barcode === it.barcode) ?? vs[0];
            return { ...base, barcode: v.barcode, stock: v.stock, mrp: Number(v.price) || base.mrp };
          }
          return base;
        }),
      );
      stamp();
    } finally {
      setRefreshing(false);
    }
  };
  // ড্রাফট খুললে সাথে সাথে বর্তমান স্টক
  useEffect(() => {
    if (draftId) void refreshStock();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [curDraft, setCurDraft] = useState<number | null>(draftId ?? null);
  const [draftSource, setDraftSource] = useState<string>(initial.draftSource ?? "");
  const [contact, setContact] = useState(initial.contact ?? "");
  const [draftMsg, setDraftMsg] = useState("");
  const [draftPending, startDraft] = useTransition();
  const doSaveDraft = () => {
    if (!saveDraft || !lines.length) return;
    startDraft(async () => {
      const r = await saveDraft({
        draftId: curDraft,
        data: {
          docDate,
          partyId,
          discount,
          discPct,
          serviceCharge: charge,
          paid,
          paymentMethod: method,
          paySplit: split,
          note,
          priceTier: docTier,
          total: grand,
          source: draftSource || (shortLines.length ? "stock" : "manual"),
          contact,
          ship,
          lines: lines.map((l) => ({ ...l, stock: null })),
        },
      });
      if (r.ok) {
        setCurDraft(r.id);
        setDraftMsg(lang === "bn" ? `ড্রাফট #${r.id} সেভ হয়েছে — পরে "বিক্রয় → ড্রাফট" থেকে খুলে সম্পন্ন করতে পারবেন` : `Draft #${r.id} saved — open it later from Sales → Drafts`);
      } else setDraftMsg(r.error);
    });
  };

  const blocked = shortLines.length > 0;

  /* ───── কিবোর্ড শর্টকাট ─────
   *  F2 বই খোঁজা · F3 কাস্টমার/সাপ্লায়ার · F4 পরিশোধ · F8 অতিরিক্ত ছাড় · F9 পেমেন্ট মাধ্যম · Ctrl+S সেভ
   */
  const formRef = useRef<HTMLFormElement>(null);
  const canSaveRef = useRef(false);
  canSaveRef.current = !pending && lines.length > 0 && !blocked;
  useEffect(() => {
    const focus = (id: string, select = true) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (!el) return;
      el.focus();
      if (select && el instanceof HTMLInputElement) el.select();
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    const onKey = (e: KeyboardEvent) => {
      // পপআপ (শিপিং/WhatsApp) খোলা থাকলে শর্টকাট নয়
      if (document.querySelector(".fixed.inset-0")) return;
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      } else if (e.key === "F3") {
        e.preventDefault();
        focus("party-search", false);
      } else if (e.key === "F4") {
        e.preventDefault();
        focus("pay-paid");
      } else if (e.key === "F8") {
        e.preventDefault();
        focus("pay-discount");
      } else if (e.key === "F9") {
        e.preventDefault();
        focus("pay-method", false);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        if (canSaveRef.current) formRef.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const keyHint = (
    <p className="no-print hidden text-center text-[11px] leading-relaxed text-gray-500 xl:block">
      ⌨{" "}
      {(lang === "bn"
        ? [["F2", "বই"], ["F3", mode === "sale" ? "কাস্টমার" : "সাপ্লায়ার"], ["F4", "পরিশোধ"], ["F8", "ছাড়"], ["F9", "মাধ্যম"], ["Ctrl+S", "সেভ"]]
        : [["F2", "Item"], ["F3", mode === "sale" ? "Customer" : "Supplier"], ["F4", "Paid"], ["F8", "Discount"], ["F9", "Method"], ["Ctrl+S", "Save"]]
      ).map(([k, l], i) => (
        <span key={k} className="whitespace-nowrap">
          {i > 0 && " · "}
          <kbd className="rounded border border-gray-300 bg-white px-1 font-mono text-[10px] text-gray-700">{k}</kbd> {l}
        </span>
      ))}
    </p>
  );
  const saveBtn = (
    <div className={hasMoney ? "space-y-2" : "flex justify-end"}>
      {curDraft && <input type="hidden" name="draftId" value={curDraft} />}
      {reqIds && reqIds.length > 0 && <input type="hidden" name="reqIds" value={reqIds.join(",")} />}
      {blocked && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <div className="font-semibold">⚠ {lang === "bn" ? `${shortLines.length}টি বই স্টকে নেই বা কম — ভাউচার সেভ হবে না` : `${shortLines.length} item(s) out of stock — cannot save`}</div>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {shortLines.slice(0, 6).map((l) => (
              <li key={l.itemId}>
                {l.name} — {lang === "bn" ? "আছে" : "have"} {Number(l.stock)}, {lang === "bn" ? "লাগবে" : "need"} {n(l.qty)}
              </li>
            ))}
          </ul>
          <div className="mt-2 text-xs">
            {lang === "bn"
              ? "অন্য ট্যাবে স্টক ঠিক করে (ক্রয়/ট্রান্সফার/সমন্বয়) এখানে ⟳ চাপুন, অথবা ড্রাফট হিসেবে রেখে দিন।"
              : "Fix stock in another tab and press ⟳ here, or keep it as a draft."}
          </div>
        </div>
      )}
      {lossLines.length > 0 && !blocked && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <div className="font-semibold">⚠ {lang === "bn" ? `${lossLines.length.toLocaleString("bn-BD")}টি বই ক্রয়মূল্যের কমে যাচ্ছে` : `${lossLines.length} item(s) priced below cost`}</div>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {lossLines.slice(0, 6).map((l, i) => (
              <li key={`${l.itemId}-${i}`}>{l.name}</li>
            ))}
            {lossLines.length > 6 && <li>{lang === "bn" ? `আরও ${(lossLines.length - 6).toLocaleString("bn-BD")}টি` : `${lossLines.length - 6} more`}</li>}
          </ul>
          {/* কাস্টমার পর্দা দেখতে পারে — ক্ষতির অঙ্ক চাপলে তবেই */}
          <details className="mt-1.5 text-xs">
            <summary className="cursor-pointer">{lang === "bn" ? "কত ক্ষতি দেখুন" : "Show loss"}</summary>
            <b>৳ {fmt(loss)}</b>
          </details>
        </div>
      )}
      <button disabled={pending || lines.length === 0 || blocked} className={`btn-primary py-2.5 text-base disabled:opacity-50 ${hasMoney ? "w-full justify-center" : "px-6"}`}>
        {pending ? t.saving : t.save}
      </button>
      {hasMoney && keyHint}
      {saveDraft && lines.length > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-2">
          <select value={draftSource || (blocked ? "stock" : "manual")} onChange={(e) => setDraftSource(e.target.value)} className="input py-1 text-sm" title={lang === "bn" ? "অর্ডারের উৎস" : "Order source"}>
            {DRAFT_SOURCES.map((x) => (
              <option key={x.key} value={x.key}>
                {x.icon} {lang === "bn" ? x.bn : x.en}
              </option>
            ))}
          </select>
          <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} placeholder={lang === "bn" ? "যোগাযোগ (ঐচ্ছিক)" : "Contact (optional)"} className="input py-1 text-sm" />
        </div>
      )}
      {saveDraft && lines.length > 0 && (
        <button
          type="button"
          onClick={doSaveDraft}
          disabled={draftPending || pending}
          className={`w-full justify-center py-2 ${blocked ? "btn-primary bg-amber-600 hover:bg-amber-700" : "btn-outline"}`}
        >
          {draftPending ? (lang === "bn" ? "সেভ হচ্ছে…" : "Saving…") : curDraft ? (lang === "bn" ? `💾 ড্রাফট #${curDraft} আপডেট` : `💾 Update draft #${curDraft}`) : lang === "bn" ? "💾 ড্রাফট হিসেবে সেভ" : "💾 Save as draft"}
        </button>
      )}
      {draftMsg && (
        <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
          {draftMsg}
          {curDraft && (
            <span className="mt-1 flex gap-3">
              <a href={`/print/draft/${curDraft}?size=pos`} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
                🧾 {lang === "bn" ? "রিসিট প্রিন্ট" : "Print receipt"}
              </a>
              <a href={`/print/draft/${curDraft}?size=a4`} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
                📄 A4
              </a>
            </span>
          )}
        </p>
      )}
    </div>
  );

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(e) => {
        if (!lossLines.length) return;
        const names = lossLines.slice(0, 5).map((l) => `• ${l.name}`).join("\n") + (lossLines.length > 5 ? "\n…" : "");
        if (!window.confirm(lang === "bn" ? `এই বইগুলো ক্রয়মূল্যের কমে বিক্রি হচ্ছে:\n\n${names}\n\nতবু সেভ করবেন?` : `These items are priced below cost:\n\n${names}\n\nSave anyway?`)) e.preventDefault();
      }}
      className="space-y-4"
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <div className={hasMoney ? "grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]" : ""}>
      <div className="min-w-0 space-y-4">
      <input type="hidden" name="payload" value={payload} />
      {mode === "sale" && <input type="hidden" name="ship" value={JSON.stringify(ship)} />}

      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      {/* হেডার */}
      <div className="card grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-2">
          <label className="label">{t.date}</label>
          <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="input" required />
        </div>
        <div className={hasMoney ? "md:col-span-2" : "md:col-span-3"}>
          <label className="label">{mode === "transfer" ? t.from : t.warehouse}</label>
          <select value={warehouseId ?? ""} onChange={(e) => setWarehouseId(Number(e.target.value) || null)} className="input" required>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
        {mode === "adjust" && (
          <div className="md:col-span-7">
            <label className="label">{lang === "bn" ? "ধরন" : "Kind"}</label>
            <select value={adjustKind} onChange={(e) => setAdjustKind(e.target.value as "opening" | "adjust")} className="input">
              <option value="adjust">{lang === "bn" ? "স্টক সমন্বয় (গণনার পর কম/বেশি, নষ্ট, হারানো)" : "Adjustment (count difference, damage, loss)"}</option>
              <option value="opening">{lang === "bn" ? "ওপেনিং স্টক (শুরুর মজুদ)" : "Opening stock"}</option>
            </select>
          </div>
        )}
        {mode === "transfer" && (
          <div className="md:col-span-3">
            <label className="label">{t.to}</label>
            <select value={toWarehouseId ?? ""} onChange={(e) => setToWarehouseId(Number(e.target.value) || null)} className="input" required>
              <option value="">—</option>
              {warehouses.filter((w) => w.id !== warehouseId).map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
        )}
        {hasMoney && (
          <div className="md:col-span-6">
            <PartyPicker
              kind={mode === "sale" ? "customer" : "supplier"}
              lang={lang}
              parties={partyList}
              partyId={partyId}
              setPartyId={setPartyId}
              onAdded={(p) => setPartyList((ls) => (ls.some((x) => x.id === p.id) ? ls : [...ls, p].sort((a, b) => a.name.localeCompare(b.name))))}
              due={due}
            />
          </div>
        )}
        {mode === "sale" && (
          <div className="md:col-span-2">
            <label className="label">{lang === "bn" ? "প্রাইস লিস্ট" : "Price list"}</label>
            <select
              value={docTier}
              onChange={(e) => applyTier(e.target.value)}
              title={lang === "bn" ? "সব আইটেমে প্রযোজ্য" : "Applies to all items"}
              className={`input ${docTier ? "border-blue-300 bg-blue-50 font-semibold text-blue-800" : ""}`}
            >
              <option value="">{lang === "bn" ? "— নেই (MRP) —" : "— None (MRP) —"}</option>
              {TIERS.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode === "purchase" && (
          <div className="md:col-span-2">
            <label className="label">{t.supplierRef}</label>
            <input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} maxLength={64} className="input" />
          </div>
        )}
      </div>

      {/* আইটেম খোঁজা */}
      <div className="card relative">
        <input
          ref={searchRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onSearchKey}
          placeholder={t.scan}
          className="input text-base"
          autoFocus
        />
        {mode === "adjust" && <p className="mt-1 text-xs text-gray-500">{t.adjustHint}</p>}
        {q.trim() && (hits.length > 0 || !searching) && (
          <ul className="absolute right-5 left-5 z-40 mt-1 max-h-80 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
            {hits.length === 0 && <li className="px-4 py-2 text-sm text-gray-500">{t.noHit}</li>}
            {hits.map((h, i) => (
              <li key={h.id}>
                <button
                  type="button"
                  onMouseEnter={() => setHi(i)}
                  onClick={() => addItem(h)}
                  ref={i === hi ? scrollHi : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${i === hi ? "bg-brand-light" : ""}`}
                >
                  <span className="w-28 shrink-0 font-mono text-xs text-gray-500">{h.sku}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      {h.name}
                      {h.nameBn && h.nameBn !== h.name ? <span className="text-gray-500"> · {h.nameBn}</span> : null}
                      {h.vdesc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs font-medium text-indigo-700">{h.vdesc}</span>}
                    </span>
                    {(h.publisher || h.author) && <span className="block truncate text-xs text-gray-500">{[h.publisher, h.author].filter(Boolean).join(" · ")}</span>}
                  </span>
                  <span className="w-24 text-right tabular-nums">{fmt(n(mode === "sale" ? h.salePrice : h.purchasePrice))}</span>
                  <span className={`w-20 text-right tabular-nums ${h.stock !== null && n(h.stock) <= 0 ? "text-red-600" : "text-gray-600"}`}>
                    {t.stock}: {h.stock === null ? "—" : Number(h.stock)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* লাইন */}
      {hasMoney ? (
        <MoneyLines
          mode={mode}
          lang={lang}
          lines={lines}
          setLines={setLines}
          setLine={setLine}
          lineTotal={lineTotal}
          keep={keep}
          onRefresh={refreshStock}
          refreshing={refreshing}
          refreshedAt={refreshedAt}
        />
      ) : (
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>{t.item}</th>
              {showStock && <th className="text-right">{t.stock}</th>}
              <th className="w-28 text-right">{t.qty}</th>
              {hasPrice && <th className="w-32 text-right">{(mode as DocMode) === "sale" ? t.price : (mode as DocMode) === "purchase" ? t.cost : t.unitCost}</th>}
              {hasMoney && <th className={`${(mode as DocMode) === "sale" ? "w-60" : "w-28"} text-right`}>{t.lineDisc}</th>}
              {hasPrice && <th className="w-32 text-right">{t.total}</th>}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-gray-500">{t.empty}</td>
              </tr>
            )}
            {lines.map((l, i) => {
              const over = ((mode as DocMode) === "sale" || (mode as DocMode) === "transfer") && l.stock !== null && n(l.qty) > n(l.stock);
              return (
                <tr key={`${l.itemId}|${l.barcode ?? ""}|${i}`}>
                  <td className="text-gray-400">{i + 1}</td>
                  <td>
                    <div>{l.name}</div>
                    <div className="font-mono text-xs text-gray-500">{l.sku}</div>
                    <VariantPick variants={l.variants} value={l.barcode} lang={lang} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? pickVariant(x, v, mode) : x)))} />
                  </td>
                  {showStock && (
                    <td className={`text-right tabular-nums ${over ? "font-semibold text-red-600" : "text-gray-600"}`} title={over ? t.overStock : ""}>
                      {l.stock === null ? "—" : Number(l.stock)}
                    </td>
                  )}
                  <td>
                    <input value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} inputMode="decimal" className="input text-right tabular-nums" />
                  </td>
                  {hasPrice && (
                    <td>
                      <input value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} inputMode="decimal" className="input text-right tabular-nums" />
                    </td>
                  )}
                  {hasMoney && (
                    <td>
                      {(mode as DocMode) === "sale" ? (
                        <div className="flex gap-1">
                          <select
                            value={l.tier ?? ""}
                            onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? withTier(x, e.target.value) : x)))}
                            title={t.lineDisc}
                            className={`input w-32 px-2 text-xs ${l.tier ? "border-blue-300 bg-blue-50 font-semibold text-blue-800" : ""}`}
                          >
                            <option value="">{t.noTier}</option>
                            {TIERS.map((x) => (
                              <option key={x.key} value={x.key}>
                                {x.label} ({tierPct(l, x.key)}%)
                              </option>
                            ))}
                          </select>
                          <input
                            value={l.discount}
                            onChange={(e) => setLine(i, { discount: e.target.value, discAuto: false, pct: undefined, rate: undefined })}
                            inputMode="decimal"
                            title={l.tier && !l.discAuto ? (lang === "bn" ? "হাতে বদলানো" : "Edited by hand") : undefined}
                            className={`input w-24 text-right tabular-nums ${l.tier && !l.discAuto ? "border-amber-400" : ""}`}
                          />
                        </div>
                      ) : (
                        <input value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value, pct: undefined, rate: undefined })} inputMode="decimal" className="input text-right tabular-nums" />
                      )}
                    </td>
                  )}
                  {hasPrice && <td className="text-right font-medium tabular-nums">{fmt(lineTotal(l))}</td>}
                  <td>
                    <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="px-2 text-red-600 hover:text-red-800" title={t.remove} aria-label={t.remove}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {/* নোট (টাকার হিসাব নেই এমন ফর্মে এখানেই; বাকিগুলোতে ডান পাশে সেভের উপরে) */}
      {!hasMoney && (
        <div className="card">
          <label className="label">{t.note}</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="input" />
        </div>
      )}
      {!hasMoney && saveBtn}
    </div>

    {/* ডান পাশ: পূর্বের জের, মোট ও পেমেন্ট, সেভ */}
    {hasMoney && (
      <aside className="space-y-4 xl:sticky xl:top-18">
        <PartyBalance kind={mode === "sale" ? "customer" : "supplier"} lang={lang} party={partyList.find((p) => p.id === partyId) ?? null} due={due} />
          <div className="card space-y-2 text-sm">
          <Row label={t.subtotal} value={fmt(subtotal)} />
          <div className="flex items-center justify-between gap-4">
            <span>{t.discount}</span>
            <div className="flex items-center gap-1">
              <div className="relative">
                <input
                  value={discPct}
                  onChange={(e) => setDiscPct(e.target.value)}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={t.discount + " %"}
                  className="input w-20 pr-6 text-right tabular-nums"
                />
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-gray-500">%</span>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-gray-500">৳</span>
                <input
                  value={discount}
                  onChange={(e) => {
                    setDiscount(e.target.value);
                    setDiscPct("");
                  }}
                  inputMode="decimal"
                  aria-label={t.discount + " ৳"}
                  id="pay-discount"
                  className="input w-28 pl-5 text-right tabular-nums"
                />
              </div>
            </div>
          </div>
          {hasMoney && (
            <div className="flex items-center justify-between gap-4">
              <span>{t.charge} (+)</span>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-gray-500">৳</span>
                <input value={charge} onChange={(e) => setCharge(e.target.value)} inputMode="decimal" className="input w-28 pl-5 text-right tabular-nums" />
              </div>
            </div>
          )}
          {roundOff > 0 && <Row label={lang === "bn" ? "ভাংতি ছাড় (−)" : "Rounding (−)"} value={"− " + fmt(roundOff)} />}
          <Row label={t.grand} value={fmt(grand)} strong />
          <PayBox
            lang={lang}
            t={t}
            methods={pickable(methods ?? defaultPayMethods(lang), method)}
            all={methods ?? defaultPayMethods(lang)}
            method={method}
            setMethod={setMethod}
            paid={paid}
            setPaid={(v, touched) => {
              setPaid(v);
              setPaidTouched(touched);
            }}
            grand={grand}
            split={split}
            setSplit={setSplit}
            canSplit={canSplit}
          />
          {due >= 0 ? (
            <Row label={t.due} value={fmt(due)} className={due > 0 ? "text-red-600" : "text-green-700"} />
          ) : (
            <Row label={t.change} value={fmt(-due)} className="text-amber-700" />
          )}
        </div>
        {/* ভিন্ন ঠিকানায় পাঠানো (বিক্রয়) ও নোট — সেভের ঠিক উপরে */}
        <div className="card space-y-3 text-sm">
          {mode === "sale" && <ShipToggle value={ship} onChange={setShip} lang={lang} customerId={partyId} />}
          {mode === "purchase" && bills && <BillPhotos name="attach" />}
          <div>
            <label className="label">{t.note}</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input" />
          </div>
        </div>
        {saveBtn}
      </aside>
    )}
    </div>
    </form>
  );
}

/** পরিশোধ: এক মাধ্যম, বা "+ আরেক মাধ্যম" চাপলে কয়েকটা (নগদ ১০ + বিকাশ ৫) */
function PayBox({ lang, t, methods, all, method, setMethod, paid, setPaid, grand, split, setSplit, canSplit }: {
  lang: "bn" | "en";
  t: (typeof L)["bn"];
  methods: PayMethod[];
  all: PayMethod[];
  method: string;
  setMethod: (v: string) => void;
  paid: string;
  setPaid: (v: string, touched: boolean) => void;
  grand: number;
  split: SplitPart[] | null;
  setSplit: (l: SplitPart[] | null) => void;
  canSplit: boolean;
}) {
  const bn = lang === "bn";
  const active = all.filter((m) => m.active && m.v !== "card");
  const free = (used: string[]) => active.find((m) => !used.includes(m.v))?.v;
  const left = (l: SplitPart[]) => Math.max(0, Math.round((grand - splitSum(l)) * 100) / 100);
  const add = () => {
    const base = split ?? [{ m: method, a: n(paid) > 0 ? String(n(paid)) : String(grand) }];
    const m = free(base.map((x) => x.m));
    if (!m || base.length >= MAX_PARTS) return;
    setSplit([...base, { m, a: String(left(base)) }]);
    setTimeout(() => (document.getElementById(`pay-split-${base.length}`) as HTMLInputElement | null)?.select(), 0);
  };
  const more = canSplit && active.length > 1 && (!split || split.length < Math.min(MAX_PARTS, active.length));
  const addBtn = more && (
    <button type="button" onClick={add} className="text-sm font-medium text-brand hover:underline">
      + {bn ? "আরেক মাধ্যম" : "Another method"}
    </button>
  );
  if (!split)
    return (
      <>
        <div className="flex items-center justify-between gap-4">
          <span>{t.method}</span>
          <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)} className="input w-36">
            {methods.map((m) => (
              <option key={m.v} value={m.v}>{m.label}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>{t.paid}</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => setPaid(grand.toFixed(2), false)} className="btn-outline px-2 text-xs">
              {t.fullPaid}
            </button>
            <input value={paid} id="pay-paid" onChange={(e) => setPaid(e.target.value, true)} inputMode="decimal" className="input w-36 text-right tabular-nums" />
          </div>
        </div>
        {addBtn && <div className="text-right">{addBtn}</div>}
      </>
    );
  const opts = (cur: string) => all.filter((m) => (m.active && m.v !== "card" && !split.some((x) => x.m === m.v && x.m !== cur)) || m.v === cur);
  return (
    <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2" role="group" aria-label={bn ? "পরিশোধের মাধ্যম" : "Payment methods"}>
      <div className="flex items-center justify-between text-xs font-medium text-gray-700">
        <span>{t.method}</span>
        <span>{t.paid}</span>
      </div>
      {split.map((x, i) => (
        <div key={i} className="flex items-center gap-1.5" data-split={i}>
          <select
            id={i === 0 ? "pay-method" : undefined}
            value={x.m}
            onChange={(e) => setSplit(split.map((y, k) => (k === i ? { ...y, m: e.target.value } : y)))}
            className="input min-w-0 flex-1 px-2"
            aria-label={`${t.method} ${i + 1}`}
          >
            {opts(x.m).map((m) => (
              <option key={m.v} value={m.v}>{m.label}</option>
            ))}
          </select>
          <input
            id={i === 0 ? "pay-paid" : `pay-split-${i}`}
            value={x.a}
            onChange={(e) => setSplit(split.map((y, k) => (k === i ? { ...y, a: e.target.value } : y)))}
            inputMode="decimal"
            className="input w-28 text-right tabular-nums"
            aria-label={`${all.find((m) => m.v === x.m)?.label ?? x.m} ${t.paid}`}
          />
          <button type="button" onClick={() => setSplit(split.filter((_, k) => k !== i))} title={bn ? "বাদ দিন" : "Remove"} aria-label={bn ? "এই মাধ্যম বাদ দিন" : "Remove this method"} className="grid h-9 w-7 shrink-0 place-items-center rounded text-lg text-gray-500 hover:bg-red-50 hover:text-red-700">
            ×
          </button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 pt-1">
        {addBtn || <span />}
        <span className="font-semibold tabular-nums">
          {bn ? "মোট পরিশোধ" : "Total paid"} {fmt(splitSum(split))}
        </span>
      </div>
      {left(split) > 0 && splitSum(split) > 0 && (
        <button type="button" onClick={() => setSplit(split.map((y, k) => (k === split.length - 1 ? { ...y, a: String(Math.round((n(y.a) + left(split)) * 100) / 100) } : y)))} className="text-xs text-brand hover:underline">
          {bn ? `বাকি ${fmt(left(split))} শেষ মাধ্যমে যোগ করুন` : `Add remaining ${fmt(left(split))} to the last`}
        </button>
      )}
    </div>
  );
}

function Row({ label, value, strong, className }: { label: string; value: string; strong?: boolean; className?: string }) {
  return (
    <div className={`flex items-center justify-between ${strong ? "border-t pt-2 text-base font-bold" : ""} ${className ?? ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

const r2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, "");
/** আইটেমের প্রাইস লিস্টে ক্যাটাগরির কমিশন %, না থাকলে ডিফল্ট */
const tierPct = (l: EditorLine, key: string) => Number(l.tiers?.[key] ?? TIERS.find((x) => x.key === key)?.def ?? 0);
/** লাইনে ছাড়ের ক্যাটাগরি বসানো ("" = ছাড় নেই) */
/** লাইনের বারকোড বদলানো: স্টক সেই বারকোডের; বিক্রয়ে দামও সেই বারকোডের (ছাড় ক্যাটাগরি থাকলে নতুন করে) */
function pickVariant(l: EditorLine, v: HitVariant, mode: DocMode): EditorLine {
  const m: EditorLine = { ...l, barcode: v.barcode, stock: v.stock, mrp: Number(v.price) || l.mrp };
  if (mode !== "sale") return m;
  const price = Number(v.price) || Number(l.price);
  const p: EditorLine = { ...m, price: String(price), base: price };
  if (l.tier && l.discAuto) return withTier(p, l.tier);
  if (l.pct !== undefined && l.pct.trim() !== "") return { ...p, discount: r2((Number(p.qty) * price * Number(l.pct)) / 100) };
  return p;
}

function withTier(l: EditorLine, key: string): EditorLine {
  if (!key) return { ...l, tier: "", discAuto: false, discount: "0" };
  const pct = tierPct(l, key);
  return { ...l, tier: key, discAuto: true, discount: r2((Number(l.qty) * Number(l.price) * pct) / 100 || 0) };
}

const PL = {
  bn: {
    customer: "কাস্টমার", supplier: "সাপ্লায়ার", search: "নাম বা মোবাইল নম্বর দিয়ে খুঁজুন…", walkIn: "সাধারণ (নগদ) কাস্টমার", noSupplier: "— সাপ্লায়ার বাছুন —",
    mobile: "মোবাইল নম্বর", notFound: "পাওয়া যায়নি", addNew: "নতুন যোগ করুন", name: "নাম", address: "ঠিকানা", save: "যোগ করুন", cancel: "বাতিল",
    prev: "পূর্বের জের", recv: "পাওনা", adv: "অগ্রিম", pay: "দেনা", noBal: "কোনো জের নেই", after: "এই বিলসহ", noMatch: "এই নম্বরে কেউ নেই",
    existed: "এই মোবাইলে আগে থেকেই আছে — বাছাই করা হলো",
  },
  en: {
    customer: "Customer", supplier: "Supplier", search: "Search name or mobile…", walkIn: "Walk-in (cash) customer", noSupplier: "— Select supplier —",
    mobile: "Mobile number", notFound: "not found", addNew: "Add new", name: "Name", address: "Address", save: "Add", cancel: "Cancel",
    prev: "Previous balance", recv: "receivable", adv: "advance", pay: "payable", noBal: "No balance", after: "With this bill", noMatch: "No one with this number",
    existed: "Already exists with this mobile — selected",
  },
};

const last10 = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").slice(-10);

/** কাস্টমার/সাপ্লায়ার বাছাই: খোঁজা + নতুন যোগ + মোবাইল দিয়ে পূর্বের জের */
function PartyPicker({
  rightSlot,
  kind,
  lang,
  parties,
  partyId,
  setPartyId,
  onAdded,
  due,
}: {
  rightSlot?: React.ReactNode;
  kind: "customer" | "supplier";
  lang: "bn" | "en";
  parties: PartyOpt[];
  partyId: number | null;
  setPartyId: (id: number | null) => void;
  onAdded: (p: PartyOpt) => void;
  due: number;
}) {
  const t = PL[lang];
  const cust = kind === "customer";
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [adding, setAdding] = useState<ContactInput | null>(null);
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const sel = parties.find((p) => p.id === partyId) ?? null;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const hits = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return [];
    const d = f.replace(/\D/g, "");
    return parties.filter((p) => p.name.toLowerCase().includes(f) || (d.length >= 3 && (p.phone ?? "").replace(/\D/g, "").includes(d))).slice(0, 50);
  }, [parties, q]);

  const pick = (p: PartyOpt | null) => {
    setPartyId(p ? p.id : null);
    setQ("");
    setOpen(false);
    setNote("");
  };

  const startAdd = () => {
    const f = q.trim();
    const isNum = /^[\d+\-\s]{6,}$/.test(f);
    setAdding(emptyContact({ name: isNum ? "" : f, phone: isNum ? f : "", isCustomer: cust, isSupplier: !cust }));
    setOpen(false);
  };

  // খোঁজার বক্সে পুরো মোবাইল নম্বর দিলেই সেই কাস্টমার বাছাই
  const onSearch = (v: string) => {
    setQ(v);
    setOpen(v.trim() !== "");
    setHi(0);
    setNote("");
    const d = last10(v);
    if (d.length === 10 && /^[\d+\-\s]+$/.test(v.trim())) {
      const m = parties.find((p) => last10(p.phone) === d);
      if (m) pick(m);
    }
  };

  const fmtB = (v: number) => "৳ " + Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div>
      <label className="label">{cust ? t.customer : t.supplier}</label>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* খোঁজা + তালিকা */}
        <div ref={box} className="relative">
          <div className="flex">
            <input
              value={open ? q : sel ? sel.name : q}
              onChange={(e) => onSearch(e.target.value)}
              onFocus={() => setQ("")}
              id="party-search"
              onKeyDown={(e) => {
                if (!open) {
                  // বন্ধ তালিকায় ↓ চাপলে খুলবে
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setOpen(true);
                    setHi(0);
                  }
                  return;
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, hits.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (hits[hi]) pick(hits[hi]);
                  else if (q.trim()) startAdd();
                } else if (e.key === "Escape") setOpen(false);
              }}
              placeholder={t.search}
              className={`input rounded-r-none ${sel && !open ? "font-semibold" : ""}`}
            />
            <button type="button" onClick={startAdd} title={t.addNew} aria-label={t.addNew} className="shrink-0 rounded-r-lg border border-l-0 border-gray-300 bg-gray-50 px-3 text-lg leading-none font-bold text-brand hover:bg-brand hover:text-white">
              +
            </button>
          </div>
          {open && (
            <div className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
              {cust && (
                <button type="button" onMouseDown={(e) => {
                    e.preventDefault();
                    pick(null);
                  }} className="block w-full px-3 py-2 text-left text-gray-600 hover:bg-gray-50">
                  — {t.walkIn} —
                </button>
              )}
              {hits.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(p);
                  }}
                  onMouseEnter={() => setHi(i)}
                  ref={i === hi ? scrollHi : undefined}
                  className={`flex w-full justify-between gap-2 px-3 py-2 text-left ${i === hi ? "bg-blue-50" : ""} ${p.id === partyId ? "font-semibold" : ""}`}
                >
                  <span className="truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-gray-500">
                    {p.phone}
                    {p.balance && Math.abs(p.balance) > 0.004 ? (
                      <b className={`ml-2 ${(cust ? p.balance > 0 : p.balance < 0) ? "text-green-700" : "text-red-700"}`}>{fmtB(p.balance)}</b>
                    ) : null}
                  </span>
                </button>
              ))}
              {q.trim() && hits.length === 0 && <div className="px-3 py-2 text-gray-500">&ldquo;{q.trim()}&rdquo; {t.notFound}</div>}
              {q.trim() && (
                <button type="button" onMouseDown={(e) => {
                  e.preventDefault();
                  startAdd();
                }} className="flex w-full items-center gap-2 border-t px-3 py-2 text-left font-semibold text-brand hover:bg-blue-50">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">+</span>
                  {t.addNew}: &ldquo;{q.trim()}&rdquo;
                </button>
              )}
            </div>
          )}
        </div>

        {/* বিক্রয়: প্রাইস লিস্ট; ক্রয়: বাছাই করা সাপ্লায়ার */}
        {rightSlot ?? (
          <select value={partyId ?? ""} onChange={(e) => pick(parties.find((p) => p.id === Number(e.target.value)) ?? null)} className="input">
            <option value="">{cust ? t.walkIn : t.noSupplier}</option>
            {sel && <option value={sel.id}>{sel.name}</option>}
          </select>
        )}

      </div>
      {(note || (cust && sel?.priceTier)) && (
        <div className="mt-1 flex flex-wrap gap-3 text-xs">
          {cust && sel?.priceTier && (
            <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
              {lang === "bn" ? "দামের ক্যাটাগরি: " : "Price list: "}
              {TIERS.find((x) => x.key === sel.priceTier)?.label ?? sel.priceTier}
            </span>
          )}
          {note && <span className="text-amber-700">{note}</span>}
        </div>
      )}

      {adding && (
        <ContactForm
          initial={adding}
          lang={lang}
          mode="popup"
          onCancel={() => setAdding(null)}
          onSaved={(r) => {
            setAdding(null);
            setQ("");
            const id = cust ? r.customerId : r.supplierId;
            if (!id) return;
            const p: PartyOpt = parties.find((x) => x.id === id) ?? { id, name: r.name, phone: r.phone, balance: 0, priceTier: r.priceTier };
            onAdded(p);
            setPartyId(id);
            setNote(r.existed ? t.existed : "");
          }}
        />
      )}
    </div>
  );
}

/** ডান পাশের কার্ড: বাছাই করা কাস্টমার/সাপ্লায়ারের পূর্বের জের ও এই বিলসহ জের */
function PartyBalance({ kind, lang, party, due }: { kind: "customer" | "supplier"; lang: "bn" | "en"; party: PartyOpt | null; due: number }) {
  const t = PL[lang];
  const cust = kind === "customer";
  const bal = party?.balance ?? 0;
  // কাস্টমারে + = পাওনা (সবুজ), − = অগ্রিম (লাল); সাপ্লায়ারে + = দেনা (লাল), − = অগ্রিম (সবুজ)
  const tone = (v: number) => (Math.abs(v) < 0.005 ? "gray" : (cust ? v > 0 : v < 0) ? "green" : "red");
  const word = (v: number) => (cust ? (v > 0 ? t.recv : t.adv) : v > 0 ? t.pay : t.adv);
  const fmtB = (v: number) => "৳ " + Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const after = bal + due;
  const c = tone(bal);
  const box = { gray: "border-gray-200 bg-gray-50", green: "border-green-400 bg-green-50", red: "border-red-400 bg-red-50" }[c];
  const txt = { gray: "text-gray-500", green: "text-green-700", red: "text-red-700" };
  return (
    <div className={`rounded-xl border-2 px-4 py-3 ${party ? box : "border-dashed border-gray-200 bg-white"}`} aria-live="polite">
      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
        <span>
          {t.prev}
          {party && Math.abs(bal) >= 0.005 ? ` (${word(bal)})` : ""}
        </span>
        {party && <span className="truncate font-semibold text-gray-700">{party.name}</span>}
      </div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${party ? txt[c] : "text-gray-300"}`}>{!party ? "—" : Math.abs(bal) < 0.005 ? t.noBal : fmtB(bal)}</div>
      {party && Math.abs(due) > 0.004 && (
        <div className="mt-1 border-t border-black/5 pt-1 text-xs text-gray-600">
          {t.after}: <b className={txt[tone(after)]}>{fmtB(after)}</b> ({Math.abs(after) < 0.005 ? t.noBal : word(after)})
        </div>
      )}
      {cust && party?.limit && after > party.limit + 0.004 ? (
        <p role="alert" className="mt-2 rounded-lg bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-950">{lang === "bn" ? `বাকির সীমা ${fmtB(party.limit)}। এই বিলসহ ${fmtB(after - party.limit)} বেশি হচ্ছে।` : `Credit limit ${fmtB(party.limit)}. This bill goes over by ${fmtB(after - party.limit)}.`}</p>
      ) : null}
    </div>
  );
}

/** সার্চের ফল থেকে বিবরণের তথ্য */
function details(it: ItemHit): Pick<EditorLine, "barcode" | "variants" | "mrp" | "cost" | "meta" | "remarks"> {
  return {
    barcode: it.barcode,
    variants: it.variants && it.variants.length > 1 ? it.variants : null,
    mrp: Number(it.salePrice) || 0,
    cost: Number(it.purchasePrice) || 0,
    meta: hitMeta(it),
    remarks: "",
  };
}

/**
 * ক্রয়ের নতুন লাইন: দাম = মুদ্রিত মূল্য, আর শেষ কেনা দাম পর্যন্ত বাকিটা ছাড় (%)।
 * যেমন মুদ্রিত ৯৫০, শেষ ক্রয় ৪৫০ → দাম ৯৫০, ছাড় ৫২.৬৩%, রেট ৪৫০।
 * মুদ্রিত মূল্য না থাকলে বা ক্রয়মূল্যের চেয়ে কম হলে আগের মতো দাম = ক্রয়মূল্য, ছাড় ০।
 */
function costAsDiscount(mrp: number, cost: number): { price: string; discount: string; pct: string; rate?: string } {
  if (!(mrp > 0) || !(cost >= 0) || cost >= mrp) return { price: String(cost > 0 ? cost : mrp > 0 ? mrp : 0), discount: "0", pct: "0" };
  return { price: String(mrp), discount: r2(mrp - cost), pct: String(Math.round((1 - cost / mrp) * 1e6) / 1e4), rate: String(cost) };
}

const pctOf = (l: EditorLine) => {
  if (l.pct !== undefined && l.pct.trim() !== "") return l.pct;
  const g = Number(l.qty) * Number(l.price);
  return g > 0 ? r2((Number(l.discount) / g) * 100) : "0";
};
const rateOf = (l: EditorLine) => {
  const q = Number(l.qty);
  return q > 0 ? Number(l.price) - Number(l.discount) / q : Number(l.price);
};

/** বিক্রির আসল একক দাম (keep = অতিরিক্ত ছাড়ের পরের অংশ) ক্রয়মূল্যের কম কি না; ক্রয়মূল্য জানা না থাকলে নয় */
const belowCost = (l: EditorLine, keep: number) => (l.cost ?? 0) > 0 && Number(l.qty) > 0 && rateOf(l) * keep < (l.cost ?? 0) - 0.01;

/** গণনা থেকে আসা মান — টাইপ করার সময় নিজের লেখা ধরে রাখে, বাইরে গেলে হিসাবের মান দেখায় */
function CalcInput({ value, onValue, className, title }: { value: string; onValue: (v: string) => void; className?: string; title?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? value}
      onFocus={(e) => {
        setDraft(value);
        e.target.select();
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        onValue(e.target.value);
      }}
      onBlur={() => setDraft(null)}
      inputMode="decimal"
      title={title}
      className={className}
    />
  );
}

/** বিক্রয় / ক্রয়ের লাইন: S/L · Product · Details · Rate · Qty · Discount(%) · Remarks · Amount · Actions */
function MoneyLines({
  mode,
  lang,
  lines,
  setLines,
  setLine,
  lineTotal,
  keep,
  onRefresh,
  refreshing,
  refreshedAt,
}: {
  mode: DocMode;
  lang: "bn" | "en";
  lines: EditorLine[];
  setLines: React.Dispatch<React.SetStateAction<EditorLine[]>>;
  setLine: (i: number, patch: Partial<EditorLine>) => void;
  lineTotal: (l: EditorLine) => number;
  /** অতিরিক্ত ছাড়ের পর দামের কত অংশ থাকে (১ = ছাড় নেই) */
  keep: number;
  onRefresh: () => void;
  refreshing: boolean;
  refreshedAt: string;
}) {
  const bn = lang === "bn";
  const sale = mode === "sale";
  const move = (i: number, d: -1 | 1) =>
    setLines((ls) => {
      const j = i + d;
      if (j < 0 || j >= ls.length) return ls;
      const c = [...ls];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  const totalQty = lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  const totalAmt = lines.reduce((a, l) => a + lineTotal(l), 0);
  const totalDisc = lines.reduce((a, l) => a + (Number(l.discount) || 0), 0);
  const inp = "w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm tabular-nums outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[1000px] text-sm">
        <thead>
          <tr className="bg-[#212529] text-left text-[13px] font-semibold text-white [&_th]:px-2.5 [&_th]:py-2.5">
            <th className="w-12">S/L</th>
            <th>{bn ? "পণ্য" : "Product"}</th>
            <th className="w-[210px]">{bn ? "বিবরণ" : "Details"}</th>
            <th className="w-28 text-right">{bn ? "রেট" : "Rate"}</th>
            <th className="w-32">{bn ? "পরিমাণ" : "Qty"}</th>
            <th className="w-28">{bn ? "ছাড় (%)" : "Discount(%)"}</th>
            <th className="w-36">{bn ? "মন্তব্য" : "Remarks"}</th>
            <th className="w-28 text-right">{bn ? "টাকা" : "Amount"}</th>
            <th className="w-24 text-center">
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                title={
                  (sale
                    ? bn ? "স্টক রিফ্রেশ — অন্য ট্যাবে স্টক ঠিক করার পর চাপুন" : "Refresh stock"
                    : bn ? "আইটেম রিলোড — অন্য ট্যাবে নতুন আইটেম যোগ বা তথ্য বদলানোর পর চাপুন" : "Reload items") + (refreshedAt ? ` (${refreshedAt})` : "")
                }
                className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-1 text-[12px] font-bold text-gray-900 shadow-sm ring-1 ring-amber-200 hover:bg-amber-300 disabled:opacity-50"
              >
                <span className={refreshing ? "inline-block animate-spin" : "inline-block"}>⟳</span>
                {sale ? (bn ? "স্টক" : "Stock") : bn ? "রিলোড" : "Reload"}
              </button>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 align-top [&_td]:px-2.5 [&_td]:py-2">
          {lines.length === 0 && (
            <tr>
              <td colSpan={9} className="py-8 text-center text-gray-500">
                {bn ? "উপরে বারকোড স্ক্যান করুন বা নাম লিখে বই যোগ করুন" : "Scan a barcode or search above to add items"}
              </td>
            </tr>
          )}
          {lines.map((l, i) => {
            const over = sale && l.stock !== null && Number(l.qty) > Number(l.stock);
            const rate = rateOf(l);
            const low = sale && !over && belowCost(l, keep);
            return (
              <tr key={`${l.itemId}|${l.barcode ?? ""}|${i}`} className={over ? "bg-red-50/60" : low ? "bg-amber-50/70" : "hover:bg-gray-50"}>
                <td className="pt-3 text-gray-500">#{i + 1}</td>
                <td>
                  <div className="leading-snug font-medium">{l.name}</div>
                  {l.meta && <div className="text-xs leading-snug text-gray-500">{l.meta}</div>}
                  <VariantPick variants={l.variants} value={l.barcode} lang={lang} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? pickVariant(x, v, mode) : x)))} />
                </td>
                <td className="text-xs leading-relaxed text-gray-600">
                  <div>
                    {bn ? "মুদ্রিত মূল্য" : "Price"}: <b className="text-gray-800">{fmtNum(l.mrp ?? Number(l.price))}</b>
                  </div>
                  {l.stock !== null && (
                    <div className={over ? "font-semibold text-red-600" : ""}>
                      {bn ? "স্টক" : "Avl. Qty"}: {fmtNum(Number(l.stock))}
                      {over && (bn ? " — কম আছে!" : " — short!")}
                    </div>
                  )}
                  <div>
                    {bn ? "কোড" : "Code"}: <span className="font-mono">{l.barcode || l.sku}</span>
                  </div>
                  <div className="group inline-flex cursor-help items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5" title={bn ? "দেখতে মাউস রাখুন" : "Hover to see"}>
                    {bn ? "ক্রয়মূল্য" : "Cost"}:
                    <span className="tracking-widest text-gray-400 group-hover:hidden">••••</span>
                    <b className="hidden text-gray-800 group-hover:inline">{fmtNum(l.cost ?? 0)}</b>
                  </div>
                </td>
                <td>
                  <CalcInput
                    value={r2(rate)}
                    className={`${inp} text-right ${low ? "border-amber-500" : ""}`}
                    title={bn ? "ছাড়ের পরের একক দাম" : "Net unit rate"}
                    onValue={(v) => {
                      const r = Number(v);
                      const price = Number(l.price);
                      if (!Number.isFinite(r) || v.trim() === "") return;
                      if (r > price || price <= 0) setLine(i, { price: v, pct: "0", rate: undefined, tier: "", discAuto: false });
                      else setLine(i, { pct: String(Math.round((1 - r / price) * 1e6) / 1e4), rate: v, tier: "", discAuto: false });
                    }}
                  />
                  {Number(l.discount) > 0 && <div className="mt-0.5 text-right text-[11px] text-gray-400 line-through">{fmtNum(Number(l.price))}</div>}
                  {low && (
                    <div className="mt-0.5 text-right text-[11px] leading-tight font-semibold text-amber-700">
                      ⚠ {belowCost(l, 1) ? (bn ? "ক্রয়মূল্যের কম" : "Below cost") : bn ? "অতিরিক্ত ছাড়ে ক্রয়মূল্যের কম" : "Below cost after discount"}
                    </div>
                  )}
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <input value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} inputMode="decimal" className={`${inp} text-right ${over ? "border-red-400" : ""}`} />
                    <span className="w-8 text-xs text-gray-500">{l.unit}</span>
                  </div>
                </td>
                <td>
                  <CalcInput
                    value={pctOf(l)}
                    className={`${inp} text-right ${l.tier && l.discAuto ? "border-blue-300 bg-blue-50" : ""}`}
                    onValue={(v) => setLine(i, { pct: v, rate: undefined, tier: "", discAuto: false })}
                  />
                  {l.tier && l.discAuto && (
                    <div className="mt-0.5 text-right text-[10px] text-blue-600">{TIERS.find((x) => x.key === l.tier)?.label}</div>
                  )}
                </td>
                <td>
                  <input value={l.remarks ?? ""} maxLength={200} onChange={(e) => setLine(i, { remarks: e.target.value })} className={inp} />
                </td>
                <td className="pt-3 text-right font-semibold tabular-nums">
                  {fmtNum(lineTotal(l))}
                  {Number(l.discount) > 0 && <div className="text-[11px] font-normal text-orange-600">−{fmtNum(Number(l.discount))}</div>}
                </td>
                <td className="pt-2 text-center whitespace-nowrap">
                  <button type="button" disabled={i === lines.length - 1} onClick={() => move(i, 1)} className="rounded px-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30" title={bn ? "নিচে" : "Down"}>
                    ⌄
                  </button>
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded px-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30" title={bn ? "উপরে" : "Up"}>
                    ⌃
                  </button>
                  <button
                    type="button"
                    onClick={() => confirm(bn ? "এই লাইনটি সরাবেন?" : "Remove this line?") && setLines((ls) => ls.filter((_, j) => j !== i))}
                    className="rounded px-1.5 text-red-600 hover:bg-red-50"
                    title={bn ? "সরান" : "Remove"}
                  >
                    🗑
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
        {lines.length > 0 && (
          <tfoot>
            <tr className="border-t-2 border-teal-700 font-semibold [&_td]:px-2.5 [&_td]:py-2.5">
              <td colSpan={4} className="text-right">
                {bn ? "মোট পরিমাণ:" : "Total Quantity:"}
              </td>
              <td className="tabular-nums">{fmtNum(totalQty)}</td>
              <td className="text-right text-xs font-normal text-orange-600">{totalDisc > 0 ? `${bn ? "ছাড়" : "Disc."} −${fmtNum(totalDisc)}` : ""}</td>
              <td />
              <td className="text-right tabular-nums">{fmtNum(totalAmt)}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

const fmtNum = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

