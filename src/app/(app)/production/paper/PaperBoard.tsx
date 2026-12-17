"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { money } from "@/lib/production-calc";
import type { PaperRow } from "@/lib/press";
import { PaperPlanForm } from "../PaperPlanForm";
import { findPaperItems, linkPaper, type ItemHit } from "../press-actions";

const n1 = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
const UNIT: Record<string, string> = { ream: "রিম", sheet: "শিট", kg: "কেজি", gm: "গ্রাম", pcs: "টা" };

export function PaperBoard({ rows, unknown, canEdit, canRates }: { rows: PaperRow[]; unknown: { id: number; title: string; inner: boolean; cover: boolean }[]; canEdit: boolean; canRates: boolean }) {
  const [msg, setMsg] = useState("");
  const buy = rows.filter((r) => r.buy > 0), blind = rows.filter((r) => r.need > 0 && r.have === null);
  const cost = buy.reduce((a, r) => a + r.buy * r.rate, 0);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`কাগজ কিনতে হবে:\n${buy.map((r) => `${r.name}${r.sheet ? ` (${r.sheet.replace("x", "×")})` : ""}: ${r.buy} রিম`).join("\n")}`);
      setMsg("কপি হয়েছে, WhatsApp-এ পেস্ট করুন");
    } catch {
      setMsg("কপি হয়নি, আবার চাপুন");
    }
  };
  return (
    <div className="space-y-4">
      {buy.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-orange-50 p-3 text-orange-950">
          <p><b>কিনতে হবে:</b> {buy.map((r) => `${r.name} ${n1(r.buy)} রিম`).join(", ")}{cost > 0 && `। প্রায় ${money(cost)}`}</p>
          <div className="flex flex-wrap items-center gap-2">{msg && <span role="status" className="text-sm">{msg}</span>}<button type="button" onClick={copy} className="btn-outline bg-white">তালিকা কপি করুন</button></div>
        </div>
      ) : !blind.length && <p className="rounded-xl bg-green-50 p-3 text-green-900">{rows.some((r) => r.need > 0) ? "হাতের কাগজেই চলতি সব কাজ হয়ে যাবে।" : "চলতি অর্ডারে এখন কোনো কাগজ বাকি নেই।"}</p>}
      {blind.length > 0 && <p className="rounded-xl bg-blue-50 p-3 text-blue-900"><b>লাগবে:</b> {blind.map((r) => `${r.name} ${n1(r.need)} রিম`).join(", ")}। হাতে কত আছে জানতে নিচে "স্টকের আইটেম দেখিয়ে দিন" চাপুন।</p>}
      {unknown.length > 0 && (
        <section className="card space-y-3">
          <div><h2 className="font-bold">এই অর্ডারগুলোর কাগজ লেখা নেই</h2><p className="text-sm text-gray-600">খরচের হিসাব থেকে অর্ডার হলে কাগজ নিজে বসে। এগুলো সরাসরি তৈরি, তাই একবার লিখে দিন।</p></div>
          {unknown.map((o) => <div key={o.id} className="border-t border-gray-100 pt-3"><Link href={`/production/${o.id}`} className="font-semibold hover:underline">{o.title}</Link>{canEdit && <PaperPlanForm orderId={o.id} lanes={[o.inner && "inner", o.cover && "cover"].filter(Boolean) as ("inner" | "cover")[]} papers={rows.filter((r) => r.id > 0).map((r) => ({ id: r.id, name: r.name, sheet: r.sheet }))} init={[]} />}</div>)}
        </section>
      )}
      {!rows.length && <p className="card text-gray-700">দরের তালিকায় কোনো কাগজ নেই। {canRates && <Link href="/production/rates" className="text-brand underline">দরের তালিকায় কাগজ যোগ করুন</Link>}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((r) => {
          const have = r.have ?? 0, m = Math.max(have, r.need, 1);
          return (
            <section key={r.id} data-paper={r.name} className="card space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="font-bold">{r.name} {r.sheet && <span className="text-sm font-normal text-gray-600">{r.sheet.replace("x", " × ")}</span>}</h2>{r.buy > 0 ? <b className="text-orange-800">{n1(r.buy)} রিম কিনতে হবে</b> : r.have === null ? r.need > 0 && <b>{n1(r.need)} রিম লাগবে</b> : <span className="font-medium text-green-800">খালি আছে {n1(Math.max(0, have - r.need))} রিম</span>}</div>
              <div className="flex h-6 overflow-hidden rounded-md bg-gray-100"><i className="block bg-[#0b2350]" style={{ width: `${(Math.min(have, r.need) / m) * 100}%` }} /><i className={`block ${r.have === null ? "bg-gray-400" : "bg-orange-500"}`} style={{ width: `${(Math.max(0, r.need - have) / m) * 100}%` }} /></div>
              <p className="text-sm text-gray-700">{r.have === null ? (r.item ? `স্টকে এটা ${UNIT[r.item.unit] ?? r.item.unit} হিসাবে আছে, তাই রিম ধরা যাচ্ছে না` : "হাতে কত আছে জানা নেই") : `হাতে ${n1(have)} রিম`} · কাজের জন্য ধরা {n1(r.need)} রিম</p>
              {r.jobs.length > 0 && <p className="text-sm">{r.jobs.map((j, i) => <span key={j.id}>{i ? ", " : ""}<Link href={`/production/${j.id}`} className="text-brand hover:underline">{j.title}</Link> {n1(j.reams)}</span>)}</p>}
              {canEdit && r.id > 0 && <LinkItem r={r} />}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** দরের তালিকার কাগজটা স্টকের কোন আইটেম, একবার দেখিয়ে দিলেই হয় */
function LinkItem({ r }: { r: PaperRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, go] = useTransition();
  const find = (s: string) => {
    setQ(s);
    findPaperItems(s).then(setHits).catch(() => setHits([]));
  };
  const link = (id: number | null) =>
    go(async () => {
      const x = await linkPaper(r.id, id).catch(() => ({ ok: false as const, error: "সেভ হয়নি, আবার চেষ্টা করুন" }));
      if (!x.ok) return setErr(x.error);
      setOpen(false);
      setErr("");
      router.refresh();
    });
  return (
    <div className="border-t border-gray-100 pt-2 text-sm">
      {!open ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {r.item ? <span className="text-gray-600">স্টকের আইটেম: {r.item.name}</span> : <span className="text-gray-600">স্টকের সাথে যোগ করা নেই।</span>}
          <button type="button" className="py-1 font-medium text-brand underline" onClick={() => { setOpen(true); find(""); }}>{r.item ? "বদলান" : "স্টকের আইটেম দেখিয়ে দিন"}</button>
          {r.item && <button type="button" disabled={busy} className="py-1 text-gray-600 underline" onClick={() => link(null)}>যোগ তুলে দিন</button>}
        </div>
      ) : (
        <div className="space-y-1">
          <input autoFocus value={q} onChange={(e) => find(e.target.value)} className="input" placeholder="আইটেমের নাম লিখুন" aria-label={`${r.name} স্টকের আইটেম খুঁজুন`} />
          <ul className="max-h-56 overflow-auto rounded-lg border border-gray-200">
            {hits?.map((h) => <li key={h.id}><button type="button" disabled={busy} onClick={() => link(h.id)} className="flex w-full justify-between gap-3 px-3 py-2 text-left hover:bg-brand-light"><span>{h.name}</span><span className="whitespace-nowrap text-gray-600">আছে {n1(h.have)} {UNIT[h.unit] ?? h.unit}</span></button></li>)}
            {hits && !hits.length && <li className="px-3 py-2 text-gray-600">কিছু পাওয়া যায়নি। কাগজটা আগে আইটেমে যোগ করে, কেনার সময় ক্রয়ে তুলুন।</li>}
          </ul>
          <button type="button" className="py-1 text-gray-700 underline" onClick={() => setOpen(false)}>বন্ধ করুন</button>
        </div>
      )}
      {err && <p role="alert" className="text-red-700">{err}</p>}
    </div>
  );
}
