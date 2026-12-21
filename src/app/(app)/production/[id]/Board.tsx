"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import type { ProdCost, ProdDelivery, ProdJob, ProdMove } from "@/lib/production";
import { LANE_BN, billLines, calcProduction, isFlat, money, num, partName, poNo, residualLabel, stepTitle, type PStep, type StepCalc } from "@/lib/production-calc";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { quickAddParty } from "@/app/(app)/parties/actions";
import { compareRows } from "@/lib/press-calc";
import { qtNo, type QLine } from "@/lib/quote-calc";
import { addCost, addJob, addLoss, addOpening, carryIn, deliverToClient, receiveJob, removeEntry, searchPaper, sendToWarehouse, setOrderStatus, setPlateReady, type PaperHit, type Res } from "../actions";

type M = { v: string; label: string };
type End = { wait: number; unit: number } | null;
type Props = {
  order: { id: number; version: number; status: "running" | "done" | "cancelled"; formas: number; /** প্রতি কপিতে কত শিট কাগজ; জানা না থাকলে ০ */ per: { inner: number; cover: number }; innerQty: number; coverQty: number; client: { id: number; name: string; phone: string | null } | null };
  quote: { id: number; qty: number; price: number; formas: number; own: boolean; lines: QLine[] } | null;
  data: { steps: PStep[]; jobs: ProdJob[]; costs: ProdCost[]; deliveries: ProdDelivery[]; moves: ProdMove[] };
  can: { work: boolean; send: boolean; del: boolean; addSupplier: boolean; bill: boolean; receive: boolean };
  today: string;
  suppliers: SelOpt[];
  methods: M[];
  allMethods: M[];
  warehouses: { id: number; name: string }[];
  others: { id: number; version: number; edition: string | null; inner: End; cover: End }[];
};
type Open = { t: "step"; id: number } | { t: "send" } | { t: "close" } | { t: "del"; kind: string; id: number; text: string } | null;

const toNum = (s: string) => Number(s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[,\s]/g, "")) || 0;
const unitBn = (u: string | null) => ({ ream: "রিম", sheet: "শিট", kg: "কেজি", gm: "গ্রাম", pcs: "টা", set: "সেট" })[u ?? ""] ?? u ?? "";
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/* ───────── ছোট ফর্ম অংশ ───────── */
function Fld({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-xs text-gray-600">{hint}</span>}
    </label>
  );
}
const Num = ({ v, set, ...p }: { v: string; set: (s: string) => void; placeholder?: string; autoFocus?: boolean; name?: string }) => (
  <input inputMode="decimal" autoComplete="off" value={v} onChange={(e) => set(e.target.value)} className="input tabular-nums" {...p} />
);

/** কারিগর / প্রেস / কাগজের দোকান বাছা; না থাকলে এখান থেকেই যোগ */
function Who({ label, value, set, list, onNew, canAdd, name }: { label: string; value: string; set: (v: string) => void; list: SelOpt[]; onNew: (o: SelOpt) => void; canAdd: boolean; name: string }) {
  const [add, setAdd] = useState(false);
  const [n, setN] = useState("");
  const [ph, setPh] = useState("");
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const save = () =>
    go(async () => {
      const r = await quickAddParty("supplier", { name: n, phone: ph, address: "" });
      if (!r.ok) return setErr(r.error);
      onNew({ id: r.id, name: r.phone ? `${r.name} (${r.phone})` : r.name });
      set(String(r.id));
      setAdd(false);
      setN("");
      setPh("");
    });
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="label">{label}</span>
        {canAdd && <button type="button" onClick={() => setAdd(!add)} className="mb-1 text-sm text-brand hover:underline">{add ? "তালিকা থেকে বাছুন" : "+ নতুন নাম"}</button>}
      </div>
      {add ? (
        <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2">
          <input value={n} onChange={(e) => setN(e.target.value)} className="input min-w-40 flex-1" placeholder="নাম" aria-label="নতুন নাম" />
          <input value={ph} onChange={(e) => setPh(e.target.value)} className="input min-w-32 flex-1" placeholder="মোবাইল" aria-label="মোবাইল" inputMode="tel" />
          <button type="button" className="btn-primary" disabled={busy || !n.trim()} onClick={save}>যোগ করুন</button>
          {err && <p className="w-full text-sm text-red-700">{err}</p>}
        </div>
      ) : (
        <SearchSelect name={name} placeholder="নাম বাছুন" options={list} value={value} onChange={set} />
      )}
    </div>
  );
}
const Method = ({ v, set, list }: { v: string; set: (s: string) => void; list: M[] }) => (
  <select value={v} onChange={(e) => set(e.target.value)} className="input">
    <option value="due">বাকি (দেনা থাকবে)</option>
    {list.map((m) => <option key={m.v} value={m.v}>দেওয়া হয়েছে: {m.label}</option>)}
  </select>
);

function Dialog({ title, sub, close, children }: { title: string; sub?: ReactNode; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={close} aria-label={title} className="m-auto max-h-[94dvh] w-[min(620px,calc(100vw-20px))] overflow-y-auto rounded-xl bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-gray-900/60">
      <div className="sticky top-0 z-20 flex items-start gap-3 border-b border-gray-200 bg-white px-5 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{title}</h2>
          {sub && <div className="text-sm text-gray-600">{sub}</div>}
        </div>
        <button type="button" onClick={() => ref.current?.close()} aria-label="বন্ধ করুন" className="grid h-10 w-10 place-items-center rounded-lg text-2xl leading-none text-gray-600 hover:bg-gray-100">×</button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

/** সেভ: ভুল হলে বার্তা, ঠিক হলে ডায়লগ বন্ধ ও পাতা নতুন করে আনা */
function useSave(done: () => void) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const run = (f: () => Promise<Res>) => {
    setErr("");
    go(async () => {
      try {
        const r = await f();
        if (r?.error) return setErr(r.error);
        done();
        router.refresh();
      } catch {
        setErr("সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
      }
    });
  };
  return { err, setErr, busy, run };
}
const Foot = ({ s, label, danger }: { s: { err: string; busy: boolean }; label: string; danger?: boolean }) => (
  <div className="space-y-2 pt-1">
    {s.err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{s.err}</p>}
    <button disabled={s.busy} className={danger ? "btn-danger px-5 py-2.5 disabled:opacity-60" : "btn-primary px-5 py-2.5 disabled:opacity-60"}>{s.busy ? "সেভ হচ্ছে…" : label}</button>
  </div>
);

export function Board(P: Props) {
  const { order, data, can, today } = P;
  const C = useMemo(() => calcProduction(data), [data]);
  const [dlg, setDlg] = useState<Open>(null);
  const [extra, setExtra] = useState<SelOpt[]>([]);
  const sup = useMemo(() => [...extra, ...P.suppliers.filter((s) => !extra.some((e) => String(e.id) === String(s.id)))], [extra, P.suppliers]);
  const close = () => setDlg(null);
  const live = order.status === "running";
  const client = order.client, flat = isFlat(data.steps);
  const billed = data.deliveries.filter((d) => d.saleStatus === "posted").reduce((a, d) => a + d.saleTotal, 0);
  const unbilled = data.deliveries.filter((d) => d.saleId && d.saleStatus !== "posted");
  const reopen = useSave(() => {});
  const inner = data.steps.filter((s) => s.lane === "inner").sort((a, b) => a.seq - b.seq);
  const cover = data.steps.filter((s) => s.lane === "cover").sort((a, b) => a.seq - b.seq);
  const bindStep = C.bind.step;
  const i = C.innerEnd?.wait ?? 0, c = C.coverEnd?.wait ?? 0;
  const noBill = data.jobs.filter((j) => !data.costs.some((x) => x.jobId === j.id && x.kind === "work") && !data.costs.some((x) => x.stepId === j.stepId && !x.jobId && x.kind === "work"));
  const stepName = (id: number | null) => {
    const s = data.steps.find((x) => x.id === id);
    return s ? stepTitle(data.steps, s.lane, s.name) : "";
  };
  const methodName = (v: string) => (v === "due" ? "বাকি" : v === "stock" ? "স্টক থেকে" : (P.allMethods.find((m) => m.v === v)?.label ?? v));

  /* ───────── ধাপের কার্ড ───────── */
  const tile = (s: PStep, big = false) => {
    const r = C.steps.get(s.id)!;
    const plate = s.kind === "plate";
    const began = plate ? r.cost > 0 || Boolean(s.ready) : r.given + r.carried > 0;
    return (
      <button key={s.id} type="button" onClick={() => setDlg({ t: "step", id: s.id })} className={`flex min-h-[126px] flex-col rounded-lg border p-3 text-left transition hover:border-brand hover:shadow ${began ? "border-gray-300 bg-white" : "border-dashed border-gray-300 bg-gray-50"} ${r.wait > 0 ? "border-b-4 border-b-orange-500" : ""}`}>
        <span className="leading-snug font-semibold">{big && !flat ? `${s.name} (ভিতর + কভার)` : s.name}</span>
        {r.out > 0 && <span className="text-sm font-semibold text-orange-800">কারিগরের কাছে {num(r.out)}</span>}
        <span className={`mt-auto pt-1 leading-tight font-bold tabular-nums ${plate ? "text-lg" : big ? "text-4xl" : "text-3xl"} ${began ? "" : "text-gray-500"}`}>{plate ? (r.cost > 0 ? money(r.cost) : s.ready ? "আগে থেকে আছে" : "বিল নেই") : num(r.wait)}</span>
        <span className="text-sm text-gray-600">
          {plate ? (r.cost > 0 ? "প্লেটের খরচ" : s.ready ? "নতুন বিল লাগবে না" : "চাপ দিয়ে লিখুন") : !began ? "শুরু হয়নি" : r.wait > 0 ? (big ? (client ? "ক্লায়েন্টকে দেওয়া বাকি" : "গুদামে পাঠানো বাকি") : "এখানে জমা") : r.good + r.carried > 0 ? `${num(r.good + r.carried)}টা হয়ে চলে গেছে` : "ফেরত আসেনি"}
          {r.waste > 0 && ` · নষ্ট ${num(r.waste)}`}
        </span>
      </button>
    );
  };
  const grid = "grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(135px,1fr))]";
  const mx = Math.max(1, ...(C.bind.heads.length ? C.bind.heads : [...(C.innerEnd?.heads ?? []), ...(C.coverEnd?.heads ?? [])]).map((h) => h.v));
  const bound = C.bind.given - C.bind.waste > 0;
  const heads = bound ? C.bind.heads : [...(C.innerEnd?.heads ?? []), ...(C.coverEnd?.heads ?? [])];
  const unit = heads.reduce((a, h) => a + h.v, 0);

  /* ───────── সব লেখা, তারিখ ধরে ───────── */
  type Ev = { key: string; d: string; kind: string; id: number; what: string; who: string; qty: string; amt: number | null; note: string | null; saleId?: number | null };
  const log: Ev[] = [
    ...data.jobs.map((j) => ({ key: `j${j.id}`, d: j.date, kind: "job", id: j.id, what: `${stepName(j.stepId)}: দেওয়া`, who: j.supplier ?? "", qty: num(j.qty), amt: null, note: j.note })),
    ...data.jobs.flatMap((j) => j.receipts.map((r) => ({ key: `r${r.id}`, d: r.date, kind: "receipt", id: r.id, what: `${stepName(j.stepId)}: ফেরত`, who: j.supplier ?? "", qty: `ভালো ${num(r.good)}${r.waste ? `, নষ্ট ${num(r.waste)}` : ""}`, amt: null, note: null }))),
    ...data.costs.map((x) => ({ key: `c${x.id}`, d: x.date, kind: "cost", id: x.id, what: `${stepName(x.stepId)}: ${x.kind === "paper" ? "কাগজ" : x.kind === "other" ? "অন্যান্য খরচ" : "বিল"} (${methodName(x.method)})`, who: x.stockItem ?? x.supplier ?? "", qty: x.stockQty ? `${num(x.stockQty)} ${unitBn(x.stockUnit)}` : "", amt: x.amount, note: x.note })),
    ...data.moves.map((m) => ({ key: `m${m.id}${m.dir}`, d: m.date, kind: "move", id: m.id, what: m.kind === "carry" ? `${stepName(m.stepId)}: ${m.dir === "in" ? `${poNo(m.otherOrder!)} থেকে আনা` : `${poNo(m.otherOrder!)} অর্ডারে দেওয়া`}` : m.kind === "open" ? `${stepName(m.stepId)}: আগের মজুদ` : m.kind === "loss" ? `${stepName(m.stepId)}: নষ্ট/বাদ` : "বন্ধের সময় অবশিষ্ট খরচ", who: "", qty: m.qty ? num(m.qty) : "", amt: m.value, note: m.note })),
    ...data.deliveries.map((x) => ({ key: `d${x.id}`, d: x.date, kind: "delivery", id: x.id, what: x.saleId ? `ক্লায়েন্টকে দেওয়া${x.saleStatus === "posted" ? `, বিল ${money(x.saleTotal)}` : " (বিল বাতিল)"}` : "গুদামে পাঠানো", who: x.saleId ? (client?.name ?? "") : x.warehouse, qty: num(x.qty), amt: x.qty * x.unitCost, note: x.note, saleId: x.saleId })),
  ];
  const rank: Record<string, number> = { job: 0, receipt: 1, cost: 2, move: 3, delivery: 4 };
  log.sort((a, b) => b.d.localeCompare(a.d) || rank[b.kind] - rank[a.kind] || b.id - a.id);

  const dues = new Map<string, number>();
  for (const x of data.costs) if (x.method === "due" && x.supplierId) dues.set(`${x.supplierId}|${x.supplier}`, (dues.get(`${x.supplierId}|${x.supplier}`) ?? 0) + x.amount);

  return (
    <div className="space-y-4">
      {order.status === "cancelled" && <p className="rounded-lg border border-gray-200 bg-gray-100 p-3 text-sm">এই অর্ডার বাতিল করা হয়েছে।</p>}
      {order.status === "done" && <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">অর্ডার শেষ।{!client && i + c > 0 && ` জমা থাকা ভিতর ${num(i)} ও কভার ${num(c)} এই বইয়ের পরের অর্ডারে আনা যাবে।`}</p>}

      {unbilled.length > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{unbilled.reduce((a, d) => a + d.qty, 0)}টা ডেলিভারির বিল বাতিল করা আছে। নিচের "সব লেখা" থেকে ওই ডেলিভারি মুছে আবার দিন, তাহলে নতুন বিল হবে।</p>}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_230px]">
        <div className="space-y-3">
          {([[flat ? "ছাপার কাজ" : "বইয়ের ভিতর", inner, order.innerQty], ["কভার", cover, order.coverQty]] as [string, PStep[], number][]).filter(([, l]) => l.length > 0).map(([t, l, plan], k) => {
            const pr = C.steps.get(l.find((s) => s.kind === "print")?.id ?? 0);
            return (
              <section key={t} className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                <h2 className="mb-2 flex flex-wrap justify-between gap-x-3 font-bold">
                  {t}
                  <span className="text-sm font-normal text-gray-600">ছাপতে দেওয়া {num(pr?.given ?? 0)}{plan > 0 && ` / ${num(plan)}`}{order.per[k ? "cover" : "inner"] > 0 && (pr?.given ?? 0) > 0 && `, কাগজ ${num(Math.ceil(order.per[k ? "cover" : "inner"] * pr!.given - 0.01))} শিট`}</span>
                </h2>
                <div className={grid}>{l.map((s) => tile(s))}</div>
              </section>
            );
          })}
        </div>
        <section className="grid grid-cols-2 gap-2.5 rounded-xl border border-gray-200 bg-white p-3 shadow-sm xl:grid-cols-1">
          {tile(bindStep, true)}
          <button type="button" onClick={() => setDlg({ t: "send" })} className={`flex min-h-[126px] flex-col rounded-lg border p-3 text-left transition hover:border-brand hover:shadow ${C.sent ? "border-green-700 bg-green-50" : "border-dashed border-gray-300 bg-gray-50"}`}>
            <span className="font-semibold">{client ? "ক্লায়েন্টকে দেওয়া হয়েছে" : "বিক্রয়ের গুদামে"}</span>
            <span className={`mt-auto text-4xl leading-tight font-bold tabular-nums ${C.sent ? "text-green-900" : "text-gray-500"}`}>{num(C.sent)}</span>
            <span className="text-sm text-gray-600">{client ? (C.sent ? `বিল হয়েছে ${money(billed)}` : "এখনো দেওয়া হয়নি") : C.sent ? "বিক্রয়যোগ্য বই গেছে" : "এখনো পাঠানো হয়নি"}</span>
          </button>
        </section>
      </div>

      {live && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#0b2350] px-4 py-3 text-white">
          <p className="mr-auto font-semibold">
            {C.bind.wait > 0
              ? (client ? `${num(C.bind.wait)}টা তৈরি, ক্লায়েন্টকে দেওয়া বাকি।` : `${num(C.bind.wait)}টা বই তৈরি, গুদামে পাঠানো বাকি।`)
              : C.canBind > 0
                ? flat ? `${num(C.canBind)}টা "${bindStep.name}" ধাপে দেওয়া বাকি।` : `এখনই ${num(C.canBind)}টা বই বাঁধাই করা যাবে।${i !== c ? ` তারপর ${i < c ? "কভার" : "ভিতর"} বাড়তি থাকবে ${num(Math.abs(i - c))}টা।` : ""}`
                : !flat && (i || c)
                  ? `${i ? "কভার" : "ভিতর"} তৈরি না থাকায় এখন বাঁধাই করা যাবে না। ${i ? "ভিতর" : "কভার"} জমা আছে ${num(i || c)}টা।`
                  : C.sent > 0 && !C.lefts.length
                    ? "সব মাল দেওয়া হয়েছে। বাকি বিল লেখা হলে নিচ থেকে অর্ডার শেষ করুন।"
                    : "ধাপের ঘরে চাপ দিয়ে কাজ, ফেরত ও বিল লিখুন।"}
          </p>
          {C.bind.wait > 0 && can.send && <button type="button" onClick={() => setDlg({ t: "send" })} className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-gray-950 hover:bg-orange-400">{client ? "ক্লায়েন্টকে দিন ও বিল করুন" : "গুদামে পাঠান"}</button>}
          {C.canBind > 0 && can.work && <button type="button" onClick={() => setDlg({ t: "step", id: bindStep.id })} className="rounded-lg border border-white/50 px-4 py-2 font-semibold hover:bg-white/10">{flat ? "কাজ দিন" : "বাঁধাইয়ে দিন"}</button>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="font-bold">এখন কোথায় কী জমা আছে</h2>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {C.lefts.map((l) => (
                <tr key={l.key} className="border-b border-gray-100"><td className={`py-2 ${l.atWorker ? "text-orange-800" : ""}`}>{l.name}</td><td className="py-2 text-right font-semibold tabular-nums">{num(l.qty)}</td><td className="py-2 pl-3 text-right tabular-nums">{money(l.value)}</td></tr>
              ))}
              {C.residual !== 0 && <tr className="border-b border-gray-100"><td className="py-2" colSpan={2}>{residualLabel(C)[0]}{residualLabel(C)[1] && <span className="block text-xs text-gray-600">{residualLabel(C)[1]}</span>}</td><td className="py-2 pl-3 text-right tabular-nums">{money(C.residual)}</td></tr>}
              {!C.lefts.length && !C.residual && <tr><td className="py-4 text-gray-600">কিছু জমা নেই</td></tr>}
            </tbody>
            <tfoot className="font-bold">
              <tr><td className="pt-2" colSpan={2}>প্রোডাকশনে আটকে আছে</td><td className="pt-2 pl-3 text-right tabular-nums">{money(C.wip)}</td></tr>
              <tr className="font-normal text-gray-700"><td className="pt-1" colSpan={2}>{client ? "ক্লায়েন্টকে দেওয়া" : "গুদামে গেছে"} ({num(C.sent)} কপি)</td><td className="pt-1 pl-3 text-right tabular-nums">{money(C.sentValue)}</td></tr>
              {C.lossValue !== 0 && <tr className="font-normal text-gray-700"><td className="pt-1" colSpan={2}>নষ্ট ও অবশিষ্ট (ক্ষতিতে গেছে)</td><td className="pt-1 pl-3 text-right tabular-nums">{money(C.lossValue)}</td></tr>}
              {C.carriedOut !== 0 && <tr className="font-normal text-gray-700"><td className="pt-1" colSpan={2}>অন্য অর্ডারে দেওয়া</td><td className="pt-1 pl-3 text-right tabular-nums">{money(C.carriedOut)}</td></tr>}
              <tr className="font-normal text-gray-700"><td className="pt-1" colSpan={2}>এই অর্ডারে মোট খরচ{C.carriedIn ? " (আনা মালসহ)" : ""}</td><td className="pt-1 pl-3 text-right tabular-nums">{money(C.spend + C.carriedIn)}</td></tr>
            </tfoot>
          </table>
          {dues.size > 0 && (
            <>
              <h3 className="mt-5 font-bold">এই অর্ডারের বাকি বিল</h3>
              <ul className="mt-1 text-sm">
                {[...dues].map(([k, v]) => <li key={k} className="flex justify-between border-b border-gray-100 py-1.5"><Link href={`/reports/ledger?type=supplier&id=${k.split("|")[0]}`} className="text-brand hover:underline">{k.split("|").slice(1).join("|")}</Link><span className="tabular-nums">{money(v)}</span></li>)}
              </ul>
              <p className="mt-1 text-xs text-gray-600">পরিশোধ করতে হিসাব মেনুর "পরিশোধ (Payment)" ব্যবহার করুন। পরিশোধের পরের আসল দেনা সাপ্লায়ারের লেজারে থাকে।</p>
            </>
          )}
        </section>

        <section className="card p-4">
          <h2 className="font-bold">{client ? "এক কপির খরচ" : "এক কপি বইয়ের খরচ"}</h2>
          <p className="text-3xl font-bold tabular-nums">{unit ? money(unit, 2) : "—"}</p>
          <p className="text-sm text-gray-600">{bound ? (client ? "সব ধাপ মিলিয়ে আসল খরচ" : "গুদামে পাঠানোর সময় বইয়ের ক্রয়মূল্য এই হিসাবে বসে") : unit ? "এ পর্যন্ত। পরের ধাপের বিল যোগ হলে বাড়বে।" : "বিল লিখলে এখানে হিসাব আসবে"}</p>
          <div className="mt-3 space-y-1.5 text-sm">
            {heads.map((h) => (
              <div key={h.lane + h.name} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_4.5rem] items-center gap-2">
                <span>{stepTitle(data.steps, h.lane, h.name)}</span>
                <i className="block h-3.5 min-w-0.5 rounded-sm" style={{ width: `${(h.v / mx) * 100}%`, background: h.lane === "inner" ? "#0b2350" : h.lane === "cover" ? "#f97316" : "#7a8db3" }} />
                <span className="text-right tabular-nums">{money(h.v, 2)}</span>
              </div>
            ))}
          </div>
          {noBill.length > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">বিল লেখা হয়নি: {[...new Set(noBill.map((j) => stepName(j.stepId)))].join(", ")}। লিখলে খরচ বাড়বে।</p>}
        </section>
      </div>

      {(client || P.quote) && <Compare P={P} C={C} billed={billed} />}

      <section id="log" className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 pb-2 font-bold">সব লেখা</h2>
        <table className="data-table">
          <thead><tr><th>তারিখ</th><th>কী</th><th>কে / কোথায়</th><th className="text-right">পরিমাণ</th><th className="text-right">টাকা</th><th /></tr></thead>
          <tbody>
            {!log.length && <tr><td colSpan={6} className="py-8 text-center text-gray-600">এখনো কিছু লেখা হয়নি</td></tr>}
            {log.map((e) => (
              <tr key={e.key}>
                <td className="whitespace-nowrap">{day(e.d)}</td>
                <td className="min-w-40">{e.saleId ? <Link href={`/sales/${e.saleId}`} className="text-brand hover:underline">{e.what}</Link> : e.what}{e.note && <div className="text-xs text-gray-600">{e.note}</div>}</td>
                <td>{e.who}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{e.qty}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{e.amt === null ? "" : money(e.amt, 2)}</td>
                <td className="text-right whitespace-nowrap">{e.kind === "job" && <a href={`/print/job/${order.id}?job=${e.id}`} target="_blank" rel="noopener" className="rounded px-2 py-1 text-sm text-brand hover:underline">চালান</a>}{live && can.del && (e.kind !== "delivery" || can.send) && <button type="button" onClick={() => setDlg({ t: "del", kind: e.kind, id: e.id, text: [e.what, e.who, e.qty, e.amt === null ? "" : money(e.amt)].filter(Boolean).join(" · ") })} className="rounded px-2 py-1 text-sm text-red-700 hover:bg-red-50">মুছুন</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {can.del && (
        <div className="flex flex-wrap items-center gap-2">
          {live ? <button type="button" onClick={() => setDlg({ t: "close" })} className="btn-outline px-4 py-2">অর্ডার শেষ বা বাতিল</button> : <button type="button" disabled={reopen.busy} onClick={() => reopen.run(() => setOrderStatus(order.id, order.version, { status: "running", date: today }))} className="btn-outline px-4 py-2">অর্ডার আবার চালু করুন</button>}
          {reopen.err && <span className="text-sm text-red-700">{reopen.err}</span>}
        </div>
      )}

      {dlg?.t === "step" && <StepDialog key={dlg.id} P={P} C={C} r={C.steps.get(dlg.id)!} sup={sup} addSup={(o) => setExtra((x) => [o, ...x])} live={live} close={close} />}
      {dlg?.t === "send" && client && <ClientSend P={P} C={C} noBill={noBill.length > 0} live={live} close={close} />}
      {dlg?.t === "send" && !client && <SendDialog P={P} C={C} noBill={noBill.length > 0} live={live} close={close} />}
      {dlg?.t === "close" && <CloseDialog P={P} C={C} close={close} />}
      {dlg?.t === "del" && <DelDialog P={P} d={dlg} close={close} />}
    </div>
  );
}

/* ───────── ধাপের ডায়লগ ───────── */
type Cc = ReturnType<typeof calcProduction>;
function StepDialog({ P, C, r, sup, addSup, live, close }: { P: Props; C: Cc; r: StepCalc; sup: SelOpt[]; addSup: (o: SelOpt) => void; live: boolean; close: () => void }) {
  const { order, data, can } = P;
  const s = r.step;
  const plate = s.kind === "plate", print = s.kind === "print", bind = s.kind === "bind";
  const lane = data.steps.filter((x) => x.lane === s.lane).sort((a, b) => a.seq - b.seq);
  const prev = lane[lane.findIndex((x) => x.id === s.id) - 1];
  const avail = bind ? C.canBind : print || plate ? null : (C.steps.get(prev?.id ?? 0)?.wait ?? 0);
  const openJobs = data.jobs.filter((j) => j.stepId === s.id && j.qty > j.good + j.waste);
  const isEnd = s.lane !== "final" && lane.at(-1)?.id === s.id;
  const src = isEnd ? P.others.filter((o) => ((s.lane === "inner" ? o.inner : o.cover)?.wait ?? 0) > 0) : [];
  const tabs: [string, string][] = plate
    ? [["cost", "প্লেটের বিল"]]
    : [["job", "কাজ দিন"], ...(openJobs.length ? [["recv", "ফেরত নিন"] as [string, string]] : []), ["cost", "শুধু বিল / খরচ"], ...(src.length ? [["carry", "আগের অর্ডার থেকে আনুন"] as [string, string]] : []), ...(bind ? [] : [["open", "আগে থেকে জমা আছে"] as [string, string]]), ...(r.wait > 0 && can.del ? [["loss", "নষ্ট / বাদ"] as [string, string]] : [])];
  const [tab, setTab] = useState(plate ? "cost" : openJobs.length && !avail ? "recv" : "job");
  const title = stepTitle(data.steps, s.lane, s.name);
  const info = plate
    ? `খরচ হয়েছে ${money(r.cost)}`
    : [avail !== null && `${bind && !isFlat(data.steps) ? "ভিতর ও কভার মিলিয়ে বানানো যাবে" : "আগের ধাপে জমা আছে"} ${num(avail)}`, r.wait > 0 && `এখানে জমা ${num(r.wait)} (${partName(data.steps, s)})`, r.unit > 0 && `এ পর্যন্ত প্রতি কপি ${money(r.unit, 2)}`].filter(Boolean).join(" · ");
  return (
    <Dialog title={title} sub={info} close={close}>
      {!live ? (
        <p className="text-gray-700">অর্ডার বন্ধ থাকায় নতুন কিছু লেখা যাবে না।</p>
      ) : !can.work ? (
        <p className="text-gray-700">কাজ লেখার অনুমতি আপনার নেই।</p>
      ) : (
        <>
          {tabs.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${tab === k ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300 hover:bg-gray-50"}`}>{l}</button>)}
            </div>
          )}
          {tab === "job" && <JobForm P={P} r={r} avail={avail} sup={sup} addSup={addSup} close={close} />}
          {tab === "recv" && <RecvForm P={P} jobs={openJobs} close={close} />}
          {tab === "cost" && <CostForm P={P} r={r} sup={sup} addSup={addSup} close={close} />}
          {tab === "open" && <OpenForm P={P} r={r} close={close} />}
          {tab === "loss" && <LossForm P={P} r={r} close={close} />}
          {tab === "carry" && <CarryForm P={P} lane={s.lane as "inner" | "cover"} src={src} close={close} />}
        </>
      )}
    </Dialog>
  );
}

function JobForm({ P, r, avail, sup, addSup, close }: { P: Props; r: StepCalc; avail: number | null; sup: SelOpt[]; addSup: (o: SelOpt) => void; close: () => void }) {
  const { order, data, can } = P;
  const s = r.step;
  const print = s.kind === "print";
  const last = data.jobs.filter((j) => j.stepId === s.id).at(-1);
  const plan = s.lane === "inner" ? order.innerQty : order.coverQty;
  const def = avail ?? Math.max(0, plan - r.given);
  const [f, setF] = useState({ date: P.today, supplierId: String(last?.supplierId ?? ""), qty: def ? String(def) : "", good: "", waste: "", bill: "", billMethod: "due", paper: "", paperSupplierId: "", paperMethod: "due", note: "" });
  const sheets = print ? order.per[s.lane === "cover" ? "cover" : "inner"] * toNum(f.qty) : 0;
  const [back, setBack] = useState(false);
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const [paper, setPaper] = useState<PaperState>({ on: false, hit: null, qty: "" });
  if (avail === 0) return <p className="text-gray-700">{s.kind === "bind" && !isFlat(data.steps) ? "বাঁধাইয়ের জন্য ভিতর ও কভার দুটোই তৈরি থাকতে হবে।" : "আগের ধাপে কোনো মাল জমা নেই। আগের ধাপের ফেরত লিখলে এখানে দেওয়া যাবে। সফটওয়্যার চালুর আগে থেকে মাল পড়ে থাকলে “আগে থেকে জমা আছে” চাপুন।"}</p>;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => addJob(order.id, order.version, { ...f, paperStock: print && paper.on ? pickOf(paper) : null, stepId: s.id, good: back ? f.good : "", waste: back ? f.waste : "" })); }}>
      <Who name="supplierId" label={print ? "কোন প্রেসে" : "কোন কারিগর / বাঁধাইখানা"} value={f.supplierId} set={up("supplierId")} list={sup} onNew={addSup} canAdd={can.addSupplier} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Fld label={print ? "কয় কপি ছাপতে দিলেন" : "কয়টা দিলেন"} hint={print && sheets > 0 ? `কাগজ লাগবে ${num(Math.ceil(sheets - 0.01))} শিট` : undefined}><Num name="qty" v={f.qty} set={up("qty")} /></Fld>
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
      </div>
      <label className="flex min-h-11 items-center gap-2.5 font-medium"><input type="checkbox" checked={back} onChange={(e) => { setBack(e.target.checked); if (e.target.checked && !f.good) up("good")(f.qty); }} className="h-5 w-5" /> কাজ শেষ, মাল ফেরতও পেয়েছি</label>
      {back && (
        <div className="grid grid-cols-2 gap-3">
          <Fld label="ভালো পেলেন"><Num name="good" v={f.good} set={up("good")} /></Fld>
          <Fld label="নষ্ট"><Num name="waste" v={f.waste} set={(v) => setF((o) => ({ ...o, waste: v, good: toNum(o.qty) >= toNum(v) ? String(toNum(o.qty) - toNum(v)) : o.good }))} placeholder="0" /></Fld>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Fld label={print ? "ছাপার বিল (টাকা)" : "কারিগরের বিল (টাকা)"} hint="এখনো না জানলে ফাঁকা রাখুন, পরে লেখা যাবে"><Num name="bill" v={f.bill} set={up("bill")} /></Fld>
        {toNum(f.bill) > 0 && <Fld label="বিলের টাকা"><Method v={f.billMethod} set={up("billMethod")} list={P.methods} /></Fld>}
      </div>
      {print && (
        <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <PaperSource p={paper} set={setPaper} sheets={sheets} />
          {!paper.on && <div className="grid gap-3 sm:grid-cols-2">
            <Fld label="কাগজের দাম (টাকা)" hint="এই ছাপায় যত কাগজ লেগেছে"><Num name="paper" v={f.paper} set={up("paper")} /></Fld>
            {toNum(f.paper) > 0 && <Fld label="কাগজের টাকা"><Method v={f.paperMethod} set={up("paperMethod")} list={P.methods} /></Fld>}
          </div>}
          {!paper.on && toNum(f.paper) > 0 && <Who name="paperSupplierId" label="কাগজ কোথা থেকে কেনা" value={f.paperSupplierId} set={up("paperSupplierId")} list={sup} onNew={addSup} canAdd={can.addSupplier} />}
        </div>
      )}
      <Fld label="নোট"><input value={f.note} maxLength={500} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
      <Foot s={sv} label="কাজ সেভ করুন" />
    </form>
  );
}

function RecvForm({ P, jobs, close }: { P: Props; jobs: ProdJob[]; close: () => void }) {
  const [jobId, setJob] = useState(jobs[0].id);
  const job = jobs.find((j) => j.id === jobId) ?? jobs[0];
  const left = job.qty - job.good - job.waste;
  const [f, setF] = useState({ date: P.today, good: String(left), waste: "", bill: "", billMethod: "due" });
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const billed = P.data.costs.filter((c) => c.jobId === job.id && c.kind === "work").reduce((a, c) => a + c.amount, 0);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => receiveJob(P.order.id, P.order.version, { ...f, jobId: job.id })); }}>
      <fieldset className="space-y-1.5">
        <legend className="label">কার কাছ থেকে</legend>
        {jobs.map((j) => (
          <label key={j.id} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 ${j.id === job.id ? "border-brand bg-brand-light" : "border-gray-200"}`}>
            <input type="radio" name="job" checked={j.id === job.id} onChange={() => { setJob(j.id); up("good")(String(j.qty - j.good - j.waste)); up("waste")(""); }} />
            <span className="flex-1">{j.supplier ?? "নাম লেখা নেই"}<span className="block text-xs text-gray-600">{day(j.date)} তারিখে দেওয়া {num(j.qty)}</span></span>
            <b className="tabular-nums">{num(j.qty - j.good - j.waste)} বাকি</b>
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Fld label="ভালো পেলেন"><Num name="good" v={f.good} set={up("good")} /></Fld>
        <Fld label="নষ্ট"><Num name="waste" v={f.waste} set={(v) => setF((o) => ({ ...o, waste: v, good: toNum(o.good) + toNum(o.waste) === left && left >= toNum(v) ? String(left - toNum(v)) : o.good }))} placeholder="0" /></Fld>
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Fld label="এই দফার বিল (টাকা)" hint={billed ? `এই কাজে আগে লেখা বিল ${money(billed)}` : "না জানলে ফাঁকা রাখুন"}><Num name="bill" v={f.bill} set={up("bill")} /></Fld>
        {toNum(f.bill) > 0 && <Fld label="বিলের টাকা"><Method v={f.billMethod} set={up("billMethod")} list={P.methods} /></Fld>}
      </div>
      <Foot s={sv} label="ফেরত সেভ করুন" />
    </form>
  );
}

function CostForm({ P, r, sup, addSup, close }: { P: Props; r: StepCalc; sup: SelOpt[]; addSup: (o: SelOpt) => void; close: () => void }) {
  const s = r.step;
  const jobs = P.data.jobs.filter((j) => j.stepId === s.id);
  const bare = jobs.filter((j) => !P.data.costs.some((c) => c.jobId === j.id && c.kind === "work"));
  const first = bare[0] ?? (jobs.length === 1 ? jobs[0] : undefined);
  const [f, setF] = useState({ kind: "work", jobId: first ? String(first.id) : "", date: P.today, supplierId: String(first?.supplierId ?? ""), amount: "", method: "due", note: "" });
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const plate = s.kind === "plate";
  const [paper, setPaper] = useState<PaperState>({ on: false, hit: null, qty: "" });
  const isPaper = f.kind === "paper", stock = isPaper && paper.on;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => addCost(P.order.id, P.order.version, { ...f, paperStock: stock ? pickOf(paper) : null, jobId: f.kind === "work" && f.jobId ? Number(f.jobId) : null, stepId: s.id })); }}>
      {!plate && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Fld label="কীসের খরচ">
            <select value={f.kind} onChange={(e) => up("kind")(e.target.value)} className="input">
              <option value="work">কারিগরের বিল</option>
              {s.kind === "print" && <option value="paper">কাগজ</option>}
              <option value="other">অন্যান্য (পরিবহন, ডিজাইন…)</option>
            </select>
          </Fld>
          {f.kind === "work" && jobs.length > 0 && (
            <Fld label="কোন কাজের বিল">
              <select value={f.jobId} onChange={(e) => { const j = jobs.find((x) => String(x.id) === e.target.value); setF((o) => ({ ...o, jobId: e.target.value, supplierId: j?.supplierId ? String(j.supplierId) : o.supplierId })); }} className="input">
                {jobs.map((j) => <option key={j.id} value={j.id}>{day(j.date)}, {num(j.qty)}টা{j.supplier ? `, ${j.supplier}` : ""}</option>)}
                <option value="">নির্দিষ্ট কাজ নয়</option>
              </select>
            </Fld>
          )}
        </div>
      )}
      {plate && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-blue-50 p-3 text-blue-900">
          <p className="min-w-52 flex-1 text-sm">{s.ready ? "এই বইয়ের প্লেট আগে থেকেই বানানো আছে বলে লেখা। নতুন প্লেট করালে নিচে বিল লিখুন।" : "প্লেট আগে থেকেই বানানো থাকলে বিল লিখতে হবে না, শুধু এটা চাপুন।"}</p>
          <button type="button" disabled={sv.busy} onClick={() => sv.run(() => setPlateReady(P.order.id, P.order.version, { stepId: s.id, ready: !s.ready }))} className="btn-outline bg-white">{s.ready ? "না, আগের প্লেট নেই" : "প্লেট আগে থেকেই আছে"}</button>
        </div>
      )}
      {isPaper && <PaperSource p={paper} set={setPaper} sheets={0} />}
      {!stock && <Who name="supplierId" label={plate ? "কোথা থেকে প্লেট করালেন" : "কাকে দিতে হবে"} value={f.supplierId} set={up("supplierId")} list={sup} onNew={addSup} canAdd={P.can.addSupplier} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {!stock && <Fld label="কত টাকা" hint={plate && s.lane === "inner" && P.order.formas ? `${num(P.order.formas)} ফর্মার প্লেট` : undefined}><Num name="amount" v={f.amount} set={up("amount")} /></Fld>}
        {!stock && <Fld label="টাকা"><Method v={f.method} set={up("method")} list={P.methods} /></Fld>}
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
      </div>
      <Fld label="নোট"><input value={f.note} maxLength={500} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
      <Foot s={sv} label="খরচ সেভ করুন" />
    </form>
  );
}

/** আনুমানিক আর আসল খরচ পাশাপাশি; ক্লায়েন্টের কাজে বিল ও লাভও */
function Compare({ P, C, billed }: { P: Props; C: Cc; billed: number }) {
  const { data, quote: q, order } = P;
  const cost = C.spend + C.carriedIn;
  const rows = q ? compareRows(q, data.steps, data.costs) : [];
  const est = rows.reduce((a, r) => a + r.est, 0);
  const diff = (n: number) => (Math.abs(n) < 0.5 ? "" : `${n > 0 ? "+" : "−"} ${money(Math.abs(n))}`);
  const tone = (n: number) => (n > 0.5 ? "text-red-700" : n < -0.5 ? "text-green-800" : "");
  return (
    <section className="card p-4">
      <h2 className="font-bold">{q ? "আন্দাজ আর আসল খরচ" : "কাজের হিসাব"}</h2>
      {order.client && (
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([["ঠিক করা দাম", q && !q.own ? money(q.price) : "—", ""], ["বিল হয়েছে", money(billed), ""], ["এ পর্যন্ত খরচ", money(cost), ""], [billed - cost < 0 ? "এ পর্যন্ত ঘাটতি" : "এ পর্যন্ত লাভ", money(Math.abs(billed - cost)), billed - cost < 0 ? "text-red-700" : "text-green-800"]] as const).map(([l, v, t]) => (
            <div key={l} className="rounded-lg bg-gray-50 p-3"><div className="text-sm text-gray-600">{l}</div><div className={`text-lg font-bold tabular-nums ${t}`}>{v}</div></div>
          ))}
        </div>
      )}
      {q && (
        <>
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-gray-600"><th className="py-1.5 font-medium">খরচ</th><th className="py-1.5 text-right font-medium">আন্দাজ ({num(q.qty)} কপি)</th><th className="py-1.5 text-right font-medium">আসল</th><th className="py-1.5 text-right font-medium">পার্থক্য</th></tr></thead>
              <tbody className="tabular-nums">
                {rows.map((r) => <tr key={r.k} className="border-t border-gray-100"><td className="py-1.5">{r.name}</td><td className="text-right">{money(r.est)}</td><td className="text-right">{r.act ? money(r.act) : <span className="text-gray-600">লেখা হয়নি</span>}</td><td className={`text-right ${r.act ? tone(r.act - r.est) : ""}`}>{r.act ? diff(r.act - r.est) : ""}</td></tr>)}
              </tbody>
              <tfoot className="font-bold tabular-nums"><tr className="border-t border-gray-300"><td className="py-1.5">মোট</td><td className="text-right">{money(est)}</td><td className="text-right">{money(C.spend)}</td><td className={`text-right ${tone(C.spend - est)}`}>{diff(C.spend - est)}</td></tr></tfoot>
            </table>
          </div>
          <Link href={`/production/quotes/${q.id}`} className="mt-2 inline-block text-sm text-brand hover:underline">{qtNo(q.id)} হিসাবটা দেখুন</Link>
        </>
      )}
      {order.client && P.can.receive && <Link href={`/receives/new?party=${order.client.id}`} className="mt-2 ml-4 inline-block text-sm text-brand hover:underline">টাকা বা অগ্রিম গ্রহণ লিখুন</Link>}
    </section>
  );
}

/** ক্লায়েন্টকে মাল দেওয়া, সাথে বিল */
function ClientSend({ P, C, noBill, live, close }: { P: Props; C: Cc; noBill: boolean; live: boolean; close: () => void }) {
  const have = C.bind.wait, q = P.quote;
  const billed = P.data.deliveries.reduce((a, d) => a + d.saleTotal, 0);
  const priced = q && !q.own && q.price > 0 ? q : null;
  // পুরো পরিমাণ দিয়ে শেষ হলে ঠিক করা দামের বাকিটা, নাহলে দর ধরে
  const fair = (n: number) => (!priced || !n ? "" : n + C.sent === priced.qty ? Math.max(0, priced.price - billed).toFixed(2) : ((priced.price / priced.qty) * n).toFixed(2)).replace(/\.00$/, "");
  const [f, setF] = useState({ date: P.today, warehouseId: P.warehouses.length === 1 ? String(P.warehouses[0].id) : String(P.data.deliveries.at(-1)?.warehouseId ?? ""), qty: have ? String(have) : "", total: fair(have), paid: "", method: P.methods[0]?.v ?? "cash", note: "", itemize: false });
  const up = (k: Exclude<keyof typeof f, "itemize">) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const n = toNum(f.qty), t = toNum(f.total);
  const parts = f.itemize ? billLines(C.bind.heads, P.data.steps, Math.round(t * 100), n) : [];
  const why = !live ? "অর্ডার বন্ধ থাকায় দেওয়া যাবে না।" : !P.can.send ? "মাল দেওয়ার অনুমতি আপনার নেই।" : !P.can.bill ? "বিল করতে বিক্রয়ের অনুমতি লাগবে।" : have <= 0 ? "তৈরি কোনো মাল এখন জমা নেই।" : !P.warehouses.length ? "আপনাকে কোনো শাখা দেওয়া নেই। অ্যাডমিনকে বলুন।" : "";
  return (
    <Dialog title="ক্লায়েন্টকে দেওয়া ও বিল" sub={`${P.order.client?.name} · তৈরি আছে ${num(have)}`} close={close}>
      {why ? <p className="text-gray-700">{why}</p> : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => deliverToClient(P.order.id, P.order.version, f)); }}>
          <div className="grid grid-cols-2 gap-3">
            <Fld label="কয়টা দিচ্ছেন"><Num name="qty" v={f.qty} set={(v) => setF((o) => ({ ...o, qty: v, total: priced ? fair(toNum(v)) : o.total }))} /></Fld>
            <Fld label="বিলের মোট টাকা" hint={n > 0 && t > 0 ? `প্রতিটা ${money(t / n, 2)}` : undefined}><Num name="total" v={f.total} set={up("total")} /></Fld>
            <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
            <Fld label="কোন শাখার বিল"><select required value={f.warehouseId} onChange={(e) => up("warehouseId")(e.target.value)} className="input"><option value="">শাখা বাছুন</option>{P.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Fld>
            <Fld label="এখন কত টাকা পেলেন" hint="না পেলে ফাঁকা রাখুন, বাকি থাকবে"><Num name="paid" v={f.paid} set={up("paid")} /></Fld>
            {toNum(f.paid) > 0 && <Fld label="কীভাবে পেলেন"><select value={f.method} onChange={(e) => up("method")(e.target.value)} className="input">{P.methods.map((m) => <option key={m.v} value={m.v}>{m.label}</option>)}</select></Fld>}
          </div>
          <Fld label="নোট"><input value={f.note} maxLength={300} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
          <div className="rounded-lg border border-gray-200 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={f.itemize} onChange={(e) => setF((o) => ({ ...o, itemize: e.target.checked }))} className="h-4 w-4" />
              বিলে কাজের ধাপ ভেঙে দেখান (কাগজ, ছাপা, ভাঁজ, সেলাই, বাঁধাই…)
            </label>
            {!f.itemize && <p className="mt-1 text-sm text-gray-600">টিক না দিলে বিলে এক লাইনে মোট টাকা যাবে।</p>}
            {f.itemize && (parts.length > 1 ? (
              <table className="mt-2 w-full text-sm">
                <tbody>
                  {parts.map((x) => <tr key={x.name} className="border-t border-gray-100"><td className="py-1">{x.name}</td><td className="py-1 text-right text-gray-600 tabular-nums">{num(n)} × {money(x.line / n / 100, 2)}</td><td className="py-1 text-right tabular-nums">{money(x.line / 100, 2)}</td></tr>)}
                  <tr className="border-t border-gray-300 font-semibold"><td className="py-1">মোট</td><td /><td className="py-1 text-right tabular-nums">{money(t, 2)}</td></tr>
                </tbody>
              </table>
            ) : <p className="mt-1 text-sm text-amber-800">ধাপের খরচ এখনো লেখা নেই, তাই ভাঙা যাবে না। বিলে এক লাইনেই যাবে।</p>)}
            {f.itemize && parts.length > 1 && <p className="mt-1 text-xs text-gray-500">মোট টাকা প্রতিটা ধাপের আসল খরচের অনুপাতে ভাগ হয়েছে।</p>}
          </div>
          {n > 0 && t > 0 && C.sendUnit > 0 && <p className={`rounded-lg p-3 text-sm ${t < n * C.sendUnit ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-900"}`}>এই {num(n)}টার আসল খরচ {money(n * C.sendUnit)}, {t < n * C.sendUnit ? "ক্ষতি" : "লাভ"} <b>{money(Math.abs(t - n * C.sendUnit))}</b>।</p>}
          {(noBill || C.sendUnit <= 0) && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">কিছু কাজের খরচের বিল এখনো লেখা হয়নি। আগে লিখলে লাভের হিসাব ঠিক আসবে।</p>}
          <p className="text-sm text-gray-600">বিলটা বিক্রয়ের তালিকায় উঠবে, সেখান থেকে প্রিন্ট বা WhatsApp-এ পাঠানো যাবে। আগে নেওয়া অগ্রিম ক্লায়েন্টের বাকি থেকে নিজে কমে।</p>
          <Foot s={sv} label="দিন ও বিল করুন" />
        </form>
      )}
    </Dialog>
  );
}

/** কাগজ নতুন কেনা, নাকি গুদামের স্টক থেকে */
type PaperState = { on: boolean; hit: PaperHit | null; qty: string };
const pickOf = (p: PaperState) => ({ itemId: p.hit?.itemId ?? 0, warehouseId: p.hit?.warehouseId ?? 0, barcode: p.hit?.barcode ?? null, qty: p.qty });
function PaperSource({ p, set, sheets }: { p: PaperState; set: (p: PaperState) => void; sheets: number }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PaperHit[] | null>(null);
  useEffect(() => {
    if (!p.on || p.hit) return;
    let live = true;
    const t = setTimeout(() => searchPaper(q).then((r) => live && setHits(r)).catch(() => live && setHits([])), q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, p.on, p.hit]);
  const n = toNum(p.qty);
  const need = sheets > 0 && p.hit ? (p.hit.unit === "ream" ? sheets / 500 : p.hit.unit === "sheet" ? sheets : 0) : 0;
  return (
    <div className="space-y-3">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="label">কাগজ কোথা থেকে</legend>
        {([[false, "নতুন কেনা"], [true, "আমাদের স্টক থেকে"]] as [boolean, string][]).map(([v, l]) => (
          <label key={l} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 py-2 ${p.on === v ? "border-brand font-semibold" : "border-gray-300"}`}>
            <input type="radio" name="paperFrom" checked={p.on === v} onChange={() => set({ ...p, on: v })} /> {l}
          </label>
        ))}
      </fieldset>
      {p.on && !p.hit && (
        <div>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className="input" placeholder="কাগজের নাম লিখে খুঁজুন" aria-label="স্টকের কাগজ খুঁজুন" autoComplete="off" />
          <ul className="mt-1 max-h-52 overflow-auto rounded-lg border border-gray-200 bg-white">
            {hits?.map((h) => (
              <li key={h.key}>
                <button type="button" onClick={() => set({ ...p, hit: h })} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-brand-light">
                  <span><b className="font-medium">{h.name}</b><span className="block text-xs text-gray-600">{h.warehouse}</span></span>
                  <span className="text-right text-sm whitespace-nowrap tabular-nums">{num(h.have)} {unitBn(h.unit)}<span className="block text-xs text-gray-600">{money(h.price, 2)} দরে</span></span>
                </button>
              </li>
            ))}
            {hits && !hits.length && <li className="px-3 py-2 text-sm text-gray-600">{q ? "এই নামে স্টকে কিছু নেই।" : "স্টকে কোনো কাগজ পাওয়া যায়নি। আগে কাগজটা আইটেমে যোগ করে স্টকে তুলুন।"}</li>}
            {!hits && <li className="px-3 py-2 text-sm text-gray-600">খোঁজা হচ্ছে…</li>}
          </ul>
        </div>
      )}
      {p.on && p.hit && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2">
            <span><b className="font-medium">{p.hit.name}</b><span className="block text-xs text-gray-600">{p.hit.warehouse}: আছে {num(p.hit.have)} {unitBn(p.hit.unit)}</span></span>
            <button type="button" onClick={() => set({ ...p, hit: null })} className="text-sm text-brand hover:underline">বদলান</button>
          </div>
          <Fld label={`কত ${unitBn(p.hit.unit)} লেগেছে`} hint={n > 0 ? `খরচ ${money(n * p.hit.price, 2)}` : need ? `হিসাবমতে ${num(Math.round(need * 1000) / 1000)} ${unitBn(p.hit.unit)} ${p.hit.unit === "ream" ? " (৫০০ শিটে রিম)" : ""}` : undefined}><Num name="paperQty" v={p.qty} set={(v) => set({ ...p, qty: v })} /></Fld>
        </div>
      )}
    </div>
  );
}

/** সফটওয়্যার চালুর আগে থেকে পড়ে থাকা মাল */
function OpenForm({ P, r, close }: { P: Props; r: StepCalc; close: () => void }) {
  const [f, setF] = useState({ date: P.today, qty: "", unit: "", note: "" });
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const n = toNum(f.qty) * toNum(f.unit);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => addOpening(P.order.id, P.order.version, { ...f, stepId: r.step.id })); }}>
      <p className="text-sm text-gray-700">ম্যানুয়াল হিসাবের সময় থেকে এই বইয়ের {partName(P.data.steps, r.step)} পড়ে থাকলে এখানে তুলুন। নতুন করে ছাপার বিল লাগবে না।</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Fld label="কয়টা আছে"><Num name="qty" v={f.qty} set={up("qty")} /></Fld>
        <Fld label="প্রতিটার খরচ (টাকা)" hint={n > 0 ? `মোট ${money(n)}` : "আন্দাজ হলেও লিখুন"}><Num name="unit" v={f.unit} set={up("unit")} /></Fld>
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
      </div>
      {toNum(f.qty) > 0 && !toNum(f.unit) && <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">খরচ ফাঁকা রাখলে বইয়ের ক্রয়মূল্য কম আসবে, আর বিক্রিতে লাভ বেশি দেখাবে।</p>}
      <Fld label="নোট"><input value={f.note} maxLength={500} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
      <Foot s={sv} label="জমা মাল সেভ করুন" />
    </form>
  );
}

function LossForm({ P, r, close }: { P: Props; r: StepCalc; close: () => void }) {
  const [f, setF] = useState({ date: P.today, qty: "", note: "" });
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => addLoss(P.order.id, P.order.version, { ...f, stepId: r.step.id })); }}>
      <p className="text-sm text-gray-700">জমা থাকা মাল নষ্ট হলে বা হারালে এখানে লিখুন। এর খরচ ক্ষতি হিসেবে যাবে।</p>
      <div className="grid grid-cols-2 gap-3">
        <Fld label="কয়টা" hint={toNum(f.qty) > 0 ? `ক্ষতি ${money(toNum(f.qty) * r.unit)}` : `জমা আছে ${num(r.wait)}`}><Num name="qty" v={f.qty} set={up("qty")} /></Fld>
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
      </div>
      <Fld label="কারণ"><input value={f.note} maxLength={500} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
      <Foot s={sv} label="বাদ দিন" danger />
    </form>
  );
}

function CarryForm({ P, lane, src, close }: { P: Props; lane: "inner" | "cover"; src: Props["others"]; close: () => void }) {
  const [id, setId] = useState(src[0].id);
  const o = src.find((x) => x.id === id) ?? src[0];
  const e = o[lane]!;
  const [f, setF] = useState({ date: P.today, qty: String(e.wait) });
  const sv = useSave(close);
  return (
    <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); sv.run(() => carryIn(P.order.id, P.order.version, { fromOrderId: o.id, fromVersion: o.version, lane, ...f })); }}>
      <p className="text-sm text-gray-700">এই বইয়ের আগের অর্ডারে পড়ে থাকা তৈরি {LANE_BN[lane]} এখানে ব্যবহার করুন। খরচও সাথে আসবে।</p>
      <Fld label="কোন অর্ডার থেকে">
        <select value={id} onChange={(x) => { const n = Number(x.target.value); setId(n); setF((v) => ({ ...v, qty: String(src.find((s) => s.id === n)?.[lane]?.wait ?? "") })); }} className="input">
          {src.map((s) => <option key={s.id} value={s.id}>{poNo(s.id)}{s.edition ? ` (${s.edition})` : ""}: জমা {num(s[lane]!.wait)}, প্রতিটা {money(s[lane]!.unit, 2)}</option>)}
        </select>
      </Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld label="কয়টা আনবেন"><Num name="qty" v={f.qty} set={(v) => setF((x) => ({ ...x, qty: v }))} /></Fld>
        <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(x) => setF((v) => ({ ...v, date: x.target.value }))} className="input" /></Fld>
      </div>
      <Foot s={sv} label="এই অর্ডারে আনুন" />
    </form>
  );
}

function SendDialog({ P, C, noBill, live, close }: { P: Props; C: Cc; noBill: boolean; live: boolean; close: () => void }) {
  const have = C.bind.wait;
  const [f, setF] = useState({ date: P.today, warehouseId: P.warehouses.length === 1 ? String(P.warehouses[0].id) : String(P.data.deliveries.at(-1)?.warehouseId ?? ""), qty: have ? String(have) : "", note: "" });
  const up = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const sv = useSave(close);
  const why = !live ? "অর্ডার বন্ধ থাকায় পাঠানো যাবে না।" : !P.can.send ? "গুদামে পাঠানোর অনুমতি আপনার নেই।" : have <= 0 ? "বাঁধাই শেষ কোনো বই এখন জমা নেই।" : !P.warehouses.length ? "আপনাকে কোনো গুদাম দেওয়া নেই। অ্যাডমিনকে বলুন।" : "";
  return (
    <Dialog title="বিক্রয়ের গুদামে পাঠানো" sub={`বাঁধাই শেষ বই আছে ${num(have)}`} close={close}>
      {why ? <p className="text-gray-700">{why}</p> : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => sendToWarehouse(P.order.id, P.order.version, f)); }}>
          <Fld label="কোন গুদামে">
            <select required value={f.warehouseId} onChange={(e) => up("warehouseId")(e.target.value)} className="input"><option value="">গুদাম বাছুন</option>{P.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
          </Fld>
          <div className="grid grid-cols-2 gap-3">
            <Fld label="কয়টা বই"><Num name="qty" v={f.qty} set={up("qty")} /></Fld>
            <Fld label="তারিখ"><input type="date" required value={f.date} onChange={(e) => up("date")(e.target.value)} className="input" /></Fld>
          </div>
          <Fld label="নোট"><input value={f.note} maxLength={500} onChange={(e) => up("note")(e.target.value)} className="input" /></Fld>
          <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">প্রতি কপি <b>{money(C.sendUnit, 2)}</b> দরে বইয়ের স্টকে যোগ হবে, আর বইয়ের ক্রয়মূল্যও এটা হবে।</p>
          {(noBill || C.sendUnit <= 0) && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">কিছু কাজের বিল এখনো লেখা হয়নি। আগে বিল লিখে পাঠালে বইয়ের দাম ও বিক্রির লাভ ঠিক আসবে।</p>}
          <Foot s={sv} label="গুদামে পাঠান" />
        </form>
      )}
    </Dialog>
  );
}

function CloseDialog({ P, C, close }: { P: Props; C: Cc; close: () => void }) {
  const empty = !P.data.jobs.length && !P.data.costs.length && !P.data.deliveries.length && !P.data.moves.length;
  const sv = useSave(close);
  const i = C.innerEnd?.wait ?? 0, c = C.coverEnd?.wait ?? 0;
  return (
    <Dialog title={empty ? "অর্ডার বাতিল" : "অর্ডার শেষ করা"} close={close}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => setOrderStatus(P.order.id, P.order.version, { status: empty ? "cancelled" : "done", date: P.today })); }}>
        {empty ? (
          <p>এই অর্ডারে এখনো কিছু লেখা হয়নি। বাতিল করলে তালিকায় "বাতিল" দেখাবে, হিসাবে কিছু বদলাবে না।</p>
        ) : (
          <>
            <p>শেষ করলে এখানে আর নতুন কাজ লেখা যাবে না। দরকার হলে আবার চালু করতে পারবেন।</p>
            {!P.order.client && i + c > 0 && <p>জমা থাকা ভিতর {num(i)} ও কভার {num(c)} মধ্যবর্তী স্টকেই থাকবে। এই বইয়ের পরের অর্ডারে সেগুলো আনা যাবে।</p>}
            {C.residual !== 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{residualLabel(C)[0]} {money(C.residual, 2)} ক্ষতি/সমন্বয় খাতে যাবে।</p>}
          </>
        )}
        <Foot s={sv} label={empty ? "অর্ডার বাতিল করুন" : "অর্ডার শেষ করুন"} />
      </form>
    </Dialog>
  );
}

function DelDialog({ P, d, close }: { P: Props; d: { kind: string; id: number; text: string }; close: () => void }) {
  const sv = useSave(close);
  const extra = d.kind === "job" ? "এই কাজের ফেরত ও বিলের লেখাও মুছে যাবে।" : d.kind === "delivery" ? (P.order.client ? "এর বিলটাও বাতিল হবে, আর মাল আবার এখানে জমা হবে।" : "বইগুলো গুদামের স্টক থেকে কমে আবার এখানে জমা হবে।") : d.kind === "cost" ? "হিসাব থেকেও উঠে যাবে। বাকি বিল হলে দেনা কমবে, স্টকের কাগজ হলে আবার গুদামে ফিরবে।" : "";
  return (
    <Dialog title="লেখাটি মুছবেন?" close={close}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sv.run(() => removeEntry(P.order.id, P.order.version, { kind: d.kind, id: d.id })); }}>
        <p className="font-medium">{d.text}</p>
        {extra && <p>{extra}</p>}
        <Foot s={sv} label="মুছে ফেলুন" danger />
      </form>
    </Dialog>
  );
}
