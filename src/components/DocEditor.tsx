"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { ItemHit } from "@/lib/item-hit";

export type DocMode = "sale" | "purchase" | "transfer" | "adjust";
export type ActionState = { error?: string } | null;
type Opt = { id: number; name: string };

export type EditorLine = {
  itemId: number;
  sku: string;
  name: string;
  unit: string;
  qty: string;
  price: string;
  discount: string;
  stock: string | null;
};

export type EditorInitial = {
  docDate: string;
  warehouseId: number | null;
  toWarehouseId?: number | null;
  partyId?: number | null;
  supplierRef?: string;
  discount?: string;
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
    subtotal: "সাবটোটাল", discount: "ছাড়", grand: "সর্বমোট", paid: "পরিশোধ", due: "বাকি", change: "ফেরত দিতে হবে",
    method: "পেমেন্ট মাধ্যম", note: "নোট", save: "সেভ করুন", saving: "সেভ হচ্ছে…", empty: "অন্তত একটা আইটেম যোগ করুন",
    noHit: "কিছু পাওয়া যায়নি", fullPaid: "পুরো", adjustHint: "স্টক বাড়াতে + আর কমাতে − (যেমন -2) লিখুন",
    overStock: "স্টকের চেয়ে বেশি", remove: "সরান",
  },
  en: {
    date: "Date", warehouse: "Warehouse", from: "From", to: "To", customer: "Customer", supplier: "Supplier",
    walkIn: "— Walk-in (cash) customer —", noSupplier: "— Select supplier —", filter: "Filter by name/phone",
    supplierRef: "Supplier invoice no.", scan: "Scan barcode or type name/SKU…", item: "Item", qty: "Qty",
    price: "Price", cost: "Cost", unitCost: "Unit cost", lineDisc: "Disc.", total: "Total", stock: "Stock",
    subtotal: "Subtotal", discount: "Discount", grand: "Grand total", paid: "Paid", due: "Due", change: "Change to return",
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
  parties?: (Opt & { phone?: string | null })[];
  initial: EditorInitial;
}) {
  const t = L[lang];
  const [state, formAction, pending] = useActionState(action, null);

  const [docDate, setDocDate] = useState(initial.docDate);
  const [warehouseId, setWarehouseId] = useState<number | null>(initial.warehouseId ?? warehouses[0]?.id ?? null);
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(initial.toWarehouseId ?? null);
  const [partyId, setPartyId] = useState<number | null>(initial.partyId ?? null);
  const [partyFilter, setPartyFilter] = useState("");
  const [supplierRef, setSupplierRef] = useState(initial.supplierRef ?? "");
  const [discount, setDiscount] = useState(initial.discount ?? "0");
  const [paid, setPaid] = useState(initial.paid ?? "0");
  const [paidTouched, setPaidTouched] = useState(Boolean(initial.paid && initial.lines.length));
  const [method, setMethod] = useState(initial.paymentMethod ?? "cash");
  const [note, setNote] = useState(initial.note ?? "");
  const [adjustKind, setAdjustKind] = useState<"opening" | "adjust">(initial.adjustKind ?? "adjust");
  const [lines, setLines] = useState<EditorLine[]>(initial.lines);
  const [lineWh, setLineWh] = useState<number | null>(initial.warehouseId ?? warehouses[0]?.id ?? null);

  const hasMoney = mode === "sale" || mode === "purchase";
  const hasPrice = mode !== "transfer";
  const showStock = mode === "sale" || mode === "transfer" || mode === "adjust";

  const lineTotal = (l: EditorLine) => (hasPrice ? n(l.qty) * n(l.price) - (hasMoney ? n(l.discount) : 0) : 0);
  const subtotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines]); // eslint-disable-line react-hooks/exhaustive-deps
  const grand = Math.max(0, subtotal - n(discount));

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
      const price = mode === "sale" ? it.salePrice : it.purchasePrice;
      return [
        ...ls,
        { itemId: it.id, sku: it.sku, name: it.name, unit: it.unit, qty: "1", price: String(Number(price)), discount: "0", stock: it.stock },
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

  const setLine = (i: number, patch: Partial<EditorLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const filteredParties = useMemo(() => {
    const f = partyFilter.trim().toLowerCase();
    if (!f) return parties;
    return parties.filter((p) => p.name.toLowerCase().includes(f) || (p.phone ?? "").includes(f) || p.id === partyId);
  }, [parties, partyFilter, partyId]);

  const payload = JSON.stringify({
    docDate,
    warehouseId,
    toWarehouseId,
    partyId,
    supplierRef,
    discount,
    paid,
    paymentMethod: method,
    note,
    adjustKind,
    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, price: l.price, discount: l.discount })),
  });

  const due = grand - n(paid);

  return (
    <form action={formAction} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <input type="hidden" name="payload" value={payload} />

      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      {/* হেডার */}
      <div className="card grid grid-cols-1 gap-4 md:grid-cols-4">
        <div>
          <label className="label">{t.date}</label>
          <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="input" required />
        </div>
        <div>
          <label className="label">{mode === "transfer" ? t.from : t.warehouse}</label>
          <select value={warehouseId ?? ""} onChange={(e) => setWarehouseId(Number(e.target.value) || null)} className="input" required>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
        {mode === "adjust" && (
          <div className="md:col-span-2">
            <label className="label">{lang === "bn" ? "ধরন" : "Kind"}</label>
            <select value={adjustKind} onChange={(e) => setAdjustKind(e.target.value as "opening" | "adjust")} className="input">
              <option value="adjust">{lang === "bn" ? "স্টক সমন্বয় (গণনার পর কম/বেশি, নষ্ট, হারানো)" : "Adjustment (count difference, damage, loss)"}</option>
              <option value="opening">{lang === "bn" ? "ওপেনিং স্টক (শুরুর মজুদ)" : "Opening stock"}</option>
            </select>
          </div>
        )}
        {mode === "transfer" && (
          <div>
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
          <div className="md:col-span-2">
            <label className="label">{mode === "sale" ? t.customer : t.supplier}</label>
            <div className="flex gap-2">
              <input value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} placeholder={t.filter} className="input w-40 shrink-0" />
              <select value={partyId ?? ""} onChange={(e) => setPartyId(Number(e.target.value) || null)} className="input">
                <option value="">{mode === "sale" ? t.walkIn : t.noSupplier}</option>
                {filteredParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.phone ? ` — ${p.phone}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {mode === "purchase" && (
          <div>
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
              {hasMoney && <th className="w-28 text-right">{t.lineDisc}</th>}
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
                      <input value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value })} inputMode="decimal" className="input text-right tabular-nums" />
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

      {/* মোট ও পেমেন্ট */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="card">
          <label className="label">{t.note}</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="input" />
        </div>
        {hasMoney ? (
          <div className="card space-y-2 text-sm">
            <Row label={t.subtotal} value={fmt(subtotal)} />
            <div className="flex items-center justify-between gap-4">
              <span>{t.discount}</span>
              <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" className="input w-36 text-right tabular-nums" />
            </div>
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
        ) : (
          <div />
        )}
      </div>

      <div className="flex justify-end">
        <button disabled={pending || lines.length === 0} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
          {pending ? t.saving : t.save}
        </button>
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
