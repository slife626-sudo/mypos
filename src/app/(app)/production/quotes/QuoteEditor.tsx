"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { formas, money, num } from "@/lib/production-calc";
import { BASIS, DEFAULT_LINES, ROUNDS, TYPES, autoSpec, fitLines, newGeo, startLines, STEP_BN, applyRate, costAt, lineCost, newLine, otherQtys, qn, qtNo, quoteCalc, rateAt, ratesFor, type QBase, type QBasis, type QGeo, type QLane, type QLine, type QOpts, type QRate, type QShape, type QStep, type QType } from "@/lib/quote-calc";
import { BookSearch } from "../BookSearch";
import { addRate, rememberRates } from "../rates/actions";
import { EasyPanel } from "./EasyPanel";
import { RateName } from "./RateName";
import { acceptQuote, deleteRateSet, bookFacts, loadQuoteStart, saveQuote, saveRateSet, setQuoteStatus, type BookFacts, type QuoteInput } from "./actions";

type Lists = { sets: { id: number; name: string; shape: QShape; formaPages: number; lines: QLine[] }[]; quotes: { id: number; title: string; qty: number }[]; orders: { id: number; title: string; qty: number }[]; customers: SelOpt[]; phones: Record<string, string>; company: string; rates: QRate[] | null };
const seg = (on: boolean) => `min-h-11 flex-1 rounded-lg border px-3 py-2 text-center font-medium ${on ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`;
/** মাপ, পৃষ্ঠা বা কাগজ বদলালে শিটের হিসাব আবার বসানো */
const fit = (o: QuoteInput): QuoteInput => ({ ...o, lines: fitLines(o.lines, o.opts.geo, qn(o.pages) || 0, qn(o.formaPages) || 16) });
const tk = (n: number) => money(n, n < 10 ? 2 : Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2);

/** ক্যালকুলেটরের মতো: যা বদলাবেন, সাথে সাথে খরচ, দর ও লাভ বদলায় */
export function QuoteEditor({ init, lists, can, status = "open", orderId = null, startKey, facts = null }: { facts?: BookFacts | null; init: QuoteInput; lists: Lists; can: { work: boolean; receive: boolean }; status?: "open" | "accepted" | "lost"; orderId?: number | null; startKey: string }) {
  const router = useRouter();
  const [f, setF] = useState(init);
  const [saved, setSaved] = useState(init.id ? JSON.stringify(init) : "");
  const [start, setStart] = useState(startKey);
  const [setName, setSetName] = useState(lists.sets.find((s) => `set:${s.id}` === startKey)?.name ?? "");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [sure, setSure] = useState<"" | "accept" | "delete">("");
  const [busy, go] = useTransition();
  const [added, setAdded] = useState<QRate[]>([]);
  const [fresh, setFresh] = useState<QRate[] | null>(null);
  const rates = useMemo(() => {
    const l = fresh ?? lists.rates ?? [];
    return [...l, ...added.filter((a) => !l.some((r) => r.id === a.id))];
  }, [fresh, lists.rates, added]);
  const [plates, setPlates] = useState<string[]>(facts?.plates ?? []);
  const [month, setMonth] = useState(facts?.month ?? 0);
  const [due, setDue] = useState("");
  const geo = f.opts.geo ?? null;
  // মাপ ছাড়া পুরোনো হিসাব আগের মতো বিস্তারিত ভাবেই খোলে
  const [easy, setEasy] = useState(Boolean(init.opts.geo));
  const [custom, setCustom] = useState(false);
  const kept = useRef<Partial<Record<string, { lines: QLine[]; geo: QGeo | null }>>>({});
  const locked = status === "accepted";
  const own = f.kind === "own", flat = f.shape === "flat";
  const up = <K extends keyof QuoteInput>(k: K, v: QuoteInput[K]) => setF((o) => ({ ...o, [k]: v }));
  const opt = <K extends keyof QOpts>(k: K, v: QOpts[K]) => setF((o) => ({ ...o, opts: { ...o.opts, [k]: v } }));
  const line = (i: number, p: Partial<QLine>) => setF((o) => ({ ...o, lines: o.lines.map((l, n) => (n === i ? { ...l, ...p } : l)) }));
  const dirty = JSON.stringify(f) !== saved;

  const qty = qn(f.qty), pages = qn(f.pages) || 0, fp = qn(f.formaPages) || 16;
  const okQty = Number.isInteger(qty) && qty > 0 && qty <= 10_000_000;
  const base: QBase = { shape: f.shape, qty: okQty ? qty : 1, pages, formaPages: fp, lines: f.lines, opts: f.opts };
  // প্যাকেজ: নাম দিয়ে রাখা বাছাইগুলো এই মাপ, পৃষ্ঠা ও কপিতে কত পড়ে
  const packs = lists.sets.filter((s) => s.shape === f.shape).slice(0, 6).map((s) => {
    const noPlate = f.lines.some((l) => l.step === "plate") && !f.lines.some((l) => l.step === "plate" && l.on);
    const lines = fitLines(s.lines.map((l) => (l.step === "plate" && noPlate ? { ...l, on: false } : l)), geo, pages, fp);
    return { id: s.id, name: s.name, lines, unit: own ? costAt({ ...base, lines }, base.qty) / base.qty : rateAt({ ...base, lines }, base.qty), sub: lines.filter((l) => l.on && (l.step === "bind" || (l.step === "work" && l.lane === "cover"))).map((l) => l.name).join(", ") };
  });
  const c = useMemo(() => quoteCalc(base), [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const fm = formas(pages, fp);
  const lanes: [QLane, string][] = flat ? [["inner", "ছাপার কাজ"], ["final", "শেষ ধাপ ও অন্যান্য"]] : [["inner", "বইয়ের ভিতর"], ["cover", "কভার"], ["final", "বাঁধাই ও অন্যান্য"]];
  const blank = f.lines.filter((l) => l.on && (f.shape === "book" || l.lane !== "cover") && !qn(l.rate));
  const needForma = !flat && !fm && f.lines.some((l) => l.on && (l.basis === "forma" || l.basis === "formak" || (l.basis === "ream" && !qn(l.per))));

  const run = (fn: () => Promise<void>) => {
    setErr("");
    setMsg("");
    go(async () => {
      try {
        await fn();
      } catch {
        setErr("কাজটা হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
      }
    });
  };
  const remember = (i: number) =>
    run(async () => {
      const l = f.lines[i];
      const r = await addRate({ name: l.name, step: l.step, place: flat || l.lane === "final" ? "any" : (l.lane as "inner" | "cover"), basis: l.basis, rate: l.rate, per: l.per, waste: l.waste, sheet: l.sheet ?? "23x36" });
      if (!r.ok) return setErr(r.error);
      setAdded((a) => [...a, r.rate]);
      line(i, { rid: r.rate.id });
      setMsg(`"${r.rate.name}" দরের তালিকায় রাখা হয়েছে`);
    });
  const save = () =>
    run(async () => {
      const r = await saveQuote(f);
      if (!r.ok) return setErr(r.error);
      const next = { ...f, id: r.id };
      setF(next);
      setSaved(JSON.stringify(next));
      setMsg("সেভ হয়েছে");
      if (!f.id) router.replace(`/production/quotes/${r.id}`);
      else router.refresh();
    });
  const begin = (key: string) => {
    setStart(key);
    if (!key) return;
    run(async () => {
      const s = await loadQuoteStart(key);
      if (!s) return setErr("তালিকাটি আর নেই");
      // দরের তালিকা নিলে মাপ যেটা বাছা আছে সেটাই থাকে; আগের হিসাব নিলে তার মাপ
      const g = key.startsWith("set:") ? (geo && TYPES[geo.type].shape === s.shape ? geo : newGeo(s.shape === "book" ? "book" : "cal")) : (s.geo ?? null);
      setEasy(Boolean(g));
      setF((o) => fit({
        ...o, shape: s.shape, formaPages: String(s.formaPages), lines: s.lines, qty: s.qty && key.startsWith("set:") === false ? String(s.qty) : o.qty, pages: s.pages ? String(s.pages) : o.pages,
        title: o.title || (o.kind === "client" ? s.title : ""), spec: o.spec || s.spec, opts: { ...o.opts, markup: o.opts.markup || s.markup, final: "", geo: g },
      }));
      if (s.changed) setMsg(`${num(s.changed)}টা লাইনে দরের তালিকায়র এখনকার দর বসেছে`);
      setSetName(key.startsWith("set:") ? (lists.sets.find((x) => `set:${x.id}` === key)?.name ?? "") : "");
    });
  };
  const kindNow: QType | "other" = geo?.type ?? (flat ? "other" : "book");
  const toType = (t: QType | "other") => {
    if (t === kindNow) return;
    // ধরন বদলালে আগেরটার লাইনগুলো মনে রাখা হয়, ফিরে এলে আবার পাওয়া যায়
    kept.current[kindNow] = { lines: f.lines, geo };
    const s: QShape = t === "other" ? "flat" : TYPES[t].shape;
    const old = kept.current[t];
    const g = old ? old.geo : t === "other" ? null : newGeo(t);
    setF((o) => fit({ ...o, shape: s, lines: old?.lines ?? (t === "other" ? DEFAULT_LINES.flat : startLines(t, rates)), opts: { ...o.opts, geo: g } }));
    setEasy(Boolean(g));
    setCustom(false);
    setSetName("");
    setStart("");
  };
  const toGeo = (p: Partial<QGeo>) => setF((o) => (o.opts.geo ? fit({ ...o, opts: { ...o.opts, geo: { ...o.opts.geo, ...p } } }) : o));
  const setLines = (fn: (l: QLine[]) => QLine[]) => setF((o) => fit({ ...o, lines: fn(o.lines) }));
  const toBook = (b: { id: number; name: string; pages: number | null }) => {
    setF((o) => fit({ ...o, itemId: b.id, title: b.name, pages: b.pages ? String(b.pages) : o.pages }));
    bookFacts(b.id).then((x) => {
      const l = x.plates;
      setPlates(l);
      setMonth(x.month);
      setF((o) => ({ ...o, opts: { ...o.opts, mrp: o.opts.mrp || (x.price ? String(x.price) : ""), disc: o.opts.disc || (x.disc ? String(x.disc) : "") } }));
      if (l.length) setLines((all) => all.map((y) => (y.step === "plate" && l.includes(y.lane) ? { ...y, on: false } : y)));
    }).catch(() => setPlates([]));
  };
  const keep = () =>
    run(async () => {
      const r = await rememberRates({ lines: f.lines.filter((l) => !flat || l.lane !== "cover"), flat });
      if (!r.ok) return setErr(r.error);
      setFresh(r.rates);
      setF((o) => ({ ...o, lines: o.lines.map((l) => { const x = l.on && !l.rid ? r.rates.find((y) => y.step === l.step && y.name === l.name && (flat || l.lane === "final" || y.place === "any" || y.place === l.lane)) : undefined; return x ? { ...l, rid: x.id } : l; }) }));
      setMsg(`${num(r.count ?? 0)}টা দর তালিকায় রাখা হয়েছে`);
    });

  const custName = f.customerId ? (lists.customers.find((x) => Number(x.id) === f.customerId)?.name.replace(/ \([^)]*\)$/, "") ?? "") : f.customerName;
  const phone = f.customerId ? (lists.phones[String(f.customerId)] ?? "") : f.customerPhone;
  const qs = okQty ? otherQtys(base) : [];
  const priceFor = (n: number) => (n === qty ? { unit: c.unitPrice, total: c.price } : { unit: rateAt(base, n), total: Math.round(rateAt(base, n) * n * 100) / 100 });
  const text = [
    `*${lists.company}*`, `কোটেশন ${f.id ? qtNo(f.id) : ""}`, "", custName && `প্রিয় ${custName},`, `*${f.title}*`, f.spec, geo && !/মাপ/.test(f.spec) && qn(geo.w) > 0 && qn(geo.h) > 0 ? `মাপ: ${geo.w} × ${geo.h} ইঞ্চি` : "", !flat && pages ? `পৃষ্ঠা: ${pages}` : "", "",
    ...(f.opts.showOthers ? qs.map((n) => `${num(n)} কপি: প্রতি কপি ${tk(priceFor(n).unit)}, মোট ${tk(priceFor(n).total)}`) : [`পরিমাণ: ${num(qty || 0)} কপি`, `প্রতি কপি: ${tk(c.unitPrice)}`, `*মোট: ${tk(c.price)}*`]),
    "", qn(f.opts.validDays) ? `দর ${qn(f.opts.validDays)} দিন পর্যন্ত বহাল থাকবে।` : "", f.note,
  ].filter((x, i, a) => typeof x === "string" && (x !== "" || (i > 0 && a[i - 1] !== ""))).join("\n").trim();

  const roy = ((qn(f.opts.mrp) || 0) * Math.min(100, qn(f.opts.roy) || 0)) / 100;
  const net = Math.max(0, (qn(f.opts.mrp) || 0) * (1 - Math.min(100, qn(f.opts.disc) || 0) / 100) - roy);
  const even = net > 0 ? Math.ceil(c.cost / net) : 0;

  const sizeKey = geo ? (TYPES[geo.type].sizes.some(([w, h]) => w === geo.w && h === geo.h) ? `${geo.w}x${geo.h}` : geo.w || geo.h ? "x" : "") : "";
  const keepSet = (
            <div className="flex flex-wrap items-end gap-2 rounded-lg bg-gray-50 p-3">
              <label className="min-w-48 flex-1"><span className="label">এখনকার বাছাইয়ের নাম</span><input value={setName} maxLength={80} onChange={(e) => setSetName(e.target.value)} className="input" placeholder={flat ? "যেমন: বড় ক্যালেন্ডার" : "যেমন: প্রিমিয়াম"} aria-label="প্যাকেজের নাম" /></label>
              <button type="button" disabled={busy || !setName.trim()} className="btn-outline py-2" onClick={() => run(async () => { const r = await saveRateSet({ name: setName, shape: f.shape, formaPages: f.formaPages, lines: f.lines }); if (!r.ok) return setErr(r.error); setMsg(`"${setName.trim()}" প্যাকেজ রাখা হয়েছে`); setStart(`set:${r.id}`); router.refresh(); })}>{lists.sets.some((s) => s.name === setName.trim()) ? "প্যাকেজ আপডেট" : "প্যাকেজ রাখুন"}</button>
              {start.startsWith("set:") && lists.sets.some((s) => s.name === setName.trim()) && <button type="button" disabled={busy} className="py-2 text-sm text-red-700 hover:underline" onClick={() => run(async () => { await deleteRateSet(Number(start.slice(4))); setStart(""); setSetName(""); setMsg("প্যাকেজ মোছা হয়েছে"); router.refresh(); })}>প্যাকেজটা মুছুন</button>}
            </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-xl font-bold">{f.id ? `খরচের হিসাব ${qtNo(f.id)}` : "নতুন খরচের হিসাব"}</h1>
          {locked && <p className="text-sm text-green-800">কাজ শুরু হয়েছে{orderId && <>: <Link href={`/production/${orderId}`} className="font-semibold underline">অর্ডার দেখুন</Link></>}। এই হিসাব আর বদলানো যাবে না।</p>}
          {status === "lost" && <p className="text-sm text-gray-600">কাজটা হয়নি বলে লেখা আছে</p>}
        </div>
        {f.id && <Link href={`/production/quotes/new?from=quote:${f.id}`} className="btn-outline">এটা থেকে নতুন হিসাব</Link>}
        {lists.rates && <Link href="/production/rates" target="_blank" className="btn-outline">দরের তালিকা</Link>}
        <Link href="/production/quotes" className="btn-outline">সব হিসাব</Link>
      </div>

      {/* ছোট পর্দায়: দর বদলানোর সময় ফলাফল চোখের সামনে */}
      <div aria-hidden="true" className="sticky top-14 z-20 flex items-center justify-between gap-3 rounded-lg bg-[#0b2350] px-3 py-2 text-sm text-white shadow tabular-nums xl:hidden">
        <span>প্রতি কপি <b className="text-base">{okQty ? money(c.unitCost, 2) : "—"}</b></span>
        {own ? <span>মোট খরচ <b>{money(c.cost)}</b></span> : <span>{c.profit < 0 ? "ক্ষতি" : "লাভ"} <b>{money(Math.abs(c.profit))}</b></span>}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <fieldset disabled={locked} className="min-w-0 space-y-4">
          <div className="card space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div role="group" aria-label="কার কাজ" className="flex gap-2">
                <button type="button" aria-pressed={!own} onClick={() => up("kind", "client")} className={seg(!own)}>ক্লায়েন্টের কাজ</button>
                <button type="button" aria-pressed={own} onClick={() => { toType("book"); up("kind", "own"); }} className={seg(own)}>নিজের বই</button>
              </div>
            </div>
            {!own && (
              <div role="group" aria-label="কী ছাপবেন" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(["book", "cal", "leaf", "other"] as const).map((t) => <button key={t} type="button" aria-pressed={kindNow === t} onClick={() => toType(t)} className={seg(kindNow === t)}>{t === "other" ? "ব্যাগ ও অন্য কিছু" : TYPES[t].name}</button>)}
              </div>
            )}
            {own ? (
              <div>
                <label className="label" htmlFor="qbook">কোন বই</label>
                {f.itemId || f.title ? (
                  <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"><b className="flex-1">{f.title}</b><button type="button" className="btn-outline" onClick={() => { setPlates([]); setF((o) => fit({ ...o, itemId: null, title: "", lines: plates.length ? o.lines.map((l) => (l.step === "plate" ? { ...l, on: true } : l)) : o.lines })); }}>বদলান</button></div>
                ) : (
                  <>
                    <BookSearch id="qbook" onPick={toBook} />
                    <p className="mt-1 text-xs text-gray-600">বইটা এখনো আইটেমে না থাকলে নিচে শুধু নাম লিখে হিসাব করতে পারেন।</p>
                    <input aria-label="বইয়ের নাম" className="input mt-1" placeholder="নতুন বইয়ের নাম লিখে Enter দিন" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); up("title", e.currentTarget.value.trim()); } }} onBlur={(e) => e.target.value.trim() && up("title", e.target.value.trim())} />
                  </>
                )}
              </div>
            ) : (
              <>
                <label className="block"><span className="label">কাজের নাম</span><input name="title" value={f.title} maxLength={200} onChange={(e) => up("title", e.target.value)} className="input" placeholder={flat ? "যেমন: দেয়াল ক্যালেন্ডার ২০২৭" : "যেমন: বইয়ের নাম"} /></label>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div><span className="label">ক্লায়েন্ট (তালিকা থেকে)</span><SearchSelect name="customerId" placeholder="নাম বা মোবাইল লিখুন" options={lists.customers} value={f.customerId ? String(f.customerId) : ""} onChange={(v) => up("customerId", Number(v) || null)} typeToSearch /></div>
                  {!f.customerId && <label><span className="label">অথবা নতুন নাম</span><input name="cname" value={f.customerName} maxLength={200} onChange={(e) => up("customerName", e.target.value)} className="input" /></label>}
                  {!f.customerId && <label><span className="label">মোবাইল</span><input name="cphone" inputMode="tel" value={f.customerPhone} maxLength={50} onChange={(e) => up("customerPhone", e.target.value)} className="input" /></label>}
                </div>
              </>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {geo && (
                <label className="col-span-2">
                  <span className="label">মাপ (ইঞ্চি)</span>
                  <select name="size" value={custom ? "x" : sizeKey} onChange={(e) => { const v = e.target.value; setCustom(v === "x"); if (v !== "x" && v) { const [w, h] = v.split("x"); toGeo({ w, h }); } }} className="input">
                    {!sizeKey && !custom && <option value="">মাপ বাছুন</option>}
                    {TYPES[geo.type].sizes.map(([w, h, t]) => <option key={`${w}x${h}`} value={`${w}x${h}`}>{w} × {h} ({t})</option>)}
                    <option value="x">অন্য মাপ লিখব</option>
                  </select>
                </label>
              )}
              {geo && (custom || sizeKey === "x") && <label><span className="label">চওড়া</span><input name="gw" inputMode="decimal" value={geo.w} onChange={(e) => toGeo({ w: e.target.value })} className="input" /></label>}
              {geo && (custom || sizeKey === "x") && <label><span className="label">উঁচু</span><input name="gh" inputMode="decimal" value={geo.h} onChange={(e) => toGeo({ h: e.target.value })} className="input" /></label>}
              {!flat && <label><span className="label">মোট পৃষ্ঠা</span><input name="pages" inputMode="numeric" value={f.pages} onChange={(e) => setF((o) => fit({ ...o, pages: e.target.value }))} className="input text-lg font-semibold" /></label>}
              {geo?.type === "cal" && <label><span className="label">কয় পাতা</span><input name="leaves" inputMode="numeric" value={geo.leaves || ""} onChange={(e) => toGeo({ leaves: Math.min(100, Math.floor(qn(e.target.value) || 0)) })} className="input text-lg font-semibold" /></label>}
              {geo?.type === "leaf" && <label><span className="label">ছাপা</span><select name="sides" value={geo.sides} onChange={(e) => toGeo({ sides: Number(e.target.value) })} className="input"><option value={1}>এক পিঠে</option><option value={2}>দুই পিঠে</option></select></label>}
              <label><span className="label">কত কপি</span><input name="qty" inputMode="numeric" value={f.qty} onChange={(e) => up("qty", e.target.value)} className="input text-lg font-semibold" /></label>
            </div>
            {easy && geo && <div role="group" aria-label="কপি বাছুন" className="flex flex-wrap gap-1.5">{TYPES[geo.type].qty.map((q) => <button key={q} type="button" aria-pressed={qty === q} onClick={() => up("qty", String(q))} className={`min-h-9 rounded-full border px-3 py-1 text-sm tabular-nums ${qty === q ? "border-[#0b2350] bg-[#0b2350] text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}>{num(q)} কপি</button>)}</div>}
            {!flat && fm > 0 && <p className="text-sm text-gray-700">{num(fm)} ফর্মা</p>}
            <details className="rounded-lg border border-gray-200 px-3 py-2" open={!easy || undefined}>
              <summary className="cursor-pointer py-1 font-medium">আরও অপশন <span className="text-sm font-normal text-gray-600">(বিবরণ, তারিখ, আগের কাজ থেকে আনা)</span></summary>
              <div className="space-y-3 pt-2 pb-1">
            <label className="block">
              <span className="label">আগের কিছু থেকে শুরু</span>
              <select value={start} onChange={(e) => begin(e.target.value)} className="input">
                <option value="">নিজে লিখব</option>
                {lists.sets.length > 0 && <optgroup label="আমার প্যাকেজ">{lists.sets.map((s) => <option key={s.id} value={`set:${s.id}`}>{s.name}</option>)}</optgroup>}
                {lists.orders.length > 0 && <optgroup label="আগের কাজের আসল খরচ">{lists.orders.map((s) => <option key={s.id} value={`order:${s.id}`}>{s.title}, {num(s.qty)} কপি</option>)}</optgroup>}
                {lists.quotes.length > 0 && <optgroup label="আগের হিসাব">{lists.quotes.filter((s) => s.id !== f.id).map((s) => <option key={s.id} value={`quote:${s.id}`}>{qtNo(s.id)} {s.title}, {num(s.qty)} কপি</option>)}</optgroup>}
              </select>
            </label>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {!flat && <label><span className="label">এক ফর্মায় পৃষ্ঠা</span><input name="formaPages" inputMode="numeric" value={f.formaPages} onChange={(e) => setF((o) => fit({ ...o, formaPages: e.target.value }))} className="input" /></label>}
                  <label><span className="label">তারিখ</span><input type="date" value={f.date} onChange={(e) => up("date", e.target.value)} className="input" /></label>
                </div>
                <div>
                  <label className="block"><span className="label">বিবরণ {own ? "" : "(ক্লায়েন্ট দেখবেন)"}</span><textarea name="spec" rows={3} value={f.spec} maxLength={2000} onChange={(e) => up("spec", e.target.value)} className="input" placeholder="সাইজ, কাগজ, কত রঙ, কী বাঁধাই" /></label>
                  {geo && <button type="button" onClick={() => up("spec", autoSpec(f.lines, geo))} className="mt-1 py-1 text-sm font-medium text-brand underline">যা বেছেছি তা থেকে লিখে দিন</button>}
                </div>
              </div>
            </details>
          </div>

          {!(flat && !geo) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-700">{easy ? "শুধু বেছে নিন, হিসাব নিজে হবে।" : "প্রতিটা খরচ নিজে সাজান।"}</p>
              <button type="button" className="text-sm font-medium text-brand underline" onClick={() => { if (!easy && !geo) opt("geo", { ...newGeo("book"), w: "", h: "" }); setEasy(!easy); }}>{easy ? "প্রতিটা খরচ নিজে সাজাব" : "সহজ ভাবে দেখুন"}</button>
            </div>
          )}
          {easy && geo && needForma && <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">মোট পৃষ্ঠা লিখুন, তাহলে কাগজ, প্লেট ও ছাপার খরচ আসবে।</p>}
          {easy && geo && <EasyPanel base={base} geo={geo} rates={rates} set={setLines} plates={plates} canKeep={Boolean(lists.rates)} onKeep={keep} busy={busy} locked={locked} />}
          {easy && geo && (
            <div className="card space-y-3">
              <div><h2 className="font-bold">প্যাকেজ</h2><p className="text-sm text-gray-600">যে বাছাইগুলো বারবার লাগে (যেমন সাশ্রয়ী, সুন্দর, প্রিমিয়াম), নাম দিয়ে রাখুন। যেকোনো কাজে পাশাপাশি দর দেখা যাবে।</p></div>
              {packs.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {packs.map((p) => {
                    const on = JSON.stringify(p.lines.filter((l) => l.on).map((l) => [l.name, l.rate])) === JSON.stringify(f.lines.filter((l) => l.on).map((l) => [l.name, l.rate]));
                    return <button key={p.id} type="button" data-pack={p.name} aria-pressed={on} onClick={() => { setLines(() => p.lines); setSetName(p.name); setStart(`set:${p.id}`); }} className={`rounded-lg border p-3 text-left ${on ? "border-orange-500 ring-2 ring-orange-500" : "border-gray-300 hover:border-gray-500"}`}><b className="block">{p.name}</b><span className="block text-xs text-gray-600">{p.sub}</span><strong className="mt-1 block text-xl tabular-nums">{okQty ? tk(p.unit) : "—"}</strong><span className="text-xs text-gray-600">{own ? "প্রতি কপি খরচ" : "প্রতি কপি দর"}</span></button>;
                  })}
                </div>
              )}
              {keepSet}
            </div>
          )}
          {!(easy && geo) && <div className="card space-y-5">
            {needForma && <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">মোট পৃষ্ঠা লিখুন, নাহলে ফর্মা ধরে যেসব খরচ সেগুলো শূন্য আসবে।</p>}
            {lanes.map(([k, t]) => (
              <section key={k}>
                <div className="flex items-baseline justify-between gap-3 border-b border-gray-200 pb-1.5">
                  <h2 className="font-bold">{t}</h2>
                  <span className="text-sm font-semibold tabular-nums">{money(f.lines.filter((l) => l.lane === k).reduce((a, l) => a + lineCost(l, base.qty, fm).amount, 0))}</span>
                </div>
                {f.lines.map((l, i) => {
                  if (l.lane !== k) return null;
                  const x = lineCost(l, base.qty, fm);
                  const item = l.rid ? rates.find((r) => r.id === l.rid) : undefined;
                  const stale = item && qn(item.rate) > 0 && (qn(item.rate) !== qn(l.rate) || item.basis !== l.basis);
                  return (
                    <div key={i} data-line={l.name} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 border-b border-gray-100 py-2 sm:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1.2fr)_110px_110px_auto] ${l.on ? "" : "opacity-60"}`}>
                      <input type="checkbox" checked={l.on} onChange={(e) => line(i, { on: e.target.checked })} className="h-5 w-5" aria-label={`${l.name || "লাইন"} ধরুন`} />
                      <RateName l={l} list={ratesFor(l, rates, f.shape)} onPick={(r) => setF((o) => ({ ...o, lines: o.lines.map((y, n) => (n === i ? applyRate(y, r) : y)) }))} onName={(s) => line(i, { name: s, rid: undefined })} onAdd={lists.rates && !locked && qn(l.rate) > 0 ? () => remember(i) : null} />
                      <button type="button" onClick={() => setF((o) => ({ ...o, lines: o.lines.filter((_, n) => n !== i) }))} aria-label={`${l.name} মুছুন`} className="grid h-10 w-9 place-items-center rounded text-xl text-gray-500 hover:bg-red-50 hover:text-red-700 sm:order-1">×</button>
                      <span className="sm:hidden" />
                      <select value={l.basis} onChange={(e) => line(i, { basis: e.target.value as QBasis })} className="input col-span-2 sm:col-span-1" aria-label={`${l.name} হিসাব কীভাবে`}>
                        {(Object.keys(BASIS) as QBasis[]).filter((b) => !flat || (b !== "forma" && b !== "formak")).map((b) => <option key={b} value={b}>{BASIS[b]}</option>)}
                      </select>
                      <span className="sm:hidden" />
                      <input inputMode="decimal" value={l.rate} onChange={(e) => line(i, { rate: e.target.value })} className={`input text-right tabular-nums ${l.on && !qn(l.rate) ? "border-amber-400" : ""}`} placeholder={l.basis === "ream" ? "রিমের দাম" : "দর"} aria-label={`${l.name} দর`} />
                      <span className="text-right font-medium whitespace-nowrap tabular-nums">{l.on ? money(x.amount) : "বাদ"}</span>
                      {l.basis === "ream" && l.on && (
                        <div className="col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 pl-7 text-sm text-gray-700 sm:order-2 sm:col-span-6">
                          <label className="flex items-center gap-1.5">এক শিটে <input inputMode="decimal" value={l.per} onChange={(e) => line(i, { per: e.target.value })} className="input w-16 py-1 text-center" placeholder={!flat && k === "inner" ? "ফর্মা" : "1"} aria-label={`${l.name} এক শিটে কয়টা`} /> টা</label>
                          <label className="flex items-center gap-1.5">নষ্ট ধরুন <input inputMode="decimal" value={l.waste} onChange={(e) => line(i, { waste: e.target.value })} className="input w-16 py-1 text-center" placeholder="0" aria-label={`${l.name} নষ্ট শতাংশ`} /> %</label>
                          {x.sheets > 0 && <span className="tabular-nums">{num(x.sheets)} শিট, {num(Math.round((x.sheets / 500) * 100) / 100)} রিম</span>}
                        </div>
                      )}
                      {stale && !locked && l.on && (
                        <p className="col-span-3 pl-7 text-sm text-gray-700 sm:order-2 sm:col-span-6">দরের তালিকায় এখন {money(qn(item.rate), Number.isInteger(qn(item.rate)) ? 0 : 2)} ({BASIS[item.basis]}) <button type="button" onClick={() => setF((o) => ({ ...o, lines: o.lines.map((y, n) => (n === i ? applyRate(y, item) : y)) }))} className="ml-1 font-medium text-brand underline">এই দর নিন</button></p>
                      )}
                    </div>
                  );
                })}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(k === "final" ? (["other"] as QStep[]).concat(f.lines.some((l) => l.step === "bind") ? [] : ["bind"]) : (["work", "plate", "paper", "print"] as QStep[]).filter((s) => s === "work" || !f.lines.some((l) => l.lane === k && l.step === s))).map((s) => (
                    <button key={s} type="button" onClick={() => setF((o) => ({ ...o, lines: [...o.lines, { ...newLine(k), step: s, name: s === "work" || s === "other" ? "" : s === "bind" ? (flat ? "কাটিং ও প্যাকিং" : "বাঁধাই") : STEP_BN[s], basis: s === "paper" ? "ream" : s === "plate" || s === "other" ? "once" : "copy" }] }))} className="rounded-full border border-dashed border-gray-400 px-3 py-1 text-sm hover:border-brand hover:text-brand">+ {STEP_BN[s]}</button>
                  ))}
                </div>
              </section>
            ))}
            <p className="text-xs text-gray-600">"প্রতি হাজারে" দরে ১০০০ কপির কম হলেও পুরো ১০০০-এর দর ধরা হয়।</p>
            {keepSet}
          </div>}
        </fieldset>

        <aside className="space-y-4 xl:sticky xl:top-16">
          <section aria-live="polite" className="rounded-xl bg-[#0b2350] p-4 text-white">
            <p className="text-sm text-blue-100">প্রতি কপি খরচ</p>
            <p id="unitcost" className="text-4xl leading-tight font-bold tabular-nums">{okQty ? money(c.unitCost, 2) : "—"}</p>
            <p className="text-sm text-blue-100">{okQty ? <>{num(qty)} কপিতে মোট {money(c.cost)}</> : "কত কপি, পূর্ণ সংখ্যায় লিখুন"}</p>
            {blank.length > 0 && <p className="mt-2 rounded-lg bg-amber-100 p-2 text-sm text-amber-950">দর লেখা হয়নি: {blank.map((l) => l.name || "নামছাড়া লাইন").join(", ")}</p>}
          </section>

          {own ? (
            <section className="card space-y-3 p-4">
              <h2 className="font-bold">বইয়ের দাম কত রাখবেন</h2>
              <div className="grid grid-cols-2 gap-3">
                <label><span className="label">গায়ের দাম</span><input name="mrp" inputMode="decimal" value={f.opts.mrp} onChange={(e) => opt("mrp", e.target.value)} className="input" /></label>
                <label><span className="label">গড়ে কত % ছাড়ে বেচেন</span><input name="disc" inputMode="decimal" value={f.opts.disc} onChange={(e) => opt("disc", e.target.value)} className="input" /></label>
                <label className="col-span-2"><span className="label">লেখকের সম্মানী (গায়ের দামের %)</span><input name="roy" inputMode="decimal" value={f.opts.roy ?? ""} onChange={(e) => opt("roy", e.target.value)} className="input" placeholder="না থাকলে ফাঁকা" /></label>
              </div>
              {net > 0 && (
                <dl className="space-y-1 text-sm">
                  <div className="flex justify-between"><dt>প্রতি কপিতে হাতে আসে{roy > 0 && <span className="block text-xs text-gray-600">সম্মানী {money(roy, 2)} বাদ দিয়ে</span>}</dt><dd className="font-semibold tabular-nums">{money(net, 2)}</dd></div>
                  <div className="flex justify-between"><dt>{net >= c.unitCost ? "প্রতি কপিতে লাভ" : "প্রতি কপিতে ক্ষতি"}</dt><dd className={`font-semibold tabular-nums ${net >= c.unitCost ? "text-green-800" : "text-red-700"}`}>{money(Math.abs(net - c.unitCost), 2)}</dd></div>
                  <div className="flex justify-between"><dt>সব বিক্রি হলে {net * base.qty >= c.cost ? "লাভ" : "ক্ষতি"}</dt><dd className="font-semibold tabular-nums">{money(Math.abs(net * base.qty - c.cost))}</dd></div>
                  <p className="rounded-lg bg-blue-50 p-2.5 text-blue-900">{even <= base.qty ? <>খরচ উঠবে <b>{num(even)} কপি</b> বিক্রি হলে{month >= 1 && <>, এখনকার বিক্রিতে প্রায় <b>{num(Math.round((even / month) * 10) / 10)} মাসে</b></>}।</> : "এই দামে সব কপি বেচলেও খরচ উঠবে না।"}</p>
                </dl>
              )}
            </section>
          ) : (
            <section className="card space-y-3 p-4">
              <fieldset disabled={locked} className="grid grid-cols-2 gap-3">
                <label><span className="label">লাভ রাখবেন (%)</span><input name="markup" inputMode="decimal" value={f.opts.markup} onChange={(e) => setF((o) => ({ ...o, opts: { ...o.opts, markup: e.target.value, final: "" } }))} className="input" placeholder="যেমন 25" /></label>
                <label><span className="label">দর রাউন্ড</span><select value={f.opts.round} onChange={(e) => opt("round", e.target.value)} className="input">{ROUNDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
                <label className="col-span-2"><span className="label">দরাদরি: ক্লায়েন্ট মোট কত দিতে চান</span><input name="final" inputMode="decimal" value={f.opts.final} onChange={(e) => opt("final", e.target.value)} className="input" placeholder="ফাঁকা রাখলে উপরের লাভ ধরে দর" /></label>
              </fieldset>
              {!qn(f.opts.markup) && !qn(f.opts.final) && <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">লাভের হার লেখা হয়নি, তাই খরচের দামই দেখাচ্ছে।</p>}
              <dl className="space-y-1">
                <div className="flex justify-between"><dt>প্রতি কপি দর</dt><dd className="font-semibold tabular-nums">{tk(c.unitPrice)}</dd></div>
                <div className="flex items-baseline justify-between text-xl font-bold"><dt>মোট দাম</dt><dd id="price" className="tabular-nums">{money(c.price)}</dd></div>
                <div id="profit" className={`flex justify-between rounded-lg p-2 font-semibold ${c.profit < 0 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}><dt>{c.profit < 0 ? "ক্ষতি হবে" : "লাভ থাকবে"}</dt><dd className="tabular-nums">{money(Math.abs(c.profit))} ({Math.abs(c.pct).toFixed(1)}%)</dd></div>
              </dl>
            </section>
          )}

          <section className="card space-y-2 p-4">
            <h2 className="font-bold">বেশি ছাপলে কত পড়ে</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-gray-600"><th className="py-1 font-medium">কপি</th><th className="py-1 text-right font-medium">প্রতি কপি খরচ</th>{!own && <th className="py-1 text-right font-medium">দর</th>}<th className="py-1 text-right font-medium">{own ? "মোট খরচ" : "মোট দাম"}</th></tr></thead>
              <tbody className="tabular-nums">
                {qs.map((n) => (
                  <tr key={n} className={`border-t border-gray-100 ${n === qty ? "bg-blue-50 font-semibold" : ""}`}><td className="px-1 py-1.5">{num(n)}</td><td className="text-right">{money(costAt(base, n) / n, 2)}</td>{!own && <td className="text-right">{tk(priceFor(n).unit)}</td>}<td className="px-1 text-right">{money(own ? costAt(base, n) : priceFor(n).total)}</td></tr>
                ))}
              </tbody>
            </table>
            <label className="block"><span className="label">অন্য পরিমাণ দেখতে</span><input value={f.opts.others} disabled={locked} maxLength={120} onChange={(e) => opt("others", e.target.value)} className="input" placeholder="যেমন 500, 2000, 5000" /></label>
            {!own && <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={locked} checked={f.opts.showOthers} onChange={(e) => opt("showOthers", e.target.checked)} className="h-5 w-5" /> কোটেশনেও এই পরিমাণগুলো দেখান</label>}
          </section>

          <section className="card space-y-3 p-4">
            {!own && (
              <fieldset disabled={locked} className="space-y-3">
                <label className="block"><span className="label">দর কত দিন বহাল</span><input inputMode="numeric" value={f.opts.validDays} onChange={(e) => opt("validDays", e.target.value)} className="input" /></label>
                <label className="block"><span className="label">শর্ত বা নোট (ক্লায়েন্ট দেখবেন)</span><textarea rows={2} value={f.note} maxLength={2000} onChange={(e) => up("note", e.target.value)} className="input" placeholder="যেমন: অর্ডারের সাথে ৫০% অগ্রিম" /></label>
              </fieldset>
            )}
            {err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</p>}
            {msg && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">{msg}</p>}
            {!locked && <button type="button" disabled={busy || (!dirty && Boolean(f.id))} onClick={save} className="btn-primary w-full justify-center py-2.5 text-center disabled:opacity-50">{busy ? "অপেক্ষা করুন…" : f.id && !dirty ? "সেভ করা আছে" : "সেভ করুন"}</button>}
            {f.id && dirty && !locked && <p className="text-sm text-gray-700">পাঠানো, প্রিন্ট বা কাজ শুরু করতে আগে সেভ করুন।</p>}
            {f.id && !dirty && (
              <>
                {!own && (
                  <div className="flex flex-wrap gap-2">
                    <WhatsAppButton key={saved} text={text} phones={phone ? [{ label: custName || "ক্লায়েন্ট", phone }] : []} lang="bn" title="কোটেশন পাঠান" images={[{ label: "কোটেশন", url: `/print/quote/${f.id}` }]} fileName={qtNo(f.id)} />
                    <a href={`/print/quote/${f.id}?auto=1`} target="_blank" rel="noopener" className="btn-outline">কোটেশন প্রিন্ট</a>
                  </div>
                )}
                {!locked && can.work && sure !== "accept" && <button type="button" onClick={() => setSure("accept")} className="w-full rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-gray-950 hover:bg-orange-400">{own ? "এই হিসাবে কাজ শুরু করুন" : "ক্লায়েন্ট রাজি, কাজ শুরু করুন"}</button>}
                {sure === "accept" && !locked && (
                  <div className="space-y-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm">
                    <p>{num(qty)} কপির প্রোডাকশন অর্ডার তৈরি হবে{!own && !f.customerId ? `, আর "${f.customerName || "…"}" কাস্টমারের তালিকায় যোগ হবে` : ""}। এরপর এই হিসাব আর বদলানো যাবে না।</p>
                    <label className="block"><span className="label">কবে দিতে হবে</span><input type="date" name="due" value={due} onChange={(e) => setDue(e.target.value)} className="input bg-white" /></label>
                    <div className="flex gap-2"><button type="button" disabled={busy} className="btn-primary" onClick={() => run(async () => { const r = await acceptQuote(f.id!, due); if (!r.ok) { setSure(""); return setErr(r.error); } router.push(`/production/${r.orderId}`); })}>হ্যাঁ, শুরু করুন</button><button type="button" className="btn-outline" onClick={() => setSure("")}>না</button></div>
                  </div>
                )}
                {!locked && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <button type="button" disabled={busy} className="py-1 text-gray-700 underline" onClick={() => run(async () => { await setQuoteStatus(f.id!, status === "lost" ? "open" : "lost"); router.refresh(); })}>{status === "lost" ? "আবার অপেক্ষায় রাখুন" : "কাজটা হয়নি"}</button>
                    {sure === "delete" ? <button type="button" disabled={busy} className="py-1 font-semibold text-red-700 underline" onClick={() => run(async () => { await setQuoteStatus(f.id!, "delete"); router.push("/production/quotes"); })}>নিশ্চিত, মুছে ফেলুন</button> : <button type="button" className="py-1 text-red-700 underline" onClick={() => setSure("delete")}>হিসাবটা মুছুন</button>}
                  </div>
                )}
              </>
            )}
            {!own && f.id && f.customerId && can.receive && <Link href={`/receives/new?party=${f.customerId}`} className="block text-sm text-brand underline">অগ্রিম টাকা পেলে এখানে লিখুন</Link>}
          </section>
        </aside>
      </div>
    </div>
  );
}
