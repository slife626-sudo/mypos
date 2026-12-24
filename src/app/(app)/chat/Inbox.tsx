"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ATT_BN, MAX_TEXT, WINDOW_MS, chatName, type ChatRow, type Feed, type Filter, type Msg, type Panel } from "@/lib/chat-shared";
import type { ItemHit } from "@/lib/item-hit";
import { chatDraft, findCustomers, noteChat, seenChat, sendChat, setChat } from "./actions";

type Data = Exclude<Feed, { same: true }>;
type Wh = { id: number; name: string };
const bn = (n: number) => n.toLocaleString("bn-BD");
const tk = (n: number) => "৳ " + n.toLocaleString("bn-BD", { maximumFractionDigits: 2 });
const TZ = "Asia/Dhaka";
const dayOf = (s: string) => new Date(s).toLocaleDateString("bn-BD", { timeZone: TZ, day: "numeric", month: "long" });
const clock = (s: string) => new Date(s).toLocaleTimeString("bn-BD", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const short = (s: string | null) => (!s ? "" : dayOf(s) === dayOf(new Date().toISOString()) ? clock(s) : dayOf(s));
const FILTERS: [Filter, string][] = [["wait", "উত্তর বাকি"], ["mine", "আমার"], ["all", "সব"], ["done", "শেষ"]];
/** এত সময় কেউ কিছু না করলে নতুন মেসেজ খোঁজা থামে (ডাটাবেস অকারণে জেগে থাকে না) */
const IDLE = 20 * 60_000;

export function Inbox({ uid, first, warehouses, canDraft }: { uid: number; first: number; warehouses: Wh[]; canDraft: boolean }) {
  const [f, setF] = useState<Filter>("wait");
  const [q, setQ] = useState("");
  const [id, setId] = useState(first);
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [asleep, setAsleep] = useState(false);
  const ver = useRef("");
  const seq = useRef(0);
  const round = useRef(0);

  const load = useCallback(
    async (fresh = false) => {
      const n = ++seq.current;
      // মাঝে মাঝে পুরোটা নতুন করে, যাতে কোনো মেসেজ বাদ না পড়ে
      const v = fresh || ++round.current % 5 === 0 ? "" : ver.current;
      try {
        const r = await fetch(`/api/chat?${new URLSearchParams({ f, q: q.trim(), id: String(id), v })}`, { cache: "no-store" });
        if (r.redirected || r.status === 401) return setErr("লগইনের মেয়াদ শেষ। পাতাটা আবার খুলুন।");
        if (!r.ok) throw new Error();
        const j = (await r.json()) as Feed;
        if (n !== seq.current) return;
        setErr("");
        if ("same" in j) return;
        ver.current = j.v;
        setD(j);
      } catch {
        if (n === seq.current) setErr("নতুন মেসেজ আনা যাচ্ছে না, আবার চেষ্টা হচ্ছে…");
      }
    },
    [f, q, id],
  );

  useEffect(() => {
    const t = setTimeout(() => load(true), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => {
    let last = Date.now();
    const wake = () => {
      last = Date.now();
      setAsleep((s) => {
        if (s) void load(true);
        return false;
      });
    };
    const t = setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - last > IDLE) return setAsleep(true);
      void load();
    }, 8000);
    const vis = () => !document.hidden && wake();
    for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, wake);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      for (const e of ["pointerdown", "keydown"]) window.removeEventListener(e, wake);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [load]);

  const waiting = d?.waiting ?? 0;
  useEffect(() => {
    document.title = waiting ? `(${waiting}) চ্যাট ইনবক্স` : "চ্যাট ইনবক্স";
  }, [waiting]);

  const chat = d?.chat && d.chat.id === id ? d.chat : null;
  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (id && unread > 0 && !document.hidden) void seenChat(id);
  }, [id, unread]);

  return (
    <div>
      {(err || asleep) && <p className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-950">{err || "অনেকক্ষণ কিছু করা হয়নি, তাই নতুন মেসেজ খোঁজা থেমে আছে। পাতায় একবার চাপুন।"}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border border-gray-200 bg-white lg:h-[calc(100vh-170px)] lg:min-h-[560px] lg:grid-cols-[270px_minmax(0,1fr)_310px]">
        <aside className={`flex min-h-0 flex-col border-gray-200 lg:border-r ${id ? "hidden lg:flex" : ""}`}>
          <div className="space-y-2 border-b border-gray-200 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="নাম, মোবাইল বা মেসেজ খুঁজুন" aria-label="চ্যাট খুঁজুন" />
            <div className="flex flex-wrap gap-1" role="tablist">
              {FILTERS.map(([k, n]) => (
                <button key={k} type="button" role="tab" aria-selected={!q && f === k} onClick={() => { setQ(""); setF(k); }} className={`min-h-9 rounded-full px-3 text-sm ${!q && f === k ? "bg-brand font-semibold text-white" : "bg-gray-100 text-gray-800 hover:bg-gray-200"}`}>
                  {n}
                  {k === "wait" && waiting > 0 && ` ${bn(waiting)}`}
                  {k === "mine" && (d?.mine ?? 0) > 0 && ` ${bn(d!.mine)}`}
                </button>
              ))}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {d?.list.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setId(c.id)} aria-current={c.id === id} className={`block w-full border-b border-gray-100 px-3 py-2.5 text-left hover:bg-gray-50 ${c.id === id ? "bg-brand-light hover:bg-brand-light" : ""}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate ${c.unread ? "font-bold" : "font-medium"}`}>{chatName(c)}</span>
                    <span className="shrink-0 text-xs text-gray-500">{short(c.last_at)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2 text-sm text-gray-600">
                    <span className="truncate">{c.last_dir === "out" && "আপনারা: "}{c.last_text}</span>
                    {c.unread > 0 && <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">{bn(c.unread)}</span>}
                  </span>
                  {(c.page || c.assignee) && <span className="block truncate text-xs text-gray-500">{[c.page, c.assignee && `দেখছেন ${c.assignee}`].filter(Boolean).join(", ")}</span>}
                </button>
              </li>
            ))}
            {d && !d.list.length && <li className="px-4 py-10 text-center text-sm text-gray-600">{q ? "কিছু পাওয়া যায়নি" : f === "wait" ? "সবার উত্তর দেওয়া হয়েছে" : "কোনো চ্যাট নেই"}</li>}
          </ul>
        </aside>
        {chat ? (
          <Thread key={chat.id} uid={uid} chat={chat} msgs={d!.msgs} panel={d!.panel} warehouses={warehouses} canDraft={canDraft} back={() => setId(0)} reload={() => load(true)} />
        ) : (
          <div className="hidden items-center justify-center p-8 text-center text-gray-600 lg:col-span-2 lg:flex">{id && !d ? "আনা হচ্ছে…" : "বাঁ দিক থেকে একটা চ্যাট খুলুন"}</div>
        )}
      </div>
    </div>
  );
}

function Thread({ uid, chat, msgs, panel, warehouses, canDraft, back, reload }: { uid: number; chat: ChatRow; msgs: Msg[]; panel: Panel | null; warehouses: Wh[]; canDraft: boolean; back: () => void; reload: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const lastId = msgs.at(-1)?.id;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lastId]);
  const left = chat.last_in_at ? WINDOW_MS - (Date.now() - new Date(chat.last_in_at).getTime()) : 0;
  const closed = left <= 0;
  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      return r.ok;
    } catch {
      setErr("সার্ভারের সাথে যোগাযোগ হয়নি। তালিকায় দেখে নিন কাজটা হয়েছে কি না।");
      return false;
    } finally {
      await reload();
      setBusy(false);
    }
  };
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    if (await run(() => (note ? noteChat(chat.id, t) : sendChat(chat.id, t)))) {
      setText("");
      setNote(false);
    }
  };
  let day = "";
  return (
    <>
      <section className="flex min-h-0 min-w-0 flex-col max-lg:h-[calc(100dvh-140px)]">
        <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2">
          <button type="button" onClick={back} className="btn-outline min-h-10 lg:hidden" aria-label="চ্যাটের তালিকায় ফিরুন">←</button>
          <div className="mr-auto min-w-0">
            <h1 className="truncate text-lg font-bold">{chatName(chat)}</h1>
            <p className={`text-xs ${closed ? "text-red-700" : "text-gray-600"}`}>{chat.page ?? "Messenger"}{closed ? ", উত্তর দেওয়ার ২৪ ঘণ্টা পার" : `, উত্তর দেওয়ার সময় আর ${left > 3600_000 ? `${bn(Math.floor(left / 3600_000))} ঘণ্টা` : `${bn(Math.max(1, Math.floor(left / 60_000)))} মিনিট`}`}</p>
          </div>
          <button type="button" disabled={busy} onClick={() => run(() => setChat(chat.id, { mine: chat.assigned_to !== uid }))} className="btn-outline min-h-10">{chat.assigned_to === uid ? "ছেড়ে দিন" : "আমি দেখছি"}</button>
          <button type="button" disabled={busy} onClick={() => run(() => setChat(chat.id, { done: chat.status === "open" }))} className="btn-outline min-h-10">{chat.status === "open" ? "✓ শেষ" : "আবার খুলুন"}</button>
        </header>
        <div ref={box} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
          {msgs.map((m) => {
            const dd = dayOf(m.at);
            const head = dd !== day;
            day = dd;
            return (
              <div key={m.id} className="contents">
                {head && <div className="self-center text-xs text-gray-500">{dd}</div>}
                <Bubble m={m} />
              </div>
            );
          })}
        </div>
        <div className="space-y-2 border-t border-gray-200 p-3">
          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void submit(); } }} rows={text.includes("\n") ? 6 : 2} maxLength={MAX_TEXT} disabled={closed && !note} aria-label={note ? "নোট" : "উত্তর"} placeholder={note ? "শুধু আপনারা দেখবেন, কাস্টমার দেখবেন না" : closed ? "কাস্টমার আবার লিখলে উত্তর দেওয়া যাবে" : "উত্তর লিখুন (Ctrl+Enter চাপলে যাবে)"} className={`input resize-y ${note ? "bg-amber-50" : ""}`} />
          <div className="flex items-center justify-between gap-2">
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} /> নিজেদের নোট</label>
            <button type="button" onClick={submit} disabled={busy || !text.trim() || (closed && !note)} className="btn-primary min-h-10 px-5 disabled:opacity-50">{busy ? "হচ্ছে…" : note ? "নোট রাখুন" : "পাঠান"}</button>
          </div>
        </div>
      </section>
      <aside className="min-h-0 space-y-4 overflow-y-auto border-gray-200 p-4 max-lg:border-t lg:border-l">
        <Customer chat={chat} panel={panel} run={run} busy={busy} />
        {canDraft && <Order chat={chat} panel={panel} warehouses={warehouses} onDone={(reply) => { setNote(false); setText(reply); void reload(); }} />}
      </aside>
    </>
  );
}

function Bubble({ m }: { m: Msg }) {
  if (m.dir === "note") return <div className="max-w-[85%] self-center rounded-lg bg-amber-50 px-3 py-1.5 text-center text-sm whitespace-pre-wrap text-amber-950">{m.body}<div className="text-xs text-amber-800">নোট, {m.by ?? ""} {clock(m.at)}</div></div>;
  const out = m.dir === "out";
  return (
    <div className={`max-w-[82%] rounded-2xl px-3 py-2 text-[15px] ${out ? "self-end bg-brand-light" : "self-start bg-gray-100"}`}>
      {m.atts.map((a, i) =>
        a.u && (a.t === "image" || a.t === "sticker") ? (
          <a key={i} href={a.u} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.u} alt="কাস্টমারের ছবি" referrerPolicy="no-referrer" className={`mb-1 rounded-lg ${a.t === "sticker" ? "h-20" : "max-h-64"}`} />
          </a>
        ) : a.u && a.t === "audio" ? (
          <audio key={i} controls preload="none" src={a.u} className="mb-1 max-w-full" />
        ) : a.u ? (
          <a key={i} href={a.u} target="_blank" rel="noreferrer" className="mb-1 block text-brand underline">{a.n || ATT_BN[a.t] || "লিংক"} দেখুন</a>
        ) : (
          <span key={i} className="block text-gray-600">[{ATT_BN[a.t] ?? "লিংক"}]</span>
        ),
      )}
      {m.body && <div className="break-words whitespace-pre-wrap">{m.body}</div>}
      <div className="text-right text-xs text-gray-500">{out && (m.by ?? "Facebook থেকে")} {clock(m.at)}{m.status === "sending" && ", যাচ্ছে…"}</div>
      {(m.status === "failed" || m.status === "check") && <div className="text-xs font-semibold text-red-700">{m.status === "failed" ? "যায়নি: " : ""}{m.error}</div>}
    </div>
  );
}

function Customer({ chat, panel, run, busy }: { chat: ChatRow; panel: Panel | null; run: (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => Promise<boolean>; busy: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: number; name: string; phone: string | null; address: string | null }[]>([]);
  useEffect(() => {
    let on = true;
    const t = setTimeout(async () => {
      const r = q.trim() ? await findCustomers(q).catch(() => []) : [];
      if (on) setHits(r);
    }, 250);
    return () => { on = false; clearTimeout(t); };
  }, [q]);
  const link = (customerId: number | null) => run(() => setChat(chat.id, { customerId })).then((ok) => ok && setQ(""));
  const c = panel?.customer;
  if (!c)
    return (
      <div className="space-y-2">
        <h2 className="font-semibold">এটা কোন কাস্টমার?</h2>
        {panel?.guess && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm">
            চ্যাটে লেখা নম্বর {panel.guess.phone} মিলেছে <b>{panel.guess.name}</b>-এর সাথে।
            <button type="button" disabled={busy} onClick={() => link(panel.guess!.id)} className="btn-primary mt-2 flex! min-h-10">হ্যাঁ, ইনিই</button>
          </div>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="নাম বা মোবাইল লিখুন" aria-label="কাস্টমার খুঁজুন" />
        {hits.map((h) => (
          <button key={h.id} type="button" disabled={busy} onClick={() => link(h.id)} className="block w-full rounded-lg border border-gray-200 px-3 py-2 text-left text-sm hover:bg-gray-50"><b>{h.name}</b><span className="block text-gray-600">{[h.phone, h.address].filter(Boolean).join(", ")}</span></button>
        ))}
        <p className="text-xs text-gray-600">একবার বেছে দিলে পরের বার নিজে থেকেই চিনবে। নতুন হলে <Link href="/contacts/new" className="text-brand hover:underline">কাস্টমার যোগ করুন</Link>, অথবা না বেছেও অর্ডার নেওয়া যায়।</p>
      </div>
    );
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div><Link href={`/reports/ledger?type=customer&id=${c.id}`} className="font-semibold text-brand hover:underline">{c.name}</Link><div className="text-gray-600">{c.phone}</div><div className="text-gray-600">{c.address}</div></div>
        <button type="button" disabled={busy} onClick={() => link(null)} className="shrink-0 text-xs text-gray-600 hover:underline">বদলান</button>
      </div>
      <div className={`rounded-lg px-3 py-2 ${c.balance > 0.004 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>{c.balance > 0.004 ? "এখন বাকি" : c.balance < -0.004 ? "অগ্রিম জমা" : "কোনো বাকি নেই"}{Math.abs(c.balance) > 0.004 && <b className="block text-2xl tabular-nums">{tk(Math.abs(c.balance))}</b>}</div>
      {panel!.drafts.map((x) => <Link key={x.id} href={`/sales/new?draft=${x.id}`} className="flex justify-between rounded-lg bg-amber-50 px-3 py-2 hover:bg-amber-100"><span>ড্রাফট D-{x.id}, {bn(x.items)}টা বই</span><b>{tk(x.total)}</b></Link>)}
      {panel!.sales.length > 0 && <h3 className="pt-1 font-semibold">শেষ কেনাকাটা</h3>}
      {panel!.sales.map((x) => <Link key={x.id} href={`/sales/${x.id}`} className="block border-t border-gray-100 py-1.5 hover:bg-gray-50"><span className="flex justify-between"><span>{x.no}, {dayOf(x.date + "T12:00:00+06:00")}</span><b className="tabular-nums">{tk(x.total)}</b></span>{x.parcel && <span className="text-gray-600">কুরিয়ার: {x.parcel}</span>}</Link>)}
    </div>
  );
}

type Line = { itemId: number; barcode: string | null; name: string; price: number; stock: number | null; qty: number };
function Order({ chat, panel, warehouses, onDone }: { chat: ChatRow; panel: Panel | null; warehouses: Wh[]; onDone: (reply: string) => void }) {
  const [wh, setWh] = useState(warehouses[0]?.id ?? 0);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [to, setTo] = useState<{ name?: string; phone?: string; address?: string }>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [made, setMade] = useState(0);
  const c = panel?.customer;
  // কাস্টমারের তথ্য জানা থাকলে নিজে বসে, হাতে লিখলে আর বদলায় না
  const name = to.name ?? (c?.name || chat.name || ""), phone = to.phone ?? (c?.phone || panel?.phone || ""), address = to.address ?? (c?.address || "");
  useEffect(() => {
    let on = true;
    const t = setTimeout(async () => {
      let r: ItemHit[] = [];
      if (q.trim()) r = await fetch(`/api/items/search?q=${encodeURIComponent(q.trim())}&wh=${wh}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : { items: [] })).then((x) => x.items ?? []).catch(() => []);
      if (on) setHits(r);
    }, 220);
    return () => { on = false; clearTimeout(t); };
  }, [q, wh]);
  const add = (h: ItemHit) => {
    setMade(0);
    setLines((ls) => (ls.some((l) => l.itemId === h.id && l.barcode === h.barcode) ? ls.map((l) => (l.itemId === h.id && l.barcode === h.barcode ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { itemId: h.id, barcode: h.barcode, name: h.nameBn || h.name, price: Number(h.salePrice), stock: h.stock === null ? null : Number(h.stock), qty: 1 }]));
    setQ("");
  };
  const make = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await chatDraft(chat.id, { lines: lines.map(({ itemId, barcode, qty }) => ({ itemId, barcode, qty })), name, phone, address });
      if (!r.ok) return setErr(r.error);
      setLines([]);
      setMade(r.draftId);
      onDone(r.reply);
    } catch {
      setErr("ড্রাফট তৈরি হয়েছে কি না বোঝা যায়নি। ড্রাফটের তালিকা দেখে নিন।");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 border-t border-gray-200 pt-4 text-sm">
      <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">অর্ডার নিন</h2>{warehouses.length > 1 && <select value={wh} onChange={(e) => { setWh(Number(e.target.value)); setLines((ls) => ls.map((l) => ({ ...l, stock: null }))); }} className="input w-auto max-w-40" aria-label="কোন গুদামের স্টক">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}</div>
      {made > 0 && <p className="rounded-lg bg-green-50 p-3 text-green-900">ড্রাফট D-{made} তৈরি। উত্তরের ঘরে লেখা বসানো আছে, দেখে পাঠান। <Link href={`/sales/new?draft=${made}`} className="font-semibold underline">ড্রাফট খুলে বিক্রি করুন</Link></p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="বইয়ের নাম, কোড বা বারকোড" aria-label="বই খুঁজুন" />
      {hits.length > 0 && <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">{hits.map((h) => <button key={`${h.id}:${h.barcode}`} type="button" onClick={() => add(h)} className="flex w-full justify-between gap-2 border-b border-gray-100 px-3 py-2 text-left last:border-0 hover:bg-gray-50"><span>{h.nameBn || h.name}<span className="block text-xs text-gray-600">{h.publisher}</span></span><span className="shrink-0 text-right">{tk(Number(h.salePrice))}<span className={`block text-xs ${h.stock !== null && Number(h.stock) <= 0 ? "font-semibold text-red-700" : "text-gray-600"}`}>{h.stock === null ? "" : `স্টক ${bn(Number(h.stock))}`}</span></span></button>)}</div>}
      {lines.map((l, i) => (
        <div key={`${l.itemId}:${l.barcode}`} className="flex items-center gap-2 border-t border-gray-100 pt-2">
          <div className="min-w-0 flex-1">{l.name}<div className="text-xs text-gray-600">{tk(l.price)}{l.stock !== null && l.qty > l.stock && <b className="text-red-700">, স্টকে {bn(l.stock)}</b>}</div></div>
          <input type="number" min={1} value={l.qty || ""} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, qty: Math.max(0, Math.floor(Number(e.target.value))) } : x)))} className="input w-16 text-center" aria-label={`${l.name}: কত কপি`} />
          <button type="button" onClick={() => setLines(lines.filter((_, k) => k !== i))} className="h-10 w-8 text-red-700" aria-label={`${l.name} বাদ দিন`}>✕</button>
        </div>
      ))}
      {lines.length > 0 && (
        <>
          <input value={name} onChange={(e) => setTo({ ...to, name: e.target.value })} className="input" placeholder="প্রাপকের নাম" aria-label="প্রাপকের নাম" />
          <input value={phone} onChange={(e) => setTo({ ...to, phone: e.target.value })} className="input" placeholder="মোবাইল" aria-label="মোবাইল" inputMode="tel" />
          <textarea value={address} onChange={(e) => setTo({ ...to, address: e.target.value })} className="input" rows={2} placeholder="ঠিকানা (দিলে কুরিয়ারে যাবে ধরা হবে)" aria-label="ঠিকানা" />
          {c?.tier && <p className="text-xs text-gray-600">এই কাস্টমারের দামের ক্যাটাগরির ছাড় ড্রাফটে নিজে বসবে।</p>}
          <button type="button" onClick={make} disabled={busy || lines.some((l) => !(l.qty > 0))} className="btn-primary min-h-11 w-full justify-center disabled:opacity-50">{busy ? "হচ্ছে…" : "ড্রাফট অর্ডার বানান"}</button>
        </>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-800">{err}</p>}
    </div>
  );
}
