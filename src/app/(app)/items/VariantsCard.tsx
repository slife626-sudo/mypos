"use client";

import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { bs, Floating, FloatingSelect, floatingInput, floatingSelect, Icon } from "@/components/bs";
import { TIERS, tierPrice } from "@/lib/tiers";
import { STATUSES, STATUS_LABEL, type VariantData } from "./types";

const fmt = (n: number) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const todayStr = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** 8940 + ৮ ডিজিট + চেক ডিজিট (EAN-13) */
export function genBarcode() {
  const b = "8940" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(b[i]) * (i % 2 ? 3 : 1);
  return b + ((10 - (sum % 10)) % 10);
}

const STATUS_CLS: Record<string, string> = {
  LIVE: "bg-[#d1e7dd] text-[#0f5132]",
  "PRE-ORDER": "bg-[#cfe2ff] text-[#084298]",
  UPCOMING: "bg-[#e0cffc] text-[#3d0a91]",
  "STOCK-OUT": "bg-[#fff3cd] text-[#664d03]",
  CLOSED: "bg-[#e2e3e5] text-[#41464b]",
};

function Barcode({ value, id }: { value: string; id: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, { format: /^\d{13}$/.test(value) ? "EAN13" : "CODE128", height: 40, width: 1.4, fontSize: 11, margin: 0 });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [value]);
  return (
    <>
      <svg ref={ref} id={id} className={`h-auto max-w-[230px] ${failed ? "hidden" : ""}`} />
      {failed && <div className="text-sm text-[#6c757d]">{value}</div>}
    </>
  );
}

type Draft = { barcode: string; description: string; price: string; status: VariantData["status"]; launchDate: string; pct: Record<string, string>; exact: Record<string, number | undefined> };

export function VariantsCard({
  variants,
  setVariants,
  itemName,
  salePrice,
  itemTiers,
  toast,
}: {
  variants: VariantData[];
  setVariants: (v: VariantData[]) => void;
  itemName: string;
  salePrice: number;
  itemTiers: Record<string, number>;
  toast: (msg: string, type?: "success" | "warning" | "danger") => void;
}) {
  const [editIdx, setEditIdx] = useState<number | null>(null); // -1 = নতুন
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState("");

  const open = (i: number) => {
    const v: VariantData =
      i >= 0
        ? variants[i]
        : { barcode: genBarcode(), description: "", price: salePrice || 0, tiers: { ...itemTiers }, launchDate: todayStr(), status: "LIVE" };
    // % ঘরে পূর্ণ সংখ্যা দেখায়, আসল % (যেমন 27.27) exact-এ রাখা — সেভের পর দাম বদলায় না
    const pct: Record<string, string> = {};
    const exact: Record<string, number | undefined> = {};
    for (const t of TIERS) {
      const e = Number(v.tiers[t.key] ?? 0);
      pct[t.key] = String(Math.round(e));
      exact[t.key] = Math.round(e) === e ? undefined : e;
    }
    setD({ barcode: v.barcode, description: v.description, price: v.price ? String(v.price) : "", status: v.status, launchDate: v.launchDate, pct, exact });
    setErr("");
    setEditIdx(i);
  };
  const close = () => {
    setEditIdx(null);
    setD(null);
  };

  const price = d ? Number(d.price) || 0 : 0;
  const pctOf = (k: string) => (d ? (d.exact[k] ?? (Number(d.pct[k]) || 0)) : 0);

  const save = () => {
    if (!d || editIdx === null) return;
    const bc = d.barcode.trim();
    const dup = variants.some((v, j) => v.barcode === bc && j !== editIdx);
    const msg = !bc ? "Barcode দিন" : dup ? "এই বারকোড আগে থেকেই আছে" : !price ? "Sale Price দিন" : "";
    if (msg) return setErr(msg);
    const v: VariantData = {
      barcode: bc,
      description: d.description.trim(),
      price,
      tiers: Object.fromEntries(TIERS.map((t) => [t.key, pctOf(t.key)])),
      launchDate: d.launchDate,
      status: d.status,
    };
    const next = [...variants];
    if (editIdx >= 0) next[editIdx] = v;
    else next.push(v);
    setVariants(next);
    toast(editIdx >= 0 ? "বারকোড রেকর্ড আপডেট হয়েছে" : "নতুন বারকোড রেকর্ড যোগ হয়েছে");
    close();
  };

  const print = (i: number) => {
    const v = variants[i];
    const svg = document.getElementById(`bc${i}`);
    const w = window.open("", "_blank", "width=400,height=300");
    if (!w) return;
    w.document.write(`<html><head><meta charset="utf-8"></head><body style="text-align:center;font-family:sans-serif">
      <div style="font-size:12px">${esc(itemName)}</div>${svg ? svg.outerHTML : esc(v.barcode)}
      <div style="font-size:13px;font-weight:bold">৳ ${fmt(v.price)}</div>
      <script>window.onload=()=>{window.print();}<\/script></body></html>`);
    w.document.close();
  };

  return (
    <div className="col-span-12 scroll-mt-4" id="variants">
      <div className={bs.card}>
        <div className={`${bs.cardHeader} flex items-center justify-between`}>
          <div>
            <p className={bs.cardTitle}>
              <Icon name="barcode" className="mr-[.4rem] text-[#0d6efd]" />
              Variants &amp; barcodes
            </p>
            <p className={bs.cardSub}>Each row is a variant with its own barcode, price and stock.</p>
          </div>
          <button type="button" onClick={() => open(-1)} className={`${bs.btnSm} ${bs.primary}`}>
            <Icon name="plus" /> Add New
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[.95rem]">
            <thead className="bg-[#f8f9fa]">
              <tr className="border-b border-[#dee2e6] text-left text-[.85rem] font-semibold whitespace-nowrap">
                <th className="px-2 py-2">Barcode</th>
                <th className="px-2 py-2">Description</th>
                <th className="px-2 py-2 text-right">Base Price</th>
                {TIERS.map((t) => (
                  <th key={t.key} className="px-2 py-2 text-right">{t.label}</th>
                ))}
                <th className="px-2 py-2">Launch Date</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {variants.length === 0 && (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-sm text-[#6c757d]">
                    এখনো কোনো বারকোড নেই। &quot;Add New&quot; দিয়ে প্রথম দাম ও বারকোড যোগ করুন।
                  </td>
                </tr>
              )}
              {variants.map((v, i) => (
                <tr key={v.barcode + i} className="border-b border-[#dee2e6] align-top">
                  <td className="px-2 py-2">
                    <div className="inline-block">
                      {/* নাম বারকোডের সমান চওড়া, বাড়তি অংশ লুকানো */}
                      <div className="mb-[.3rem] w-0 min-w-full overflow-hidden text-[.78rem] whitespace-nowrap" title={itemName}>
                        {itemName}
                      </div>
                      <Barcode value={v.barcode} id={`bc${i}`} />
                    </div>
                  </td>
                  <td className="px-2 py-2 text-sm">{v.description || <span className="text-[#6c757d]">—</span>}</td>
                  <td className="px-2 py-2 text-right font-semibold">{fmt(v.price)}</td>
                  {TIERS.map((t) => (
                    <td key={t.key} className="px-2 py-2 text-right whitespace-nowrap">
                      {fmt(tierPrice(v.price, Number(v.tiers[t.key] ?? 0)))}{" "}
                      <span className="text-[.78rem] text-[#6b7280]">({Math.round(Number(v.tiers[t.key] ?? 0))}%)</span>
                    </td>
                  ))}
                  <td className="px-2 py-2 whitespace-nowrap">
                    {v.launchDate ? (
                      new Date(v.launchDate + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                    ) : (
                      <span className="text-[#6c757d]">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <span className={`inline-block rounded-[.375rem] px-[.65em] py-[.35em] text-[.75em] font-bold ${STATUS_CLS[v.status]}`}>{v.status}</span>
                  </td>
                  <td className="px-2 py-2 text-center whitespace-nowrap">
                    <span className="inline-flex gap-1">
                      <button type="button" onClick={() => open(i)} className={`${bs.btnSm} ${bs.outPrimary}`} title="Edit">
                        <Icon name="pencil" />
                      </button>
                      <button type="button" onClick={() => print(i)} className={`${bs.btnSm} ${bs.outSecondary}`} title="Print label">
                        <Icon name="printer" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm("এই বারকোড রেকর্ড মুছে ফেলবেন?")) setVariants(variants.filter((_, j) => j !== i));
                        }}
                        className={`${bs.btnSm} ${bs.outDanger}`}
                        title="Delete"
                      >
                        <Icon name="trash" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ───── মডাল ───── */}
      {d && editIdx !== null && (
        <div className="fixed inset-0 z-[1055] flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="w-full max-w-[800px] rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#dee2e6] px-4 py-3">
              <h5 className="m-0 text-[1.25rem] font-medium">{editIdx >= 0 ? "Edit Item Record" : "New Item Record"}</h5>
              <button type="button" onClick={close} className="text-2xl leading-none text-[#6c757d] hover:text-black" aria-label="Close">
                ×
              </button>
            </div>
            <div className="p-4">
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12 flex md:col-span-6">
                  <div className="flex-1">
                    <Floating label="Barcode *">
                      <input value={d.barcode} onChange={(e) => setD({ ...d, barcode: e.target.value })} placeholder=" " className={`${floatingInput} rounded-r-none`} />
                    </Floating>
                  </div>
                  <button type="button" onClick={() => setD({ ...d, barcode: genBarcode() })} className={`${bs.btn} ${bs.outSecondary} rounded-l-none`} title="নতুন বারকোড তৈরি">
                    <Icon name="refresh" />
                  </button>
                </div>
                <div className="col-span-6 md:col-span-3">
                  <Floating label="Sale Price (৳) *">
                    <input
                      type="number"
                      step="1"
                      value={d.price}
                      onChange={(e) => setD({ ...d, price: e.target.value })}
                      placeholder=" "
                      className={floatingInput}
                    />
                  </Floating>
                </div>
                <div className="col-span-6 md:col-span-3">
                  <FloatingSelect label="Status">
                    <select value={d.status} onChange={(e) => setD({ ...d, status: e.target.value as VariantData["status"] })} className={floatingSelect}>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>
                      ))}
                    </select>
                  </FloatingSelect>
                </div>
                <div className="col-span-12 md:col-span-9">
                  <Floating label="Description (যেমন: ২০২৬ সংস্করণ, নতুন দাম)">
                    <input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={200} placeholder=" " className={floatingInput} />
                  </Floating>
                </div>
                <div className="col-span-12 md:col-span-3">
                  <FloatingSelect label="Launch Date">
                    <input type="date" value={d.launchDate} onChange={(e) => setD({ ...d, launchDate: e.target.value })} className={floatingSelect} />
                  </FloatingSelect>
                </div>
              </div>

              <div className="mt-4 mb-2 text-sm font-semibold">
                কমিশন ও বিক্রয় মূল্য <span className="text-[.78rem] font-normal text-[#6b7280]">(% বদলালে দাম, দাম বদলালে % নিজে থেকে হিসাব হবে)</span>
              </div>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                {TIERS.map((t) => (
                  <div key={t.key} className="rounded-[10px] border border-[#e5e7eb] p-2">
                    <div className="mb-1 text-[.78rem] text-[#6b7280]">{t.label}</div>
                    <div className="mb-1 flex">
                      <input
                        type="number"
                        step="1"
                        value={d.pct[t.key]}
                        onChange={(e) => setD({ ...d, pct: { ...d.pct, [t.key]: e.target.value }, exact: { ...d.exact, [t.key]: undefined } })}
                        className={`${bs.inputSm} rounded-r-none`}
                      />
                      <span className="flex items-center rounded-r-[.25rem] border border-l-0 border-[#dee2e6] bg-[#e9ecef] px-2 text-sm">%</span>
                    </div>
                    <div className="flex">
                      <span className="flex items-center rounded-l-[.25rem] border border-r-0 border-[#dee2e6] bg-[#e9ecef] px-2 text-sm">৳</span>
                      <input
                        type="number"
                        step="1"
                        value={price ? tierPrice(price, pctOf(t.key)) : ""}
                        onChange={(e) => {
                          if (!price) return;
                          const val = Number(e.target.value) || 0;
                          const exact = Math.round(((price - val) / price) * 1e6) / 1e4;
                          setD({
                            ...d,
                            pct: { ...d.pct, [t.key]: String(Math.round(exact)) },
                            exact: { ...d.exact, [t.key]: Math.round(exact) === exact ? undefined : exact },
                          });
                        }}
                        className={`${bs.inputSm} rounded-l-none`}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {err && <div className="mt-2 text-sm text-[#dc3545]">{err}</div>}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#dee2e6] px-4 py-3">
              <button type="button" onClick={close} className={`${bs.btn} ${bs.light}`}>
                Cancel
              </button>
              <button type="button" onClick={save} className={`${bs.btn} ${bs.primary}`}>
                <Icon name="check" /> Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
