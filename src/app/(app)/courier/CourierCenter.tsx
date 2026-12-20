"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FlowStrip } from "@/components/FlowStrip";
import type { Draft, Parcel } from "@/lib/courier";
import type { Flow } from "@/lib/order-flow";
import { GROUP_COLOR, statusBn, trackUrl, type Group } from "@/lib/courier-shared";
import { bookAction, refreshAction, setCourierAction } from "./actions";

const tk = (n: number) => `৳ ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const bn = (n: number) => n.toLocaleString("bn-BD");
const day = (d: string) => new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(d.length === 10 ? `${d}T00:00:00+06:00` : d));
type P = Parcel & { group: Group; cur: boolean };
const TABS = [["pending", "পাঠানো বাকি"], ["moving", "পথে আছে"], ["problem", "সমস্যা"], ["back", "বাতিল / ফেরত"], ["done", "পৌঁছেছে"]] as const;
type Tab = (typeof TABS)[number][0];

export function CourierCenter({ ready, keys, balance, pending, parcels, tab: t0, days, canBook, flow, flag }: { flow: Flow; flag: boolean; ready: boolean; keys: boolean; balance: { amount?: number; error?: string } | null; pending: Draft[]; parcels: P[]; tab: string; days: number; canBook: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(TABS.some((x) => x[0] === t0) ? (t0 as Tab) : "pending");
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; t: string; list?: { saleId: number; ok: boolean; text: string }[] } | null>(null);
  const [busy, go] = useTransition();
  const [old, setOld] = useState(false);
  // পৌঁছেছে / ফেরত / বুক না হওয়া: উপরের সংখ্যার মতো এই মাসেরগুলো, চাইলে আগেরও
  const monthly = (p: P) => p.group === "done" || p.group === "back" || p.status === "failed";
  const inTab = (p: P) => p.group === tab || (tab === "moving" && p.group === "booking");
  const rows = parcels.filter((p) => inTab(p) && (old || !monthly(p) || p.cur));
  const hidden = parcels.filter((p) => inTab(p) && !old && monthly(p) && !p.cur).length;
  const okRows = pending.filter((d) => d.phoneOk && d.address.trim().length >= 10 && d.name.trim());
  const show = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", `/courier?tab=${t}${days !== 30 ? `&days=${days}` : ""}`);
  };
  const send = () => {
    const list = pending.filter((d) => pick.has(d.saleId)).map((d) => ({ saleId: d.saleId, name: d.name, phone: d.phone, address: d.address, cod: d.cod, note: d.note }));
    if (!list.length || !window.confirm(`${bn(list.length)}টা পার্সেল Steadfast-এ বুক হবে। মোট COD ${tk(list.reduce((a, x) => a + x.cod, 0))}। পাঠাবেন?`)) return;
    go(async () => {
      const r = await bookAction(list).catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন", res: undefined }));
      if (r.error) return setMsg({ ok: false, t: r.error });
      const good = r.res!.filter((x) => x.ok).length;
      setMsg({ ok: good === list.length, t: `${bn(good)}টা বুক হয়েছে${good < list.length ? `, ${bn(list.length - good)}টা হয়নি` : ""}।`, list: r.res!.filter((x) => !x.ok) });
      setPick(new Set());
      router.refresh();
    });
  };
  const unflag = (saleId: number, no: string) =>
    go(async () => {
      const r = await setCourierAction([saleId], false).catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন" }));
      if (r.error) return setMsg({ ok: false, t: r.error });
      setMsg({ ok: true, t: `${no} তালিকা থেকে সরানো হয়েছে। দরকার হলে বিলের পাতা থেকে আবার তুলতে পারবেন।` });
      const p = new Set(pick);
      p.delete(saleId);
      setPick(p);
      router.refresh();
    });
  const refresh = () =>
    go(async () => {
      const r = await refreshAction().catch(() => ({ error: "ইন্টারনেট দেখে আবার চেষ্টা করুন", n: 0 }));
      setMsg(r.error ? { ok: false, t: r.error } : { ok: true, t: `${bn(r.n ?? 0)}টা পার্সেলের অবস্থা হালনাগাদ হয়েছে` });
      router.refresh();
    });
  const no = (id: number) => pending.find((d) => d.saleId === id)?.no ?? `#${id}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-bold">কুরিয়ার (Steadfast)</h1>
        {balance && <span className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm">Steadfast ব্যালান্স: <b className="tabular-nums">{balance.amount !== undefined ? tk(balance.amount) : "জানা যায়নি"}</b></span>}
        {ready && keys && (
          <button type="button" onClick={refresh} disabled={busy} className="btn-outline">
            {busy ? "হচ্ছে…" : "সব অবস্থা হালনাগাদ"}
          </button>
        )}
      </div>
      {!ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">চালু করতে Neon-এর SQL Editor-এ steadfast.sql চালান।</p>}
      {!keys && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Steadfast-এর চাবি বসানো হয়নি। Vercel → Settings → Environment Variables-এ <code>STEADFAST_API_KEY</code> আর <code>STEADFAST_SECRET_KEY</code> বসিয়ে Redeploy করুন। চাবি কাউকে পাঠাবেন না।
        </p>
      )}
      {balance?.error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{balance.error}</p>}
      {msg && (
        <div role="status" className={`rounded-xl border p-3 text-sm ${msg.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-900"}`}>
          <p className="font-medium">{msg.t}</p>
          {msg.list?.map((x) => (
            <p key={x.saleId}>
              <Link href={`/sales/${x.saleId}`} className="underline">{no(x.saleId)}</Link>: {x.text}
            </p>
          ))}
        </div>
      )}
      <FlowStrip f={flow} active={tab} onTab={(t) => show(t as Tab)} />

      {tab === "pending" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="mr-auto text-sm text-gray-700">{flag ? "📦 \"কুরিয়ারে যাবে\" চিহ্ন দেওয়া বিল" : "ঠিকানা আছে এমন বিল"}, শেষ {bn(days)} দিনের। COD = বিলের বাকি টাকা। নাম, ঠিকানা বা COD বদলাতে বিল নম্বরে চাপ দিন।</p>
            <select value={days} onChange={(e) => router.push(`/courier?tab=pending&days=${e.target.value}`)} className="input w-auto" aria-label="কত দিনের">
              <option value={7}>শেষ ৭ দিন</option>
              <option value={30}>শেষ ৩০ দিন</option>
              <option value={90}>শেষ ৯০ দিন</option>
            </select>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-10">
                    {canBook && okRows.length > 0 && <input type="checkbox" aria-label="সব বাছুন" checked={okRows.every((d) => pick.has(d.saleId))} onChange={(e) => setPick(new Set(e.target.checked ? okRows.map((d) => d.saleId) : []))} className="h-5 w-5" />}
                  </th>
                  <th>বিল</th>
                  <th>প্রাপক</th>
                  <th>ঠিকানা</th>
                  <th className="text-right">COD</th>
                </tr>
              </thead>
              <tbody>
                {!pending.length && <tr><td colSpan={5} className="py-8 text-center text-gray-600">পাঠানোর মতো কোনো বিল নেই</td></tr>}
                {pending.map((d) => {
                  const why = !d.name.trim() ? "নাম নেই" : !d.phoneOk ? "মোবাইল নম্বর ঠিক নেই" : d.address.trim().length < 10 ? "ঠিকানা অসম্পূর্ণ" : "";
                  return (
                    <tr key={d.saleId} data-pend={d.saleId}>
                      <td>{canBook && <input type="checkbox" disabled={Boolean(why)} aria-label={`${d.no} বাছুন`} checked={pick.has(d.saleId)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(d.saleId); else s.delete(d.saleId); setPick(s); }} className="h-5 w-5" />}</td>
                      <td className="whitespace-nowrap"><Link href={`/sales/${d.saleId}`} className="font-medium text-brand hover:underline">{d.no}</Link><div className="text-sm text-gray-600">{day(d.date)}</div></td>
                      <td className="min-w-36"><div className="font-medium">{d.name || "—"}</div><div className={`text-sm ${d.phoneOk ? "text-gray-600" : "text-red-700"}`}>{d.phone || "মোবাইল নেই"}</div>{why && <Link href={`/sales/${d.saleId}?courier=1#courier`} className="text-sm text-red-700 underline">{why}, এখানে চাপ দিয়ে লিখুন</Link>}</td>
                      <td className="max-w-80 min-w-48 text-sm text-gray-700">{d.address}<div className="truncate text-gray-500" title={d.items}>{d.items}</div></td>
                      <td className="text-right whitespace-nowrap">
                        <div className="font-semibold tabular-nums">{tk(d.cod)}</div>
                        {flag && canBook && (
                          <button type="button" disabled={busy} onClick={() => unflag(d.saleId, d.no)} className="mt-1 text-sm text-gray-600 underline hover:text-red-700">
                            কুরিয়ারে যাবে না
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canBook && ready && keys && (
            <div className="sticky bottom-3 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-lg">
              <span className="text-sm">বাছা হয়েছে {bn(pick.size)}টা, COD {tk(pending.filter((d) => pick.has(d.saleId)).reduce((a, d) => a + d.cod, 0))}</span>
              <button type="button" onClick={send} disabled={busy || !pick.size} className="btn-primary px-5 py-2.5 disabled:opacity-50">
                {busy ? "পাঠানো হচ্ছে…" : "Steadfast-এ পাঠান"}
              </button>
            </div>
          )}
        </div>
      )}

      {tab !== "pending" && (
        <div className="card overflow-x-auto p-0">
          <table className="data-table">
            <thead>
              <tr><th>বিল</th><th>প্রাপক</th><th>ট্র্যাকিং</th><th>অবস্থা</th><th className="text-right">COD</th></tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} data-parcel={p.id}>
                  <td className="whitespace-nowrap"><Link href={`/sales/${p.sale_id}`} className="font-medium text-brand hover:underline">{p.invoice}</Link><div className="text-sm text-gray-600">{day(p.created_at)}{p.by && `, ${p.by}`}</div></td>
                  <td className="min-w-36"><div className="font-medium">{p.recipient_name}</div><div className="text-sm text-gray-600">{p.recipient_phone}</div></td>
                  <td className="whitespace-nowrap">{p.tracking_code ? <a href={trackUrl(p.tracking_code)} target="_blank" rel="noreferrer" className="font-mono text-brand hover:underline">{p.tracking_code}</a> : "—"}</td>
                  <td className="min-w-40"><span className={`rounded-md px-2 py-0.5 text-sm ${GROUP_COLOR[p.group]}`}>{statusBn(p.status)}</span>{p.message && <div className="mt-1 text-sm text-gray-700">{p.message}</div>}{p.status_at && <div className="text-xs text-gray-500">{day(p.status_at)}</div>}</td>
                  <td className="text-right font-semibold whitespace-nowrap tabular-nums">{tk(Number(p.cod_amount))}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="py-8 text-center text-gray-600">{hidden ? "এই মাসে কিছু নেই" : "কিছু নেই"}</td></tr>}
            </tbody>
          </table>
          {hidden > 0 && (
            <button type="button" onClick={() => setOld(true)} className="w-full border-t border-gray-200 px-3 py-3 text-sm text-brand hover:bg-gray-50">
              আগের মাসগুলোর আরও {bn(hidden)}টা দেখুন
            </button>
          )}
        </div>
      )}
    </div>
  );
}
