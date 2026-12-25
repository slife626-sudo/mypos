"use client";

import { scrollHi } from "@/lib/ui-keys";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { hitMeta, type ItemHit } from "@/lib/item-hit";

type Wh = { id: number; name: string };
export type ReqLine = {
  itemId: number;
  sku: string;
  name: string;
  meta: string;
  unit: string;
  qty: string;
  note: string;
  /** যে শাখা চাইছে সেখানে স্টক */
  myStock: number | null | undefined;
  /** যার কাছে চাওয়া সেখানে স্টক */
  supStock: number | null | undefined;
};
type State = { error?: string } | null;

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const fq = (v: number) => (+v.toFixed(3)).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const metaOf = (it: ItemHit) => [it.sku, hitMeta(it, " · ")].filter(Boolean).join(" · ");

export function RequisitionEditor({
  lang,
  myWhs,
  allWhs,
  today,
  action,
  initial,
}: {
  lang: "bn" | "en";
  myWhs: Wh[];
  allWhs: Wh[];
  today: string;
  action: (prev: State, fd: FormData) => Promise<State>;
  initial?: { reqWh?: number; supWh?: number; lines?: ReqLine[]; note?: string };
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [docDate, setDocDate] = useState(today);
  const [reqWh, setReqWh] = useState(initial?.reqWh ?? myWhs[0]?.id ?? 0);
  const firstOther = (w: number) => allWhs.find((x) => x.id !== w)?.id ?? 0;
  const [supWh, setSupWh] = useState(initial?.supWh && initial.supWh !== (initial?.reqWh ?? myWhs[0]?.id) ? initial.supWh : firstOther(initial?.reqWh ?? myWhs[0]?.id ?? 0));
  const [neededBy, setNeededBy] = useState("");
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [note, setNote] = useState(initial?.note ?? "");
  const [lines, setLines] = useState<ReqLine[]>(initial?.lines ?? []);

  /* ───── স্টক (দুই শাখার) ───── */
  const loadStock = async (wh: number, key: "myStock" | "supStock", ids: number[]) => {
    if (!ids.length || !wh) return;
    try {
      const r = await fetch(`/api/items/stock?wh=${wh}&ids=${ids.join(",")}`);
      const j: { stock?: Record<string, string | null> } = r.ok ? await r.json() : {};
      setLines((ls) =>
        ls.map((l) => {
          if (!ids.includes(l.itemId)) return l;
          const v = j.stock?.[String(l.itemId)];
          return { ...l, [key]: v === null ? null : v === undefined ? 0 : n(v) };
        }),
      );
    } catch {
      /* পরে আবার চেষ্টা হবে */
    }
  };
  useEffect(() => {
    const ids = lines.map((l) => l.itemId);
    void loadStock(supWh, "supStock", ids);
  }, [supWh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ids = lines.map((l) => l.itemId);
    void loadStock(reqWh, "myStock", ids);
  }, [reqWh]); // eslint-disable-line react-hooks/exhaustive-deps

  const addItem = (it: ItemHit) => {
    const exists = lines.some((l) => l.itemId === it.id);
    setLines((ls) =>
      exists
        ? ls.map((l) => (l.itemId === it.id ? { ...l, qty: String(n(l.qty) + 1) } : l))
        : [...ls, { itemId: it.id, sku: it.sku, name: it.name, meta: metaOf(it), unit: it.unit, qty: "1", note: "", myStock: it.stock === null ? null : n(it.stock), supStock: undefined }],
    );
    if (!exists) void loadStock(supWh, "supStock", [it.id]);
  };
  const setLine = (i: number, p: Partial<ReqLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  /* ───── খোঁজা ───── */
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [hi, setHi] = useState(0);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setHits([]);
      return;
    }
    const id = ++seq.current;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}&wh=${reqWh}`);
      const j = r.ok ? await r.json() : { items: [] };
      if (id !== seq.current) return;
      const found: ItemHit[] = j.items ?? [];
      // বারকোড/কোড হুবহু মিললে সরাসরি যোগ (স্ক্যানার)
      const exact = found.find((it) => it.barcode === query || it.sku.toLowerCase() === query.toLowerCase());
      if (exact && /^[\w-]{5,}$/.test(query)) {
        addItem(exact);
        setQ("");
        setHits([]);
        return;
      }
      setHits(found);
      setHi(0);
      setOpen(true);
    }, 220);
    return () => clearTimeout(t);
  }, [q, reqWh]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (it: ItemHit) => {
    addItem(it);
    setQ("");
    setHits([]);
    setOpen(false);
    searchRef.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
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

  const totals = useMemo(() => ({ titles: lines.length, qty: lines.reduce((a, l) => a + n(l.qty), 0), short: lines.filter((l) => typeof l.supStock === "number" && n(l.qty) > l.supStock).length }), [lines]);
  const badQty = lines.some((l) => !(n(l.qty) > 0));
  const same = reqWh === supWh;
  const canSave = lines.length > 0 && !badQty && !same && !pending;
  const whName = (id: number) => allWhs.find((w) => w.id === id)?.name ?? "";
  const payload = JSON.stringify({ docDate, reqWh, supplyWh: supWh, neededBy, priority, note, lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, note: l.note })) });
  const lowHref = `/requisitions/new?low=1&wh=${reqWh}&sup=${supWh}`;

  return (
    <form action={formAction} className="grid gap-4 lg:grid-cols-[300px_1fr]" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
      <input type="hidden" name="payload" value={payload} />
      <aside className="space-y-4 lg:sticky lg:top-4 xl:top-18 lg:self-start">
        <div className="card space-y-3 p-4">
          <div>
            <label className="label">{bn ? "তারিখ" : "Date"}</label>
            <input type="date" className="input" value={docDate} onChange={(e) => setDocDate(e.target.value)} required />
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <label className="label">{bn ? "কোন শাখার জন্য চাইছেন" : "Requesting branch"}</label>
            <select className="input bg-white" value={reqWh} onChange={(e) => setReqWh(Number(e.target.value))}>
              {myWhs.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="my-2 text-center text-gray-400">⇡</div>
            <label className="label">{bn ? "কার কাছে চাইছেন" : "Request from"}</label>
            <select className="input bg-white" value={supWh} onChange={(e) => setSupWh(Number(e.target.value))}>
              {allWhs.map((w) => (
                <option key={w.id} value={w.id} disabled={w.id === reqWh}>
                  {w.name}
                </option>
              ))}
            </select>
            {same && <p className="mt-1 text-xs text-red-600">{bn ? "দুটো শাখা একই হতে পারবে না" : "Choose two different branches"}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">{bn ? "কবের মধ্যে লাগবে" : "Needed by"}</label>
              <input type="date" className="input" value={neededBy} min={docDate} onChange={(e) => setNeededBy(e.target.value)} />
            </div>
            <div>
              <label className="label">{bn ? "গুরুত্ব" : "Priority"}</label>
              <select className={`input ${priority === "urgent" ? "border-red-400 bg-red-50 font-semibold text-red-700" : ""}`} value={priority} onChange={(e) => setPriority(e.target.value as "normal" | "urgent")}>
                <option value="normal">{bn ? "সাধারণ" : "Normal"}</option>
                <option value="urgent">{bn ? "⚠ জরুরি" : "⚠ Urgent"}</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">{bn ? "বিবরণ / কারণ" : "Description / reason"}</label>
            <textarea className="input min-h-[70px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder={bn ? "যেমন: wahidiya.com-এর অর্ডার (sale-2886, 2874) এর জন্য" : "e.g. for web orders"} />
          </div>
        </div>

        <div className="card space-y-1.5 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-600">{bn ? "বই (টাইটেল)" : "Titles"}</span>
            <b>{totals.titles}</b>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">{bn ? "মোট কপি" : "Total qty"}</span>
            <b>{fq(totals.qty)}</b>
          </div>
          {totals.short > 0 && (
            <div className="flex justify-between text-amber-700">
              <span>{bn ? "ওদের স্টকে কম" : "Short at source"}</span>
              <b>{totals.short}</b>
            </div>
          )}
          {!same && (
            <p className="mt-2 rounded-md bg-teal-50 px-2 py-1.5 text-center text-xs text-teal-800">
              {whName(supWh)} → {whName(reqWh)}
            </p>
          )}
        </div>

        {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={!canSave} className="btn-primary flex-1 justify-center bg-teal-600 py-2.5 hover:bg-teal-700 disabled:opacity-50">
            {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "📨 রিকুইজিশন পাঠান" : "📨 Submit requisition"}
          </button>
          <Link href="/requisitions" className="btn-outline">
            {bn ? "বাতিল" : "Cancel"}
          </Link>
        </div>
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="card relative flex flex-wrap items-end gap-2 p-3">
          <div className="min-w-[240px] flex-1">
            <label className="label">{bn ? "বই খুঁজুন / বারকোড স্ক্যান" : "Search / scan"}</label>
            <input
              ref={searchRef}
              className="input text-base"
              value={q}
              autoFocus
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKey}
              onFocus={() => hits.length && setOpen(true)}
              placeholder={bn ? "বইয়ের নাম, কোড, প্রকাশনী…" : "Title, code, publisher…"}
            />
          </div>
          <a
            href={lowHref}
            onClick={(e) => {
              if (lines.length && !confirm(bn ? "এখনকার তালিকা মুছে লো-স্টকের বইগুলো আনা হবে। ঠিক আছে?" : "Replace the list with low-stock items?")) e.preventDefault();
            }}
            className="btn-outline border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
            title={bn ? "আপনার শাখায় রিঅর্ডার লেভেলের সমান বা নিচে থাকা বইগুলো" : "Items at or below reorder level in your branch"}
          >
            ⚡ {bn ? "লো স্টক থেকে যোগ" : "Add low-stock items"}
          </a>
          {open && q.trim() && (
            <ul className="absolute top-full right-3 left-3 z-40 mt-1 max-h-80 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {hits.length === 0 && <li className="px-4 py-2 text-sm text-gray-500">{bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}</li>}
              {hits.map((h, i) => (
                <li key={h.id}>
                  <button type="button" onMouseEnter={() => setHi(i)} onClick={() => pick(h)} ref={i === hi ? scrollHi : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${i === hi ? "bg-teal-50" : ""}`}>
                    <span className="w-24 shrink-0 font-mono text-xs text-gray-500">{h.sku}</span>
                    <span className="flex-1">
                      {h.name}
                      {h.vdesc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs font-medium text-indigo-700">{h.vdesc}</span>}
                      <span className="text-xs text-gray-500"> {[h.publisher, h.author].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="w-28 text-right text-xs text-gray-500">
                      {bn ? "আমার স্টক" : "Mine"}: {h.stock === null ? "—" : fq(n(h.stock))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card overflow-x-auto p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th>{bn ? "বই" : "Item"}</th>
                <th className="text-right">{bn ? "আমার স্টক" : "My stock"}</th>
                <th className="text-right">{bn ? "ওদের স্টক" : "Their stock"}</th>
                <th className="w-28 text-right">{bn ? "চাই" : "Qty"}</th>
                <th className="w-56">{bn ? "নোট" : "Note"}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-500">
                    {bn ? "উপরে খুঁজে বা স্ক্যান করে বই যোগ করুন, অথবা \"লো স্টক থেকে যোগ\" চাপুন" : "Search or scan to add items, or use low-stock"}
                  </td>
                </tr>
              )}
              {lines.map((l, i) => {
                const short = typeof l.supStock === "number" && n(l.qty) > l.supStock;
                return (
                  <tr key={l.itemId}>
                    <td className="text-gray-400">{i + 1}</td>
                    <td>
                      <div className="font-medium">{l.name}</div>
                      <div className="text-xs text-gray-500">{l.meta}</div>
                    </td>
                    <td className="text-right tabular-nums text-gray-600">{l.myStock === undefined ? "…" : l.myStock === null ? "—" : fq(l.myStock)}</td>
                    <td className={`text-right tabular-nums ${short ? "font-semibold text-amber-700" : "text-gray-600"}`} title={short ? (bn ? "ওদের স্টকে চাওয়ার চেয়ে কম" : "Less than requested") : ""}>
                      {l.supStock === undefined ? "…" : l.supStock === null ? "—" : fq(l.supStock)}
                    </td>
                    <td>
                      <input value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} inputMode="decimal" className={`input text-right tabular-nums ${!(n(l.qty) > 0) ? "border-red-400" : ""}`} />
                    </td>
                    <td>
                      <input value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} maxLength={200} className="input text-xs" placeholder={bn ? "ঐচ্ছিক" : "Optional"} />
                    </td>
                    <td>
                      <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="px-2 text-red-600 hover:text-red-800" aria-label="remove">
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </form>
  );
}
