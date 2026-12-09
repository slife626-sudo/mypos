"use client";

import { useEffect, useRef, useState } from "react";
import { scrollHi } from "@/lib/ui-keys";
import { bs, Icon } from "@/components/bs";
import type { ItemHit } from "@/lib/item-hit";
import type { PkgLine } from "./types";

const fmt = (n: number) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** প্যাকেজ (বান্ডেল) — বিক্রি হলে প্রতিটি উপাদানের স্টক কমে */
export function PackageCard({
  lines,
  setLines,
  selfId,
  onUsePrice,
  toast,
}: {
  lines: PkgLine[];
  setLines: (l: PkgLine[]) => void;
  selfId: number | null;
  onUsePrice: (total: number) => void;
  toast: (msg: string, type?: "success" | "warning" | "danger") => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [show, setShow] = useState(false);
  const [picked, setPicked] = useState<ItemHit | null>(null);
  const [hi, setHi] = useState(0);
  const [qty, setQty] = useState("1");
  const searchRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (picked || query.length < 2) {
      setHits([]);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/items/search?q=${encodeURIComponent(query)}`);
      const j = r.ok ? await r.json() : { items: [] };
      if (id === reqId.current) {
        setHits((j.items as ItemHit[]).filter((h) => h.id !== selfId).slice(0, 15));
        setHi(0);
        setShow(true);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, picked, selfId]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setShow(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const add = () => {
    if (!picked) return toast("তালিকা থেকে একটি আইটেম বাছুন", "warning");
    const n = Math.max(1, parseInt(qty) || 1);
    const ex = lines.findIndex((l) => l.id === picked.id);
    if (ex >= 0) setLines(lines.map((l, i) => (i === ex ? { ...l, qty: l.qty + n } : l)));
    else
      setLines([
        ...lines,
        { id: picked.id, sku: picked.sku, name: picked.name, publisher: picked.publisher ?? "", price: Number(picked.salePrice) || 0, qty: n },
      ]);
    setPicked(null);
    setQ("");
    setQty("1");
    searchRef.current?.focus();
  };

  const totalQty = lines.reduce((a, l) => a + l.qty, 0);
  const totalPrice = lines.reduce((a, l) => a + l.qty * l.price, 0);

  return (
    <div className={`${bs.card} mb-4`} id="pkgSection">
      <div className={bs.cardHeader}>
        <p className={bs.cardTitle}>
          <Icon name="box" className="mr-[.4rem] text-[#0d6efd]" />
          Package components
        </p>
        <p className={bs.cardSub}>প্যাকেজ বিক্রি হলে প্রতিটি আইটেমের স্টক কমবে (আইটেমের Qty × বিক্রিত প্যাকেজ সংখ্যা)।</p>
      </div>
      <div className="p-4">
        <div className="mb-2 grid grid-cols-12 gap-2">
          <div ref={boxRef} className="relative col-span-12 md:col-span-7">
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPicked(null);
              }}
              onKeyDown={(e) => {
                const listOpen = show && !picked && hits.length > 0;
                if (e.key === "ArrowDown" && listOpen) {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, hits.length - 1));
                } else if (e.key === "ArrowUp" && listOpen) {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === "Escape") setShow(false);
                else if (e.key === "Enter") {
                  e.preventDefault();
                  const h = hits[hi] ?? hits[0];
                  if (!picked && h) {
                    setPicked(h);
                    setQ(h.name);
                    setShow(false);
                  } else add();
                }
              }}
              placeholder="বইয়ের নাম, কোড বা প্রকাশনী লিখে খুঁজুন…"
              autoComplete="off"
              className={bs.input}
            />
            {show && q.trim().length >= 2 && !picked && (
              <div className="absolute z-[1040] mt-0.5 max-h-[300px] w-full overflow-auto rounded-[.375rem] border border-[#dee2e6] bg-white shadow-sm">
                {hits.length === 0 && <div className="px-3 py-1.5 text-sm text-[#6c757d]">কিছু পাওয়া যায়নি</div>}
                {hits.map((h, i) => (
                  <button
                    key={h.id}
                    type="button"
                    ref={i === hi ? scrollHi : undefined}
                    onMouseEnter={() => setHi(i)}
                    onClick={() => {
                      setPicked(h);
                      setQ(h.name);
                      setShow(false);
                    }}
                    className={`flex w-full justify-between gap-2 border-b border-[#eee] px-3 py-1 text-left text-sm ${i === hi ? "bg-[#e9f2ff]" : "hover:bg-[#f8f9fa]"}`}
                  >
                    <span>
                      {h.name} {h.vdesc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs font-medium text-indigo-700">{h.vdesc}</span>} <span className="text-[#6c757d]">· {h.publisher ?? ""} [{h.sku}]</span>
                    </span>
                    <span>৳ {fmt(Number(h.salePrice))}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="col-span-4 md:col-span-2">
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              title="Qty"
              className={bs.input}
            />
          </div>
          <div className="col-span-8 grid md:col-span-3">
            <button type="button" onClick={add} className={`${bs.btn} ${bs.secondary}`}>
              <Icon name="plus" /> Add
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f8f9fa] text-[.875em]">
              <tr className="border-b border-[#dee2e6] text-left">
                <th className="w-10 px-1 py-1">#</th>
                <th className="px-1 py-1">Item / SKU</th>
                <th className="w-[120px] px-1 py-1 text-right">মুদ্রিত মূল্য</th>
                <th className="w-[110px] px-1 py-1 text-center">Qty</th>
                <th className="w-[130px] px-1 py-1 text-right">মোট মূল্য</th>
                <th className="w-11 px-1 py-1" />
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-3 text-center text-sm text-[#6c757d]">এখনো কোনো আইটেম যোগ হয়নি</td>
                </tr>
              )}
              {lines.map((l, i) => (
                <tr key={l.id} className="border-b border-[#dee2e6] align-middle">
                  <td className="px-1 py-1 text-[#6c757d]">{i + 1}</td>
                  <td className="px-1 py-1">
                    {l.name}
                    {l.publisher && <span className="text-[#6c757d]"> · {l.publisher}</span>} <span className="text-[#6c757d]">[{l.sku}]</span>
                  </td>
                  <td className="px-1 py-1 text-right">৳ {fmt(l.price)}</td>
                  <td className="px-1 py-1 text-center">
                    <input
                      type="number"
                      min={1}
                      value={l.qty}
                      onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, parseInt(e.target.value) || 1) } : x)))}
                      className={`${bs.inputSm} mx-auto w-[70px] text-center`}
                    />
                  </td>
                  <td className="px-1 py-1 text-right font-semibold">৳ {fmt(l.qty * l.price)}</td>
                  <td className="px-1 py-1">
                    <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className={`${bs.btnSm} ${bs.outDanger}`}>
                      <Icon name="x" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-[#f8f9fa] font-semibold">
              <tr>
                <td colSpan={3} className="px-1 py-1 text-right">মোট বই</td>
                <td className="px-1 py-1 text-center">{totalQty}</td>
                <td className="px-1 py-1 text-right">৳ {fmt(totalPrice)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="mt-2 text-right">
          <button
            type="button"
            onClick={() => (totalPrice ? onUsePrice(totalPrice) : toast("আগে আইটেম যোগ করুন", "warning"))}
            className={`${bs.btnSm} ${bs.outPrimary}`}
          >
            <Icon name="up" /> এটাকে Sale Price বানাও
          </button>
        </div>
      </div>
    </div>
  );
}
