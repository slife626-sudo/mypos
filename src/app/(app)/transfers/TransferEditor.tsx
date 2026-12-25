"use client";

import { scrollHi } from "@/lib/ui-keys";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { hitMeta, type HitVariant, type ItemHit } from "@/lib/item-hit";
import { VariantPick } from "@/components/VariantPick";
import type { ActionState } from "@/components/DocEditor";

type Wh = { id: number; name: string };
export type TransferLine = Line;
type Line = {
  itemId: number;
  sku: string;
  barcode: string | null;
  name: string;
  meta: string;
  unit: string;
  qty: string;
  condition: "good" | "damaged";
  salePrice: number;
  cost: number;
  /** উৎস ওয়্যারহাউসে স্টক; null = প্যাকেজ/সার্ভিস (হিসাব নেই), undefined = লোড হচ্ছে */
  stock: number | null | undefined;
  /** একই বইয়ের একাধিক বারকোড থাকলে তালিকা (প্রতিটার স্টকসহ) */
  variants?: HitVariant[] | null;
};

const n = (v: string | number | null | undefined) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const fmt = (v: number, d = 2) => v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

const T = {
  bn: {
    info: "ট্রান্সফারের তথ্য",
    date: "তারিখ",
    from: "যেখান থেকে",
    to: "যেখানে যাবে",
    swap: "অদলবদল",
    note: "বিবরণ / নোট",
    notePh: "যেমন: শাখায় বইমেলার জন্য পাঠানো",
    summary: "সারসংক্ষেপ",
    titles: "আইটেম (টাইটেল)",
    totalQty: "মোট পরিমাণ",
    damaged: "ক্ষতিগ্রস্ত",
    mrpValue: "মুদ্রিত মূল্যে মোট",
    costValue: "ক্রয়মূল্যে মোট",
    save: "ট্রান্সফার সেভ করুন",
    saving: "সেভ হচ্ছে…",
    cancel: "বাতিল",
    scan: "বারকোড / SKU স্ক্যান",
    scanPh: "স্ক্যান করে Enter…",
    search: "নাম দিয়ে খুঁজুন",
    searchPh: "বইয়ের নাম, কোড, প্রকাশনী…",
    notFound: "এই কোডের কোনো আইটেম পাওয়া যায়নি",
    noHits: "কিছু পাওয়া যায়নি",
    inStock: "স্টক",
    sl: "#",
    item: "বই / আইটেম",
    avl: "স্টক আছে",
    qty: "পরিমাণ",
    cond: "অবস্থা",
    good: "ভালো",
    bad: "ক্ষতিগ্রস্ত",
    mrp: "মুদ্রিত মূল্য",
    mrpTotal: "মোট (মুদ্রিত)",
    cost: "ক্রয়মূল্য",
    costTotal: "মোট (ক্রয়)",
    empty: "এখনো কোনো বই যোগ করা হয়নি — ডানে উপরে স্ক্যান করুন বা নাম দিয়ে খুঁজুন।",
    total: "মোট",
    over: "স্টকের চেয়ে বেশি",
    sameWh: "যেখান থেকে আর যেখানে যাবে — একই ওয়্যারহাউস হতে পারবে না",
    overMsg: (k: number) => `${k}টি লাইনে স্টকের চেয়ে বেশি পরিমাণ দেওয়া হয়েছে`,
    remove: "সরান",
    confirmRemove: "এই লাইনটি সরাবেন?",
    clear: "সব মুছুন",
    confirmClear: "সব লাইন মুছে ফেলবেন?",
    refresh: "স্টক রিফ্রেশ",
    na: "—",
  },
  en: {
    info: "Transfer details",
    date: "Date",
    from: "From",
    to: "To",
    swap: "Swap",
    note: "Description / note",
    notePh: "e.g. sent to branch for book fair",
    summary: "Summary",
    titles: "Items (titles)",
    totalQty: "Total quantity",
    damaged: "Damaged",
    mrpValue: "Total at MRP",
    costValue: "Total at cost",
    save: "Save transfer",
    saving: "Saving…",
    cancel: "Cancel",
    scan: "Scan barcode / SKU",
    scanPh: "Scan and press Enter…",
    search: "Search by name",
    searchPh: "Book name, code, publisher…",
    notFound: "No item with this code",
    noHits: "Nothing found",
    inStock: "Stock",
    sl: "#",
    item: "Book / item",
    avl: "Avl. qty",
    qty: "Quantity",
    cond: "Condition",
    good: "Good",
    bad: "Damaged",
    mrp: "MRP",
    mrpTotal: "Total (MRP)",
    cost: "Cost",
    costTotal: "Total (cost)",
    empty: "No items yet — scan or search on the top right.",
    total: "Total",
    over: "More than stock",
    sameWh: "Source and destination cannot be the same warehouse",
    overMsg: (k: number) => `${k} line(s) exceed available stock`,
    remove: "Remove",
    confirmRemove: "Remove this line?",
    clear: "Clear all",
    confirmClear: "Remove all lines?",
    refresh: "Refresh stock",
    na: "—",
  },
};

const metaOf = (it: ItemHit) => [it.sku, hitMeta(it, " · ")].filter(Boolean).join(" · ");

export function TransferEditor({
  lang,
  warehouses,
  today,
  action,
  initial,
  reqId,
  reqLabel,
  fairDraft,
}: {
  lang: "bn" | "en";
  warehouses: Wh[];
  today: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  /** রিকুইজিশন থেকে এলে: শাখা দুটো ও বইগুলো আগে থেকে বসানো */
  initial?: { from: number; to: number; note: string; lines: Line[] };
  reqId?: number;
  reqLabel?: string;
  /** বইমেলায় পাঠানোর তালিকা (খসড়া): স্টকের বেশি হলেও খসড়া সেভ হয়, চূড়ান্ত হয় না */
  fairDraft?: { fairId: number; listId?: number; back: string };
}) {
  const t = T[lang];
  const [state, formAction, pending] = useActionState(action, null);

  const [docDate, setDocDate] = useState(today);
  const [from, setFrom] = useState(initial?.from ?? warehouses[0]?.id ?? 0);
  const [to, setTo] = useState(initial?.to ?? warehouses[1]?.id ?? 0);
  const [note, setNote] = useState(initial?.note ?? "");
  const [lines, setLines] = useState<Line[]>(initial?.lines ?? []);
  const locked = Boolean(reqId || fairDraft);

  /* ───── উৎস ওয়্যারহাউস বদলালে স্টক নতুন করে আনা ───── */
  const stockReq = useRef(0);
  const loadStock = async (wh: number, ids: number[]) => {
    if (!ids.length) return;
    const id = ++stockReq.current;
    setLines((ls) => ls.map((l) => ({ ...l, stock: undefined })));
    try {
      const r = await fetch(`/api/items/stock?wh=${wh}&ids=${ids.join(",")}`);
      const j: { stock?: Record<string, string | null>; vars?: Record<string, HitVariant[]>; main?: Record<string, string | null> } = r.ok ? await r.json() : {};
      if (id !== stockReq.current) return;
      setLines((ls) =>
        ls.map((l) => {
          const v = j.stock?.[String(l.itemId)];
          const vs = j.vars?.[String(l.itemId)];
          if (vs && vs.length > 1) {
            // বারকোড ধরে স্টক
            const bc = vs.some((x) => x.barcode === l.barcode) ? l.barcode : j.main?.[String(l.itemId)] ?? vs[0].barcode;
            const vv = vs.find((x) => x.barcode === bc) ?? vs[0];
            return { ...l, variants: vs, barcode: vv.barcode, stock: vv.stock === null ? null : n(vv.stock) };
          }
          return { ...l, variants: null, stock: v === null ? null : v === undefined ? l.stock ?? 0 : n(v) };
        }),
      );
    } catch {
      /* নেটওয়ার্ক সমস্যা — আগের মতোই থাকবে */
    }
  };
  // রিকুইজিশনের বইগুলোর বর্তমান স্টক
  useEffect(() => {
    if (initial?.lines.length) void loadStock(initial.from, initial.lines.map((l) => l.itemId));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const changeFrom = (wh: number) => {
    setFrom(wh);
    if (wh === to) setTo(from); // একই হলে স্বয়ংক্রিয় অদলবদল
    void loadStock(wh, lines.map((l) => l.itemId));
  };
  const swap = () => {
    const f = from;
    setFrom(to);
    setTo(f);
    void loadStock(to, lines.map((l) => l.itemId));
  };

  /* ───── লাইন যোগ ───── */
  const addItem = (it: ItemHit) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.itemId === it.id && l.condition === "good" && (l.barcode ?? "") === (it.barcode ?? ""));
      if (i >= 0) {
        const c = [...ls];
        c[i] = { ...c[i], qty: String(n(c[i].qty) + 1), stock: it.stock === null ? null : n(it.stock) };
        return c;
      }
      return [
        ...ls,
        {
          itemId: it.id,
          sku: it.sku,
          barcode: it.barcode,
          name: it.name,
          meta: metaOf(it),
          unit: it.unit,
          qty: "1",
          condition: "good",
          salePrice: n(it.salePrice),
          cost: n(it.purchasePrice),
          stock: it.stock === null ? null : n(it.stock),
          variants: it.variants ?? null,
        },
      ];
    });
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const removeLine = (i: number) => {
    if (confirm(t.confirmRemove)) setLines((ls) => ls.filter((_, j) => j !== i));
  };

  /* ───── বারকোড স্ক্যান ───── */
  const [code, setCode] = useState("");
  const [scanMsg, setScanMsg] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);
  const onScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const c = code.trim();
    if (!c) return;
    setScanMsg("");
    const r = await fetch(`/api/items/search?q=${encodeURIComponent(c)}&wh=${from}`);
    const j: { items?: ItemHit[] } = r.ok ? await r.json() : {};
    const hit = (j.items ?? []).find((it) => it.barcode === c || it.sku === c);
    if (hit) {
      addItem(hit);
      setCode("");
    } else setScanMsg(t.notFound);
    scanRef.current?.focus();
  };

  /* ───── নাম দিয়ে খোঁজা ───── */
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setHits([]);
      return;
    }
    const id = ++searchSeq.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}&wh=${from}`);
        const j = r.ok ? await r.json() : { items: [] };
        if (id === searchSeq.current) {
          setHits(j.items ?? []);
          setHi(0);
          setOpen(true);
        }
      } finally {
        if (id === searchSeq.current) setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [q, from]);
  const pick = (it: ItemHit) => {
    addItem(it);
    setQ("");
    setHits([]);
    setOpen(false);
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
      e.preventDefault();
      if (hits[hi]) pick(hits[hi]);
    } else if (e.key === "Escape") setOpen(false);
  };

  /* ───── হিসাব ───── */
  // একই বই ভালো+ক্ষতিগ্রস্ত দুই লাইনে থাকলে স্টক যাচাই মোট পরিমাণে
  const usedByItem = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) m.set(`${l.itemId}|${l.barcode ?? ""}`, (m.get(`${l.itemId}|${l.barcode ?? ""}`) ?? 0) + n(l.qty));
    return m;
  }, [lines]);
  const isOver = (l: Line) => typeof l.stock === "number" && (usedByItem.get(`${l.itemId}|${l.barcode ?? ""}`) ?? 0) > l.stock + 1e-9;
  const overCount = lines.filter(isOver).length;
  const totals = useMemo(() => {
    let qty = 0, dmg = 0, mrp = 0, cost = 0;
    for (const l of lines) {
      const x = n(l.qty);
      qty += x;
      if (l.condition === "damaged") dmg += x;
      mrp += x * l.salePrice;
      cost += x * l.cost;
    }
    return { qty, dmg, mrp, cost, titles: new Set(lines.map((l) => l.itemId)).size };
  }, [lines]);

  const badQty = lines.some((l) => !(n(l.qty) > 0));
  const loading = lines.some((l) => l.stock === undefined);
  const same = from === to;
  const canSave = lines.length > 0 && !badQty && !overCount && !same && !loading && !pending;

  const payload = JSON.stringify({
    docDate,
    from,
    to,
    note,
    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, condition: l.condition, barcode: l.barcode })),
  });

  const whName = (id: number) => warehouses.find((w) => w.id === id)?.name ?? "";

  return (
    <form action={formAction} className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <input type="hidden" name="payload" value={payload} />
      {reqId ? <input type="hidden" name="reqId" value={reqId} /> : null}
      {fairDraft && <input type="hidden" name="fairId" value={fairDraft.fairId} />}
      {fairDraft?.listId ? <input type="hidden" name="listId" value={fairDraft.listId} /> : null}

      {/* ───── বাম প্যানেল ───── */}
      <aside className="space-y-4 lg:sticky lg:top-4 xl:top-18 lg:self-start">
        <div className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold text-gray-700">{t.info}</h2>
          {!fairDraft && (
            <div>
              <label className="label">{t.date}</label>
              <input type="date" className="input" value={docDate} onChange={(e) => setDocDate(e.target.value)} required />
            </div>
          )}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <label className="label">{t.from}</label>
            {locked && <p className="mb-2 rounded bg-violet-100 px-2 py-1 text-xs font-semibold text-violet-800">📋 {reqLabel}</p>}
            <select className="input bg-white" value={from} disabled={locked} onChange={(e) => changeFrom(Number(e.target.value))}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="my-2 flex justify-center">
              <button
                type="button"
                onClick={swap}
                disabled={locked}
                title={t.swap}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-600 shadow-sm hover:bg-blue-50 hover:text-blue-700"
              >
                ⇅
              </button>
            </div>
            <label className="label">{t.to}</label>
            <select className="input bg-white" value={to} disabled={locked} onChange={(e) => setTo(Number(e.target.value))}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id} disabled={w.id === from}>
                  {w.name}
                </option>
              ))}
            </select>
            {same && <p className="mt-1 text-xs text-red-600">{t.sameWh}</p>}
          </div>
          <div>
            <label className="label">{t.note}</label>
            <textarea className="input min-h-[70px]" value={note} placeholder={t.notePh} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <div className="card p-4">
          <h2 className="mb-2 text-sm font-semibold text-gray-700">{t.summary}</h2>
          <dl className="space-y-1.5 text-sm">
            <Row k={t.titles} v={fq(totals.titles)} />
            <Row k={t.totalQty} v={fq(totals.qty)} strong />
            {totals.dmg > 0 && <Row k={t.damaged} v={fq(totals.dmg)} cls="text-amber-700" />}
            <div className="my-2 border-t border-dashed" />
            <Row k={t.mrpValue} v={`৳ ${fmt(totals.mrp)}`} />
            <Row k={t.costValue} v={`৳ ${fmt(totals.cost)}`} strong />
          </dl>
          {lines.length > 0 && !same && (
            <p className="mt-3 rounded-md bg-blue-50 px-2 py-1.5 text-center text-xs text-blue-800">
              {whName(from)} → {whName(to)}
            </p>
          )}
        </div>

        {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
        {overCount > 0 && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{t.overMsg(overCount)}</p>}

        {fairDraft ? (
          <div className="space-y-2">
            <button type="submit" name="intent" value="save" className="btn-outline w-full" disabled={!(lines.length > 0 && !badQty && !loading && !pending)}>
              {pending ? t.saving : "💾 খসড়া সেভ করুন"}
            </button>
            <button type="submit" name="intent" value="final" className="btn-primary w-full" disabled={!canSave} title={overCount ? "লাল চিহ্নের বইগুলো স্টকে নেই বা কম" : undefined}>
              ✔ যাচাই শেষ, চূড়ান্ত করুন
            </button>
            {overCount > 0 && <p className="text-xs text-red-700">লাল চিহ্নের বইগুলো স্টকে নেই বা কম আছে। খসড়া সেভ করা যাবে, কিন্তু চূড়ান্ত করতে সংখ্যা কমান বা বাদ দিন।</p>}
            <Link href={fairDraft.back} className="btn-outline block w-full text-center">
              {t.cancel}
            </Link>
          </div>
        ) : (
          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1" disabled={!canSave}>
              {pending ? t.saving : t.save}
            </button>
            <Link href="/transfers" className="btn-outline">
              {t.cancel}
            </Link>
          </div>
        )}
      </aside>

      {/* ───── ডান: খোঁজা + টেবিল ───── */}
      <section className="min-w-0 space-y-3">
        <div className="card grid gap-3 p-3 md:grid-cols-[1fr_1.6fr]">
          <div>
            <label className="label">{t.scan}</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">▦</span>
              <input
                ref={scanRef}
                className="input pl-8 font-mono"
                value={code}
                placeholder={t.scanPh}
                onChange={(e) => {
                  setCode(e.target.value);
                  setScanMsg("");
                }}
                onKeyDown={onScan}
                autoFocus
              />
            </div>
            {scanMsg && <p className="mt-1 text-xs text-red-600">{scanMsg}</p>}
          </div>
          <div className="relative">
            <label className="label">{t.search}</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">⌕</span>
              <input
                ref={searchRef}
                className="input pl-8"
                value={q}
                placeholder={t.searchPh}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onSearchKey}
                onFocus={() => hits.length && setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)}
              />
              {searching && <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">…</span>}
            </div>
            {open && q.trim() && (
              <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                {hits.length === 0 && !searching && <li className="px-3 py-2 text-sm text-gray-500">{t.noHits}</li>}
                {hits.map((it, i) => {
                  const st = it.stock === null ? null : n(it.stock);
                  return (
                    <li
                      key={it.id}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(it);
                      }}
                      onMouseEnter={() => setHi(i)}
                      ref={i === hi ? scrollHi : undefined}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === hi ? "bg-blue-50" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {it.name}
                          {it.vdesc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs font-medium text-indigo-700">{it.vdesc}</span>}
                        </span>
                        <span className="block truncate text-xs text-gray-500">{[it.sku, it.publisher, it.author].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        <span className="block text-gray-500">৳ {fmt(n(it.salePrice))}</span>
                        {st !== null && (
                          <span className={`block font-semibold ${st > 0 ? "text-emerald-700" : "text-red-600"}`}>
                            {t.inStock}: {fq(st)}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="w-10 px-2 py-2.5 text-center">{t.sl}</th>
                <th className="px-2 py-2.5 text-left">{t.item}</th>
                <th className="w-24 px-2 py-2.5 text-right">{t.avl}</th>
                <th className="w-28 px-2 py-2.5 text-center">{t.qty}</th>
                <th className="w-32 px-2 py-2.5 text-center">{t.cond}</th>
                <th className="w-24 px-2 py-2.5 text-right">{t.mrp}</th>
                <th className="w-28 px-2 py-2.5 text-right">{t.mrpTotal}</th>
                <th className="w-24 px-2 py-2.5 text-right">{t.cost}</th>
                <th className="w-28 px-2 py-2.5 text-right">{t.costTotal}</th>
                <th className="w-10 px-2 py-2.5">
                  {lines.length > 1 && (
                    <button
                      type="button"
                      title={t.clear}
                      className="text-xs text-gray-400 hover:text-red-600"
                      onClick={() => confirm(t.confirmClear) && setLines([])}
                    >
                      ✕✕
                    </button>
                  )}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {lines.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-sm text-gray-400">
                    {t.empty}
                  </td>
                </tr>
              )}
              {lines.map((l, i) => {
                const over = isOver(l);
                const x = n(l.qty);
                return (
                  <tr key={`${l.itemId}-${i}`} className={over ? "bg-red-50/60" : l.condition === "damaged" ? "bg-amber-50/50" : ""}>
                    <td className="px-2 py-2 text-center text-gray-500">{i + 1}</td>
                    <td className="px-2 py-2">
                      <div className="font-medium leading-tight">{l.name}</div>
                      {l.meta && <div className="text-xs text-gray-500">{l.meta}</div>}
                      <VariantPick
                        variants={l.variants}
                        value={l.barcode}
                        lang={lang}
                        onChange={(v) => setLine(i, { barcode: v.barcode, stock: v.stock === null ? null : n(v.stock) })}
                      />
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {l.stock === undefined ? (
                        <span className="text-gray-400">…</span>
                      ) : l.stock === null ? (
                        <span className="text-gray-400">{t.na}</span>
                      ) : (
                        <span className={l.stock > 0 ? "text-emerald-700" : "text-red-600"}>{fq(l.stock)}</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={`input text-center tabular-nums ${over || !(x > 0) ? "border-red-400 ring-1 ring-red-300" : ""}`}
                        value={l.qty}
                        onChange={(e) => setLine(i, { qty: e.target.value })}
                        title={over ? t.over : undefined}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        className={`input ${l.condition === "damaged" ? "border-amber-400 text-amber-800" : ""}`}
                        value={l.condition}
                        onChange={(e) => setLine(i, { condition: e.target.value as Line["condition"] })}
                      >
                        <option value="good">{t.good}</option>
                        <option value="damaged">{t.bad}</option>
                      </select>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-gray-600">{fmt(l.salePrice)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmt(x * l.salePrice)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-gray-600">{fmt(l.cost)}</td>
                    <td className="px-2 py-2 text-right font-medium tabular-nums">{fmt(x * l.cost)}</td>
                    <td className="px-2 py-2 text-center">
                      <button type="button" title={t.remove} onClick={() => removeLine(i)} className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600">
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {lines.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-semibold">
                <tr>
                  <td colSpan={3} className="px-2 py-2.5 text-right">
                    {t.total}
                  </td>
                  <td className="px-2 py-2.5 text-center tabular-nums">{fq(totals.qty)}</td>
                  <td />
                  <td />
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmt(totals.mrp)}</td>
                  <td />
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmt(totals.cost)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </form>
  );
}

function Row({ k, v, strong, cls }: { k: string; v: string; strong?: boolean; cls?: string }) {
  return (
    <div className={`flex justify-between gap-2 ${cls ?? ""}`}>
      <dt className="text-gray-600">{k}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold text-gray-900" : ""}`}>{v}</dd>
    </div>
  );
}
