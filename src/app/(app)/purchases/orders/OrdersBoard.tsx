"use client";

import { scrollHi } from "@/lib/ui-keys";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { ItemHit } from "@/lib/item-hit";
import { addRequest, cancelRequests, setRequestQty } from "./actions";

export type ReqRow = {
  id: number;
  itemId: number;
  qty: number;
  warehouseId: number | null;
  wh: string;
  note: string;
  created: string;
  age: number;
  by: string;
  sku: string;
  barcode: string;
  name: string;
  cost: number;
  mrp: number;
  publisher: string;
  author: string;
  stock: number;
  stockAll: number;
};

const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

export function OrdersBoard({
  lang,
  rows,
  warehouses,
  canPurchase,
  boughtMonth,
  purchasesMonth,
}: {
  lang: "bn" | "en";
  rows: ReqRow[];
  warehouses: { id: number; name: string }[];
  canPurchase: boolean;
  boughtMonth: number;
  purchasesMonth: number;
}) {
  const bn = lang === "bn";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);

  /* ───── নতুন চাহিদা যোগ ───── */
  const [wh, setWh] = useState<number>(warehouses[0]?.id ?? 0);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [hi, setHi] = useState(0);
  const [pick, setPick] = useState<ItemHit | null>(null);
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const reqId = useRef(0);
  const qtyRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const query = q.trim();
    if (!query || pick) {
      setHits([]);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}&wh=${wh}`, { cache: "no-store" });
      const j = r.ok ? await r.json() : { items: [] };
      if (id === reqId.current) {
        setHits(j.items ?? []);
        setHi(0);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, wh, pick]);
  const choose = (it: ItemHit) => {
    setPick(it);
    setQ(it.name);
    setHits([]);
    setTimeout(() => qtyRef.current?.select(), 0);
  };
  const add = () => {
    if (!pick) return setMsg({ t: bn ? "আগে বই খুঁজে বাছাই করুন" : "Pick a book first", bad: true });
    start(async () => {
      const r = await addRequest({ itemId: pick.id, qty, warehouseId: wh, note });
      if (!r.ok) return setMsg({ t: r.error, bad: true });
      setMsg({ t: bn ? `✓ "${pick.name}" — ${qty} কপি তালিকায় যোগ হয়েছে` : `✓ Added "${pick.name}" × ${qty}` });
      setPick(null);
      setQ("");
      setQty("1");
      setNote("");
      router.refresh();
      searchRef.current?.focus();
    });
  };

  /* ───── ফিল্টার ও বাছাই ───── */
  const [fPub, setFPub] = useState("");
  const [fWh, setFWh] = useState("");
  const [fq2, setFq2] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const pubs = useMemo(() => [...new Set(rows.map((r) => r.publisher || "—"))].sort(), [rows]);
  const whs = useMemo(() => [...new Set(rows.map((r) => r.wh))].sort(), [rows]);
  const shown = useMemo(() => {
    const s = fq2.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!fPub || (r.publisher || "—") === fPub) &&
        (!fWh || r.wh === fWh) &&
        (!s || r.name.toLowerCase().includes(s) || r.sku.toLowerCase().includes(s) || r.barcode.includes(s) || r.author.toLowerCase().includes(s)),
    );
  }, [rows, fPub, fWh, fq2]);
  const groups = useMemo(() => {
    const m = new Map<string, ReqRow[]>();
    for (const r of shown) {
      const k = r.publisher || "—";
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [shown]);
  const toggle = (ids: number[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  const selRows = rows.filter((r) => sel.has(r.id));
  const selQty = selRows.reduce((a, r) => a + r.qty, 0);
  const selVal = selRows.reduce((a, r) => a + r.qty * (r.cost || 0), 0);

  // সারসংক্ষেপ
  const totQty = rows.reduce((a, r) => a + r.qty, 0);
  const estCost = rows.reduce((a, r) => a + r.qty * r.cost, 0);
  const estMrp = rows.reduce((a, r) => a + r.qty * r.mrp, 0);
  const titles = new Set(rows.map((r) => r.itemId)).size;
  const oldest = rows.reduce((a, r) => Math.max(a, r.age), 0);
  const zeroStock = new Set(rows.filter((r) => r.stockAll <= 0).map((r) => r.itemId)).size;

  const next = () => {
    if (!selRows.length) return;
    router.push(`/purchases/new?req=${selRows.map((r) => r.id).join(",")}`);
  };
  const removeSel = () => {
    if (!selRows.length || !confirm(bn ? `${selRows.length}টি সারি তালিকা থেকে বাদ দেবেন?` : `Remove ${selRows.length} row(s)?`)) return;
    start(async () => {
      const r = await cancelRequests(selRows.map((x) => x.id));
      if (!r.ok) return setMsg({ t: r.error, bad: true });
      setSel(new Set());
      router.refresh();
    });
  };
  const changeQty = (id: number, v: string) =>
    start(async () => {
      const r = await setRequestQty(id, v);
      if (!r.ok) setMsg({ t: r.error, bad: true });
      router.refresh();
    });

  return (
    <div className="space-y-3 pb-20">
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full bg-violet-600" />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "ক্রয়ের চাহিদা তালিকা" : "Purchase demand list"}</h1>
          <p className="text-xs text-gray-500">
            {bn
              ? "সব ওয়্যারহাউস মিলে কোন বই কত লাগবে লিখুন। কেনার পর ইনভয়েস মিলিয়ে টিক দিয়ে \"পরবর্তী\" চাপুন — ক্রয়ের পেইজে চলে যাবে।"
              : "All warehouses list what to buy. After buying, tick the invoice items and press Next to complete the purchase."}
          </p>
        </div>
        <a
          href={`/print/purchase-demand?${new URLSearchParams({ ...(fPub ? { pub: fPub } : {}), ...(fWh ? { wh: fWh } : {}) })}`}
          target="_blank"
          rel="noreferrer"
          className="btn-outline ml-auto"
          title={bn ? "এখনকার ফিল্টার অনুযায়ী (প্রকাশনী / ওয়্যারহাউস)" : "Uses current publisher / warehouse filter"}
        >
          🖨 {bn ? "তালিকা প্রিন্ট" : "Print list"}
        </a>
        <Link href="/purchases" className="text-sm text-brand hover:underline">
          {bn ? "ক্রয় তালিকা →" : "Purchases →"}
        </Link>
      </div>

      {/* কার্ড */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Kpi k={bn ? "চাহিদার সারি" : "Open lines"} v={String(rows.length)} sub={`${titles} ${bn ? "টি টাইটেল" : "titles"}`} color="#7c3aed" />
        <Kpi k={bn ? "মোট কপি" : "Total copies"} v={fq(totQty)} color="#0891b2" />
        <Kpi k={bn ? "আনুমানিক ক্রয়মূল্য" : "Est. cost"} v={`৳ ${fmt(estCost)}`} sub={`MRP ৳ ${fmt(estMrp)}`} color="#16a34a" />
        <Kpi k={bn ? "প্রকাশনী / ওয়্যারহাউস" : "Publishers / warehouses"} v={`${pubs.length} / ${whs.length}`} color="#64748b" />
        <Kpi k={bn ? "কোথাও স্টক নেই" : "Out everywhere"} v={String(zeroStock)} sub={oldest ? `${bn ? "পুরনোতম" : "Oldest"}: ${oldest} ${bn ? "দিন" : "d"}` : undefined} color="#dc2626" />
        <Kpi k={bn ? "এই মাসে কেনা" : "Bought this month"} v={String(boughtMonth)} sub={`${purchasesMonth} ${bn ? "টি ক্রয়ে" : "purchases"}`} color="#d97706" />
      </div>

      {/* যোগ করুন */}
      <div className="card space-y-2 p-3">
        <div className="text-sm font-semibold">＋ {bn ? "চাহিদা যোগ করুন" : "Add a demand"}</div>
        <div className="grid gap-2 md:grid-cols-[1fr_minmax(0,2.4fr)_.7fr_1.4fr_auto]">
          <select value={wh} onChange={(e) => setWh(Number(e.target.value))} className="input" title={bn ? "কোন ওয়্যারহাউসের জন্য" : "For warehouse"}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <div className="relative">
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPick(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, hits.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (hits[hi]) choose(hits[hi]);
                }
              }}
              placeholder={bn ? "বইয়ের নাম / কোড / বারকোড…" : "Book name / code / barcode…"}
              className={`input ${pick ? "border-violet-300 bg-violet-50 font-semibold" : ""}`}
            />
            {hits.length > 0 && (
              <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-white text-sm shadow-lg">
                {hits.map((it, i) => (
                  <li
                    key={it.id}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(it);
                    }}
                    onMouseEnter={() => setHi(i)}
                    ref={i === hi ? scrollHi : undefined}
                  className={`flex cursor-pointer justify-between gap-2 px-3 py-1.5 ${i === hi ? "bg-violet-50" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {it.name}
                        {it.vdesc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs font-medium text-indigo-700">{it.vdesc}</span>}
                      </span>
                      <span className="block truncate text-xs text-gray-500">{[it.sku, it.publisher, it.author].filter(Boolean).join(" · ")}</span>
                    </span>
                    {it.stock !== null && <span className="shrink-0 text-xs text-gray-500">{bn ? "স্টক" : "Stock"}: {Number(it.stock)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <input
            ref={qtyRef}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            inputMode="decimal"
            className="input text-right"
            placeholder={bn ? "কপি" : "Qty"}
          />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="input" placeholder={bn ? "নোট (ঐচ্ছিক, যেমন কাস্টমারের অর্ডার)" : "Note (optional)"} />
          <button type="button" onClick={add} disabled={pending} className="btn-primary bg-violet-600 hover:bg-violet-700">
            {bn ? "যোগ করুন" : "Add"}
          </button>
        </div>
        {msg && <p className={`text-sm ${msg.bad ? "text-red-600" : "text-green-700"}`}>{msg.t}</p>}
      </div>

      {/* ফিল্টার */}
      <div className="flex flex-wrap gap-2">
        <select value={fPub} onChange={(e) => setFPub(e.target.value)} className="input w-56">
          <option value="">{bn ? "সব প্রকাশনী" : "All publishers"}</option>
          {pubs.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select value={fWh} onChange={(e) => setFWh(e.target.value)} className="input w-48">
          <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
          {whs.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <input value={fq2} onChange={(e) => setFq2(e.target.value)} className="input w-64" placeholder={bn ? "তালিকায় খুঁজুন…" : "Filter list…"} />
        <span className="ml-auto self-center text-xs text-gray-500">
          {shown.length} / {rows.length} {bn ? "সারি" : "rows"}
        </span>
      </div>

      {/* প্রকাশনী অনুযায়ী তালিকা */}
      {groups.length === 0 && <div className="card py-12 text-center text-gray-500">{bn ? "চাহিদা তালিকা খালি" : "The demand list is empty"}</div>}
      {groups.map(([pub, list]) => {
        const ids = list.map((r) => r.id);
        const allOn = ids.every((id) => sel.has(id));
        const someOn = ids.some((id) => sel.has(id));
        const gq = list.reduce((a, r) => a + r.qty, 0);
        const gv = list.reduce((a, r) => a + r.qty * r.cost, 0);
        return (
          <div key={pub} className="card overflow-x-auto p-0">
            <div className="flex flex-wrap items-center gap-3 border-b bg-violet-50/60 px-3 py-2">
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={allOn}
                  ref={(el) => {
                    if (el) el.indeterminate = !allOn && someOn;
                  }}
                  onChange={(e) => toggle(ids, e.target.checked)}
                />
                📚 {pub}
              </label>
              <span className="text-xs text-gray-500">
                {list.length} {bn ? "সারি" : "rows"} · {fq(gq)} {bn ? "কপি" : "copies"} · ৳ {fmt(gv)}
              </span>
            </div>
            <table className="w-full min-w-[920px] text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr className="[&_th]:px-3 [&_th]:py-1.5">
                  <th className="w-10" />
                  <th>{bn ? "বই" : "Book"}</th>
                  <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
                  <th className="text-right">{bn ? "স্টক (সেখানে / মোট)" : "Stock (here / all)"}</th>
                  <th className="w-28 text-right">{bn ? "চাহিদা" : "Qty"}</th>
                  <th className="text-right">{bn ? "ক্রয়মূল্য" : "Cost"}</th>
                  <th>{bn ? "নোট" : "Note"}</th>
                  <th>{bn ? "যোগ করেছেন" : "By"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-1.5">
                {list.map((r) => {
                  const on = sel.has(r.id);
                  return (
                    <tr key={r.id} className={on ? "bg-violet-50" : "hover:bg-gray-50"}>
                      <td>
                        <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => toggle([r.id], e.target.checked)} />
                      </td>
                      <td>
                        <div className="font-medium">{r.name}</div>
                        <div className="text-[11px] text-gray-500">{[r.barcode || r.sku, r.author].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="whitespace-nowrap">{r.wh}</td>
                      <td className="text-right tabular-nums">
                        <span className={r.stock <= 0 ? "font-semibold text-red-600" : ""}>{fq(r.stock)}</span>
                        <span className="text-gray-400"> / {fq(r.stockAll)}</span>
                      </td>
                      <td>
                        <input
                          key={`${r.id}-${r.qty}`}
                          defaultValue={String(r.qty)}
                          onBlur={(e) => e.target.value !== String(r.qty) && changeQty(r.id, e.target.value)}
                          inputMode="decimal"
                          className="input py-1 text-right tabular-nums"
                        />
                      </td>
                      <td className="text-right tabular-nums text-gray-600">{r.cost ? fmt(r.cost) : "—"}</td>
                      <td className="max-w-[200px] truncate text-xs text-gray-600" title={r.note}>
                        {r.note || "—"}
                      </td>
                      <td className="text-xs whitespace-nowrap text-gray-500">
                        {r.by}
                        <div className={r.age >= 7 ? "text-red-600" : "text-gray-400"}>{r.created}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}

      {/* নিচে স্থির বার: বাছাই → পরবর্তী */}
      {selRows.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-40 md:bottom-0 border-t bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,.08)] backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <span className="text-sm">
              <b>{selRows.length}</b> {bn ? "টি সারি বাছাই" : "selected"} · {fq(selQty)} {bn ? "কপি" : "copies"} · ৳ {fmt(selVal)}
            </span>
            <button type="button" onClick={() => setSel(new Set())} className="text-sm text-gray-500 hover:underline">
              {bn ? "বাছাই মুছুন" : "Clear"}
            </button>
            <a href={`/print/purchase-demand?ids=${selRows.map((r) => r.id).join(",")}`} target="_blank" rel="noreferrer" className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50">
              🖨 {bn ? "বাছাইগুলো প্রিন্ট" : "Print selected"}
            </a>
            <button type="button" onClick={removeSel} disabled={pending} className="rounded border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">
              🗑 {bn ? "তালিকা থেকে বাদ" : "Remove"}
            </button>
            {canPurchase && (
              <button type="button" onClick={next} className="btn-primary ml-auto bg-violet-600 px-5 hover:bg-violet-700">
                {bn ? "পরবর্তী → সাপ্লায়ার ও ক্রয়" : "Next → supplier & purchase"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ k, v, sub, color }: { k: string; v: string; sub?: string; color: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="truncate text-[11px] text-gray-500">{k}</div>
      <div className="text-lg leading-tight font-bold tabular-nums">{v}</div>
      {sub && <div className="truncate text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
