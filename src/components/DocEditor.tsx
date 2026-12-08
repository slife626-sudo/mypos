"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { ItemHit } from "@/lib/item-hit";
import { ContactForm } from "@/components/ContactForm";
import { emptyContact, type ContactInput } from "@/lib/contact-types";
import { TIERS } from "@/lib/tiers";

export type DocMode = "sale" | "purchase" | "transfer" | "adjust";
export type ActionState = { error?: string } | null;
type Opt = { id: number; name: string };
export type PartyOpt = Opt & { phone?: string | null; balance?: number; priceTier?: string | null };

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
  note?: string;
  adjustKind?: "opening" | "adjust";
  lines: EditorLine[];
};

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

const METHODS = [
  { v: "cash", bn: "নগদ", en: "Cash" },
  { v: "bkash", bn: "বিকাশ", en: "bKash" },
  { v: "nagad", bn: "নগদ (মোবাইল)", en: "Nagad" },
  { v: "bank", bn: "ব্যাংক", en: "Bank" },
  { v: "card", bn: "কার্ড", en: "Card" },
];

const n = (s: string) => {
  const v = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DocEditor({
  mode,
  lang,
  action,
  warehouses,
  parties = [],
  initial,
}: {
  mode: DocMode;
  lang: "bn" | "en";
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  warehouses: Opt[];
  parties?: PartyOpt[];
  initial: EditorInitial;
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
  const [paidTouched, setPaidTouched] = useState(mode === "sale" || Boolean(initial.paid && initial.lines.length));
  const [method, setMethod] = useState(initial.paymentMethod ?? "cash");
  const [note, setNote] = useState(initial.note ?? "");
  const [adjustKind, setAdjustKind] = useState<"opening" | "adjust">(initial.adjustKind ?? "adjust");
  const [lines, setLines] = useState<EditorLine[]>(initial.lines);
  const [lineWh, setLineWh] = useState<number | null>(initial.warehouseId ?? warehouses[0]?.id ?? null);

  const hasMoney = mode === "sale" || mode === "purchase";
  // কাস্টমারের ডিফল্ট দামের ক্যাটাগরি → প্রতিটা লাইনের ছাড়
  const tier = mode === "sale" ? (partyList.find((p) => p.id === partyId)?.priceTier ?? "") : "";
  const tierRef = useRef(tier);
  useEffect(() => {
    if (tierRef.current === tier) return;
    tierRef.current = tier;
    // কাস্টমার বদলালে হাতে বদলানো হয়নি এমন লাইনের ছাড় নতুন ক্যাটাগরিতে
    setLines((ls) => ls.map((l) => (l.discAuto || (!l.tier && n(l.discount) === 0) ? withTier(l, tier) : l)));
  }, [tier]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasPrice = mode !== "transfer";
  const showStock = mode === "sale" || mode === "transfer" || mode === "adjust";

  const lineTotal = (l: EditorLine) => (hasPrice ? n(l.qty) * n(l.price) - (hasMoney ? n(l.discount) : 0) : 0);
  const subtotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines]); // eslint-disable-line react-hooks/exhaustive-deps
  const grand = Math.max(0, subtotal - n(discount) + (mode === "sale" ? n(charge) : 0));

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
        const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}&wh=${warehouseId ?? 0}`);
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
  }, [q, warehouseId]);

  const addItem = (it: ItemHit) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.itemId === it.id);
      if (i >= 0) {
        const copy = [...ls];
        copy[i] = { ...copy[i], qty: String(n(copy[i].qty) + 1), stock: it.stock };
        return copy;
      }
      if (mode === "sale") {
        const base = Number(it.salePrice);
        const line: EditorLine = { itemId: it.id, sku: it.sku, name: it.name, unit: it.unit, qty: "1", price: String(base), discount: "0", stock: it.stock, base, tiers: it.tiers ?? null };
        return [...ls, withTier(line, tier)];
      }
      return [
        ...ls,
        { itemId: it.id, sku: it.sku, name: it.name, unit: it.unit, qty: "1", price: String(Number(it.purchasePrice)), discount: "0", stock: it.stock },
      ];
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
      fetch(`/api/items/search?q=${encodeURIComponent(code)}&wh=${warehouseId ?? 0}`)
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
        return m.tier && m.discAuto ? { ...m, discount: r2((n(m.qty) * n(m.price) * tierPct(m, m.tier)) / 100) } : m;
      }),
    );


  const payload = JSON.stringify({
    docDate,
    warehouseId,
    toWarehouseId,
    partyId,
    supplierRef,
    discount,
    serviceCharge: mode === "sale" ? charge : "0",
    paid,
    paymentMethod: method,
    note,
    adjustKind,
    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, price: l.price, discount: l.discount, priceTier: l.tier || null })),
  });

  const due = grand - n(paid);

  const saveBtn = (
    <div className={hasMoney ? "" : "flex justify-end"}>
      <button disabled={pending || lines.length === 0} className={`btn-primary py-2.5 text-base disabled:opacity-50 ${hasMoney ? "w-full justify-center" : "px-6"}`}>
        {pending ? t.saving : t.save}
      </button>
    </div>
  );

  return (
    <form action={formAction} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <div className={hasMoney ? "grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]" : ""}>
      <div className="min-w-0 space-y-4">
      <input type="hidden" name="payload" value={payload} />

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
          <div className={mode === "sale" ? "md:col-span-8" : "md:col-span-6"}>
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
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${i === hi ? "bg-brand-light" : ""}`}
                >
                  <span className="w-28 shrink-0 font-mono text-xs text-gray-500">{h.sku}</span>
                  <span className="flex-1">
                    {h.name}
                    {h.nameBn && h.nameBn !== h.name ? <span className="text-gray-500"> · {h.nameBn}</span> : null}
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
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>{t.item}</th>
              {showStock && <th className="text-right">{t.stock}</th>}
              <th className="w-28 text-right">{t.qty}</th>
              {hasPrice && <th className="w-32 text-right">{mode === "sale" ? t.price : mode === "purchase" ? t.cost : t.unitCost}</th>}
              {hasMoney && <th className={`${mode === "sale" ? "w-60" : "w-28"} text-right`}>{t.lineDisc}</th>}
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
              const over = (mode === "sale" || mode === "transfer") && l.stock !== null && n(l.qty) > n(l.stock);
              return (
                <tr key={l.itemId}>
                  <td className="text-gray-400">{i + 1}</td>
                  <td>
                    <div>{l.name}</div>
                    <div className="font-mono text-xs text-gray-500">{l.sku}</div>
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
                      {mode === "sale" ? (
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
                            onChange={(e) => setLine(i, { discount: e.target.value, discAuto: false })}
                            inputMode="decimal"
                            title={l.tier && !l.discAuto ? (lang === "bn" ? "হাতে বদলানো" : "Edited by hand") : undefined}
                            className={`input w-24 text-right tabular-nums ${l.tier && !l.discAuto ? "border-amber-400" : ""}`}
                          />
                        </div>
                      ) : (
                        <input value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value })} inputMode="decimal" className="input text-right tabular-nums" />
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

      {/* নোট */}
      <div className="card">
        <label className="label">{t.note}</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="input" />
      </div>
      {!hasMoney && saveBtn}
    </div>

    {/* ডান পাশ: পূর্বের জের, মোট ও পেমেন্ট, সেভ */}
    {hasMoney && (
      <aside className="space-y-4 xl:sticky xl:top-4">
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
                  className="input w-28 pl-5 text-right tabular-nums"
                />
              </div>
            </div>
          </div>
          {mode === "sale" && (
            <div className="flex items-center justify-between gap-4">
              <span>{t.charge} (+)</span>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-gray-500">৳</span>
                <input value={charge} onChange={(e) => setCharge(e.target.value)} inputMode="decimal" className="input w-28 pl-5 text-right tabular-nums" />
              </div>
            </div>
          )}
          <Row label={t.grand} value={fmt(grand)} strong />
          <div className="flex items-center justify-between gap-4">
            <span>{t.method}</span>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="input w-36">
              {METHODS.map((m) => (
                <option key={m.v} value={m.v}>{m[lang]}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>{t.paid}</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => { setPaid(grand.toFixed(2)); setPaidTouched(false); }} className="btn-outline px-2 text-xs">
                {t.fullPaid}
              </button>
              <input
                value={paid}
                onChange={(e) => { setPaid(e.target.value); setPaidTouched(true); }}
                inputMode="decimal"
                className="input w-36 text-right tabular-nums"
              />
            </div>
          </div>
          {due >= 0 ? (
            <Row label={t.due} value={fmt(due)} className={due > 0 ? "text-red-600" : "text-green-700"} />
          ) : (
            <Row label={t.change} value={fmt(-due)} className="text-amber-700" />
          )}
        </div>
        {saveBtn}
      </aside>
    )}
    </div>
    </form>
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
  kind,
  lang,
  parties,
  partyId,
  setPartyId,
  onAdded,
  due,
}: {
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
              onKeyDown={(e) => {
                if (!open) return;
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

        {/* সাধারণ কাস্টমার / বাছাই করা */}
        <select value={partyId ?? ""} onChange={(e) => pick(parties.find((p) => p.id === Number(e.target.value)) ?? null)} className="input">
          <option value="">{cust ? t.walkIn : t.noSupplier}</option>
          {sel && <option value={sel.id}>{sel.name}</option>}
        </select>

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
    </div>
  );
}
