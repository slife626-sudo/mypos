"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { type BookCard, ATT_BN, MAX_TEXT, WINDOW_MS, chatName, type ChatRow, type Feed, type Filter, type Msg, type Note, type Panel, type Preset, URGENT_MS, windowOf } from "@/lib/chat-shared";
import { upload } from "@vercel/blob/client";
import { shrinkImage } from "@/lib/shrink";
import type { ItemHit } from "@/lib/item-hit";
import { chatDraft, chatPrices, deleteChat, findCustomers, labelChat, noteChat, previewCards, remindChat, seenChat, sendAttach, sendBooks, sendChat, setChat } from "./actions";
import { checkChats } from "@/components/ChatBell";
import { Presets } from "./Presets";

type Data = Exclude<Feed, { same: true }>;
type Wh = { id: number; name: string };
type Sent = { ok: true; id?: number } | { ok: false; error: string };
/**
 * পাঠানোর লাইন: এন্টার দিলেই মেসেজ পর্দায় ওঠে, পেছনে একটার পর একটা যায় (যে ক্রমে লেখা)।
 * wait = লাইনে, sending = যাচ্ছে, done = গেছে (সার্ভারের সারিটা এলে এটা সরে), failed = যায়নি, held = আগেরটা যায়নি বলে থেমে আছে
 */
type Out = { key: string; chat: number; m: Msg; go: () => Promise<Sent>; state: "wait" | "sending" | "done" | "failed" | "held"; error?: string; after: number; sid?: number };
type NewOut = { body: string | null; atts: Msg["atts"]; go: () => Promise<Sent> };
/** সার্ভারের সারিটা কি এই মেসেজেরই? (পাঠানোর মাঝখানে তালিকা এলে দুবার যেন না দেখায়) */
const sameMsg = (a: Msg, b: Msg) =>
  a.dir === "out" && (b.body ? a.body?.trim() === b.body : b.atts[0]?.t === "card" ? a.atts[0]?.t === "card" && a.atts[0]?.n === b.atts[0].n : a.atts.length > 0 && !a.body && a.atts[0].t === b.atts[0]?.t && a.atts[0].n === b.atts[0]?.n);
/** পাতার ভাষা: Inbox আঁকার শুরুতে একবার বসে, একজন ব্যবহারকারীর পুরো পাতায় একই থাকে */
let en = false;
const L = (b: string, e: string) => (en ? e : b);
const loc = () => (en ? "en-GB" : "bn-BD");
const bn = (n: number) => n.toLocaleString(loc());
const tk = (n: number) => "৳ " + n.toLocaleString(loc(), { maximumFractionDigits: 2 });
const att = (t: string) => (en ? t : (ATT_BN[t] ?? "লিংক"));
const nameOf = (c: ChatRow) => (en ? c.customer || c.name || `Customer #${c.id}` : chatName(c));
const TZ = "Asia/Dhaka";
const dayOf = (s: string) => new Date(s).toLocaleDateString(loc(), { timeZone: TZ, day: "numeric", month: "long" });
const clock = (s: string) => new Date(s).toLocaleTimeString(loc(), { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const short = (s: string | null) => (!s ? "" : dayOf(s) === dayOf(new Date().toISOString()) ? clock(s) : dayOf(s));
const FILTERS: [Filter, string, string][] = [["wait", "উত্তর বাকি", "Unanswered"], ["mine", "আমার", "Mine"], ["all", "সব", "All"], ["remind", "মনে করান", "Reminders"], ["done", "শেষ", "Done"]];
/** এত সময় কেউ কিছু না করলে নতুন মেসেজ খোঁজা থামে (ডাটাবেস অকারণে জেগে থাকে না) */
const IDLE = 20 * 60_000;

export function Inbox({ uid, first, warehouses, canDraft, lang, canDelete, canEdit, bar }: { uid: number; first: number; warehouses: Wh[]; canDraft: boolean; lang: "bn" | "en"; canDelete: boolean; canEdit: boolean; bar: ReactNode }) {
  en = lang === "en";
  const [f, setF] = useState<Filter>("wait");
  const [lb, setLb] = useState(0);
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
        const r = await fetch(`/api/chat?${new URLSearchParams({ f, q: q.trim(), id: String(id), v, l: String(lb) })}`, { cache: "no-store" });
        if (r.redirected || r.status === 401) return setErr(L("লগইনের মেয়াদ শেষ। পাতাটা আবার খুলুন।", "Your login has expired. Please reload the page."));
        if (!r.ok) throw new Error();
        const j = (await r.json()) as Feed;
        if (n !== seq.current) return;
        setErr("");
        if ("same" in j) return;
        ver.current = j.v;
        setD(j);
      } catch {
        if (n === seq.current) setErr(L("নতুন মেসেজ আনা যাচ্ছে না, আবার চেষ্টা হচ্ছে…", "Could not load new messages, retrying…"));
      }
    },
    [f, q, id, lb],
  );

  const [outs, setOuts] = useState<Out[]>([]);
  // লাইনের আসল কপি; পর্দা (outs) এটা থেকেই আঁকা হয়, তাই অন্য চ্যাটে গেলেও পাঠানো চলতে থাকে
  const queue = useRef<Out[]>([]);
  const pumping = useRef(false);
  const lastSid = useRef(new Map<number, number>());
  const loadNow = useRef(load);
  useEffect(() => {
    loadNow.current = load;
  }, [load]);
  const put = (fn: (l: Out[]) => Out[]) => {
    queue.current = fn(queue.current);
    setOuts(queue.current);
  };
  const patch = (key: string, o: Partial<Out>) => put((l) => l.map((x) => (x.key === key ? { ...x, ...o } : x)));
  const pump = async () => {
    if (pumping.current) return;
    pumping.current = true;
    try {
      for (let x = queue.current.find((y) => y.state === "wait"); x; x = queue.current.find((y) => y.state === "wait")) {
        const { key, chat: cid } = x;
        patch(key, { state: "sending", error: undefined, after: Math.max(x.after, lastSid.current.get(cid) ?? 0) });
        let r: Sent;
        try {
          r = await x.go();
        } catch {
          r = { ok: false, error: L("সার্ভারের সাথে যোগাযোগ হয়নি। গেছে কি না নিশ্চিত নয়, আবার পাঠানোর আগে দেখে নিন।", "Could not reach the server. It may have been sent, please check before resending.") };
        }
        if (r.ok) {
          if (r.id) lastSid.current.set(cid, r.id);
          patch(key, { state: "done", sid: r.id });
          await loadNow.current(true);
          if (!r.id) put((l) => l.filter((y) => y.key !== key));
        } else {
          const error = r.error;
          // একই চ্যাটের পরেরগুলো থামে, নইলে মাঝের কথা বাদ দিয়ে পরেরটা চলে যেত
          put((l) => l.map((y) => (y.key === key ? { ...y, state: "failed", error } : y.chat === cid && y.state === "wait" ? { ...y, state: "held" } : y)));
          await loadNow.current(true);
        }
        checkChats();
      }
    } finally {
      pumping.current = false;
    }
  };
  const send = (cid: number, xs: NewOut[], after: number) => {
    const at = new Date().toISOString();
    put((l) => [...l, ...xs.map((x): Out => ({ key: crypto.randomUUID(), chat: cid, go: x.go, state: "wait", after, m: { id: 0, dir: "out", body: x.body, atts: x.atts, status: "sending", error: null, by: L("আপনি", "You"), at } }))]);
    void pump();
  };
  /** যেটা যায়নি সেটা আর তার পরে থেমে থাকাগুলো, একই ক্রমে */
  const resend = (key: string) => {
    const i = queue.current.findIndex((x) => x.key === key), c = queue.current[i]?.chat;
    put((l) => l.map((x, n) => (x.key === key || (n > i && x.chat === c && x.state === "held") ? { ...x, state: "wait", error: undefined } : x)));
    void pump();
  };
  const drop = (key: string) => put((l) => l.filter((x) => x.key !== key));
  // সার্ভারের তালিকায় এসে গেলে আমাদের সাময়িক কপিটা আর লাগে না
  useEffect(() => {
    const ids = new Set(d?.msgs.map((m) => m.id));
    if (queue.current.some((x) => x.sid && ids.has(x.sid))) put((l) => l.filter((x) => !(x.sid && ids.has(x.sid))));
  }, [d]);
  const unsent = outs.some((x) => x.state !== "done" && x.state !== "failed");
  useEffect(() => {
    if (!unsent) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsent]);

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
    document.title = `${waiting ? `(${waiting}) ` : ""}${L("চ্যাট ইনবক্স", "Chat inbox")}`;
  }, [waiting]);

  const tools = d?.tools ?? null;
  const labels = tools?.presets.filter((p) => p.kind === "label") ?? [];
  const chat = d?.chat && d.chat.id === id ? d.chat : null;
  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (id && unread > 0 && !document.hidden) void seenChat(id).then(checkChats, () => {});
  }, [id, unread]);

  return (
    <div className="lg:flex lg:h-[calc(100dvh-116px)] lg:min-h-[540px] lg:flex-col">
      {(err || asleep) && <p className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-950">{err || L("অনেকক্ষণ কিছু করা হয়নি, তাই নতুন মেসেজ খোঁজা থেমে আছে। পাতায় একবার চাপুন।", "Paused after a long idle time. Click anywhere to resume.")}</p>}
      <div className={`mb-3 flex flex-wrap items-stretch gap-2 ${id ? "max-lg:hidden" : ""}`}>
        {tools && (
          <>
          <Card label={L("উত্তর বাকি", "Unanswered")} value={bn(waiting)} icon="wait" sub={d?.urgent ? L(`${bn(d.urgent)}টার সময় শেষের পথে`, `${d.urgent} expiring soon`) : ""} warn={waiting > 0} onClick={() => { setQ(""); setLb(0); setF("wait"); }} />
          <Card label={L("আজকের চ্যাট", "Chats today")} value={bn(tools.stats.today)} icon="chat" />
          {tools.stats.orders && <Card label={L("চ্যাট থেকে আজকের অর্ডার", "Orders from chat today")} value={bn(tools.stats.orders.n)} icon="cart" sub={tools.stats.orders.n > 0 ? tk(tools.stats.orders.total) : ""} />}
          </>
        )}
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {tools && canEdit && <Presets presets={tools.presets} en={en} reload={() => load(true)} />}
          {bar}
        </div>
      </div>
      <div className={"grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:min-h-0 lg:flex-1 lg:grid-cols-[320px_minmax(0,1fr)_auto] lg:grid-rows-[minmax(0,1fr)]"}>
        <aside className={`flex min-h-0 flex-col border-gray-200 lg:border-r ${id ? "hidden lg:flex" : ""}`}>
          <div className="space-y-2 border-b border-gray-200 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={L("নাম, মোবাইল বা মেসেজ খুঁজুন", "Search name, phone or message")} aria-label={L("চ্যাট খুঁজুন", "Search chats")} />
            <div className="flex flex-wrap gap-1" role="tablist">
              {FILTERS.filter(([k]) => k !== "remind" || (d && d.remind !== null)).map(([k, b, e]) => (
                <button key={k} type="button" role="tab" aria-selected={!q && f === k} onClick={() => { setQ(""); setF(k); }} className={`min-h-9 rounded-full px-3 text-sm ${!q && f === k ? "bg-brand font-semibold text-white" : "bg-gray-100 text-gray-800 hover:bg-gray-200"}`}>
                  {L(b, e)}
                  {k === "wait" && waiting > 0 && ` ${bn(waiting)}`}
                  {k === "remind" && (d?.remind ?? 0) > 0 && ` ${bn(d!.remind!)}`}
                  {k === "mine" && (d?.mine ?? 0) > 0 && ` ${bn(d!.mine)}`}
                </button>
              ))}
            </div>
            {labels.length > 0 && (
              <select value={lb} onChange={(e) => setLb(Number(e.target.value))} className={`input ${lb ? "border-brand font-semibold" : ""}`} aria-label={L("লেবেল ধরে দেখুন", "Filter by label")}>
                <option value={0}>{L("সব লেবেল", "All labels")}</option>
                {labels.map((l) => <option key={l.id} value={l.id}>{l.body}</option>)}
              </select>
            )}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {d?.list.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setId(c.id)} aria-current={c.id === id} className={`flex w-full gap-3 border-b border-gray-100 px-3 py-3 text-left hover:bg-gray-50 ${c.id === id ? "bg-brand-light shadow-[inset_3px_0_0_var(--color-brand)] hover:bg-brand-light" : ""}`}>
                  <Avatar c={c} />
                  <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate ${c.unread ? "font-bold" : "font-medium"}`}>{nameOf(c)}</span>
                    <span className="shrink-0 text-xs text-gray-500">{short(c.last_at)}</span>
                  </span>
                  <span className={`flex items-center justify-between gap-2 text-sm ${c.unread ? "font-semibold text-gray-900" : "text-gray-600"}`}>
                    <span className="truncate">{c.last_dir === "out" && L("আপনারা: ", "You: ")}{c.last_text}</span>
                    {c.unread > 0 && <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">{bn(c.unread)}</span>}
                  </span>
                  {(() => {
                    const w = leftOf(c);
                    const due = c.remind_at && new Date(c.remind_at).getTime() <= Date.now();
                    return (
                      <>
                        {due && <span className="mt-0.5 block truncate text-xs font-semibold text-violet-800">⏰ {c.remind_note || L("আজ মনে করানোর কথা", "Reminder due")}</span>}
                        {!due && f === "remind" && c.remind_at && <span className="mt-0.5 block truncate text-xs text-violet-800">⏰ {dayOf(c.remind_at)}{c.remind_note && `: ${c.remind_note}`}</span>}
                        {c.status === "open" && c.last_dir === "in" && w > 0 && w < URGENT_MS && <span className="mt-0.5 inline-block rounded bg-red-100 px-1.5 text-xs font-semibold text-red-800">⏳ {L(`উত্তরের সময় আর ${span(w)}`, `${span(w)} left to reply`)}</span>}
                      </>
                    );
                  })()}
                  {(c.page || c.assignee) && <span className="block truncate text-xs text-gray-500">{[c.page, c.assignee && `${L("দেখছেন", "Assigned to")} ${c.assignee}`].filter(Boolean).join(", ")}</span>}
                  {c.labels.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{labels.filter((l) => c.labels.includes(l.id)).map((l) => <span key={l.id} className={`max-w-full truncate rounded-full px-2 text-xs font-medium ${hue(l.id)}`}>{l.body}</span>)}</span>}
                  </span>
                </button>
              </li>
            ))}
            {d && !d.list.length && <li className="px-4 py-10 text-center text-sm text-gray-600">{q || lb ? L("কিছু পাওয়া যায়নি", "Nothing found") : f === "wait" ? L("সবার উত্তর দেওয়া হয়েছে", "Everyone has been answered") : L("কোনো চ্যাট নেই", "No chats")}</li>}
          </ul>
        </aside>
        {chat ? (
          <Thread key={chat.id} uid={uid} chat={chat} msgs={d!.msgs} notes={d!.notes} panel={d!.panel} presets={tools?.presets ?? []} warehouses={warehouses} canDraft={canDraft} canDelete={canDelete} canRemind={d!.remind !== null} back={() => setId(0)} reload={() => load(true)} outs={outs.filter((x) => x.chat === chat.id)} send={(xs) => send(chat.id, xs, Math.max(0, ...d!.msgs.map((m) => m.id)))} resend={resend} drop={drop} />
        ) : (
          <div className="hidden flex-col items-center justify-center gap-3 bg-[#eef2f7] p-8 text-center text-gray-600 lg:col-span-2 lg:flex"><span className="grid h-16 w-16 place-items-center rounded-full bg-white text-brand"><Ico n="chat" s={30} /></span>{id && !d ? L("আনা হচ্ছে…", "Loading…") : L("বাঁ দিক থেকে একটা চ্যাট খুলুন", "Open a chat from the list on the left")}</div>
        )}
      </div>
    </div>
  );
}

const leftOf = (c: ChatRow) => (c.last_in_at ? WINDOW_MS - (Date.now() - new Date(c.last_in_at).getTime()) : 0);
const span = (ms: number) => (ms > 3600_000 ? `${bn(Math.floor(ms / 3600_000))} ${L("ঘণ্টা", "h")}` : `${bn(Math.max(1, Math.floor(ms / 60_000)))} ${L("মিনিট", "min")}`);
/** আইডি ধরে রং: একই মানুষ বা লেবেল সব সময় একই রঙে */
const HUES = ["bg-emerald-100 text-emerald-900", "bg-violet-100 text-violet-900", "bg-amber-100 text-amber-900", "bg-rose-100 text-rose-900", "bg-sky-100 text-sky-900", "bg-lime-100 text-lime-900"];
const SOLID = ["bg-emerald-700", "bg-violet-700", "bg-amber-700", "bg-rose-700", "bg-sky-700", "bg-teal-700", "bg-indigo-700"];
const hue = (id: number) => HUES[id % HUES.length];
const ICO = {
  wait: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  chat: "M4 5h16v11H11l-5 4v-4H4zM8 9.5h8M8 12.5h5",
  cart: "M3 4h2l2.4 11h10.2L20 7H6M9 20h.01M17 20h.01",
  clip: "M20 11.5l-8.3 8.3a5 5 0 0 1-7.1-7.1l8.8-8.8a3.3 3.3 0 0 1 4.7 4.7l-8.8 8.8a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4z",
};
const Ico = ({ n, s = 20 }: { n: keyof typeof ICO; s?: number }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICO[n]} /></svg>;
/** বাংলা যুক্তাক্ষর বা কার ভেঙে না যায়, তাই পুরো অক্ষরটা নিই */
const first = (s: string) => [...new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(s.trim())][0]?.segment ?? "?";
function Avatar({ c }: { c: ChatRow }) {
  const n = c.customer || c.name;
  return (
    <span aria-hidden className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg font-semibold text-white ${SOLID[c.id % SOLID.length]}`}>
      {n ? first(n) : "#"}
      {c.channel === "whatsapp" && <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-[#1f8f4d] ring-2 ring-white"><svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M6.6 3.5c.6-.3 1.3 0 1.6.6l1.4 2.9c.3.5.1 1.1-.3 1.5L8 9.7c1.2 2.5 3.8 5.1 6.3 6.3l1.2-1.3c.4-.4 1-.6 1.5-.3l2.9 1.4c.6.3.9 1 .6 1.6-.7 1.9-2.3 3.1-4.3 2.9C9.7 19.7 4.3 14.3 3.7 7.8c-.2-2 1-3.6 2.9-4.3z" /></svg></span>}
      {c.channel === "messenger" && <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-[#0866ff] ring-2 ring-white"><svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 3C6.8 3 3 6.7 3 11.4c0 2.6 1.1 4.8 3 6.3V21l3-1.7c.9.3 1.9.4 3 .4 5.2 0 9-3.7 9-8.3S17.2 3 12 3z" /></svg></span>}
    </span>
  );
}
function Card({ label, value, icon, sub, warn, onClick }: { label: string; value: string; icon: "wait" | "chat" | "cart"; sub?: string; warn?: boolean; onClick?: () => void }) {
  const cls = `flex items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left shadow-sm ${warn ? "border-amber-300 bg-amber-50 text-amber-950" : "border-gray-200 bg-white"}`;
  const body = <><span className={`grid h-9 w-9 place-items-center rounded-lg ${warn ? "bg-amber-200 text-amber-900" : icon === "cart" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}`}><Ico n={icon} /></span><b className="text-2xl leading-none tabular-nums">{value}</b><span className="text-sm">{label}</span>{sub && <span className="text-sm font-semibold tabular-nums">{sub}</span>}</>;
  return onClick ? <button type="button" onClick={onClick} className={`${cls} hover:border-brand`}>{body}</button> : <div className={cls}>{body}</div>;
}

function Thread({ uid, chat, msgs, notes, panel, presets, warehouses, canDraft, canDelete, canRemind, back, reload, outs, send, resend, drop }: { outs: Out[]; send: (xs: NewOut[]) => void; resend: (key: string) => void; drop: (key: string) => void; uid: number; chat: ChatRow; msgs: Msg[]; notes: Note[]; panel: Panel | null; presets: Preset[]; warehouses: Wh[]; canDraft: boolean; canDelete: boolean; canRemind: boolean; back: () => void; reload: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [cards, setCards] = useState<BookCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastId = msgs.at(-1)?.id;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lastId, outs.length]);
  const pend = outs.filter((x) => !(x.sid && msgs.some((m) => m.id === x.sid)));
  const shown = msgs.filter((m) => !pend.some((x) => (x.state === "sending" || x.state === "failed") && m.id > x.after && sameMsg(m, x.m)));
  const left = leftOf(chat);
  const win = windowOf(chat.channel, chat.last_in_at);
  const closed = win === "closed", late = win === "late";
  const [files, setFiles] = useState<Up[]>([]);
  const pickFile = useRef<HTMLInputElement>(null);
  const addFiles = (fs: File[]) => {
    const ok = fs.filter((x) => x.type.startsWith("image/") || x.type === "application/pdf");
    if (ok.length < fs.length) setErr(L("শুধু ছবি আর PDF পাঠানো যায়", "Only images and PDF files can be sent"));
    for (const x of ok.slice(0, 10 - files.length)) {
      const key = crypto.randomUUID(), pdf = x.type === "application/pdf";
      setFiles((l) => [...l, { key, name: x.name || "photo.jpg", type: pdf ? "file" : "image", src: pdf ? null : URL.createObjectURL(x) }]);
      void (async () => {
        try {
          if (pdf && x.size > 20 * 1024 * 1024) throw new Error("big");
          const b = pdf ? x : await shrinkImage(x);
          if (!b) throw new Error("image");
          const base = (x.name || "photo").replace(/\.\w+$/, "").replace(/[^\w-]+/g, "_").slice(-40) || "file";
          const u = await upload(`chats/${base}.${pdf ? "pdf" : "jpg"}`, b, { access: "public", handleUploadUrl: "/api/blob/upload", contentType: pdf ? "application/pdf" : "image/jpeg" });
          setFiles((l) => l.map((y) => (y.key === key ? { ...y, url: u.url } : y)));
        } catch (e) {
          setFiles((l) => l.filter((y) => y.key !== key));
          setErr((e as Error).message === "big" ? L("PDF ২০ MB-এর বেশি হলে পাঠানো যায় না", "PDF files over 20 MB cannot be sent") : L(`"${x.name}" তোলা যায়নি, আবার চেষ্টা করুন`, `Could not upload "${x.name}", please try again`));
        }
      })();
    }
  };
  const uploading = files.some((x) => !x.url);
  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      return r.ok;
    } catch {
      setErr(L("সার্ভারের সাথে যোগাযোগ হয়নি। তালিকায় দেখে নিন কাজটা হয়েছে কি না।", "Could not reach the server. Check the chat to see if it went through."));
      return false;
    } finally {
      await reload();
      checkChats();
      setBusy(false);
    }
  };
  const submit = () => {
    const t = text.trim();
    if ( closed || uploading || (!t && !cards.length && !files.length)) return;
    const xs: NewOut[] = [];
    if (t) xs.push({ body: t, atts: [], go: () => sendChat(chat.id, t) });
    for (const x of files) xs.push({ body: null, atts: [{ t: x.type, u: x.src ?? x.url!, n: x.name }], go: () => sendAttach(chat.id, { url: x.url!, name: x.name, type: x.type }) });
    if (cards.length) {
      const ids = cards.map((c) => c.id);
      xs.push({ body: null, atts: cards.map((c) => ({ t: "card", u: c.url, n: c.title, s: c.sub, i: c.image })), go: () => sendBooks(chat.id, ids) });
    }
    setErr("");
    send(xs);
    setText("");
    setFiles([]);
    setCards([]);
  };
  /** লেখা উত্তরের ঘরে বসে, নিজে থেকে যায় না */
  const put = (t: string) => {
    setText((x) => (x.trim() ? `${x.trimEnd()}\n${t}` : t).slice(0, MAX_TEXT));
    input.current?.focus();
  };
  const pick = async (itemId: number) => {
    if (cards.some((c) => c.id === itemId)) return setCards((x) => x.filter((c) => c.id !== itemId));
    if (cards.length >= 10) return setErr(L("একবারে সর্বোচ্চ ১০টা বই পাঠানো যায়", "You can send up to 10 books at once"));
    setErr("");
    try {
      const [c] = await previewCards(chat.id, [itemId]);
      if (c) setCards((x) => (x.some((y) => y.id === c.id) ? x : [...x, c]));
    } catch {
      setErr(L("বইয়ের কার্ড আনা যায়নি, আবার চাপুন।", "Could not load the book card, please try again."));
    }
  };
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const labels = presets.filter((p) => p.kind === "label");
  const replies = presets.filter((p) => p.kind === "reply");
  let day = "";
  return (
    <>
      <section className="flex min-h-0 min-w-0 flex-col max-lg:h-[calc(100dvh-140px)]">
        <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2">
          <button type="button" onClick={back} className="btn-outline min-h-10 lg:hidden" aria-label={L("চ্যাটের তালিকায় ফিরুন", "Back to chat list")}>←</button>
          <Avatar c={chat} />
          <div className="mr-auto min-w-0 flex-1 basis-40">
            <h2 className="truncate text-lg font-bold">{nameOf(chat)}</h2>
            <p className={`text-xs ${closed || late || left < URGENT_MS ? "font-semibold text-red-700" : "text-gray-600"}`}>{chat.phone && <span className="font-semibold">+{chat.phone}, </span>}{chat.page ?? (chat.channel === "whatsapp" ? "WhatsApp" : "Messenger")}{closed ? L(", উত্তর দেওয়ার সময় পার", ", reply window has closed") : late ? L(", ২৪ ঘণ্টা পার: শুধু লেখা বা ছবি", ", over 24 hours: text or photos only") : L(`, উত্তর দেওয়ার সময় আর ${span(left)}`, `, ${span(left)} left to reply`)}</p>
          </div>
          <button type="button" disabled={busy} onClick={() => run(() => setChat(chat.id, { mine: chat.assigned_to !== uid }))} className="btn-outline min-h-10">{chat.assigned_to === uid ? L("ছেড়ে দিন", "Unassign") : L("আমি দেখছি", "Assign to me")}</button>
          <button type="button" disabled={busy} onClick={() => run(() => setChat(chat.id, { done: chat.status === "open" }))} className="btn-outline min-h-10">{chat.status === "open" ? L("✓ শেষ", "✓ Done") : L("আবার খুলুন", "Reopen")}</button>
          {canDelete && (
            <details className="relative">
              <summary aria-label={L("আরও", "More")} className="btn-outline min-h-10 cursor-pointer list-none px-3 font-bold [&::-webkit-details-marker]:hidden">⋯</summary>
              <div className="absolute right-0 z-10 mt-1 w-56 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async (e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    if (confirm(L("এই চ্যাটের সব মেসেজ, নোট ও নাম ERP থেকে স্থায়ীভাবে মুছবেন? এটা আর ফেরানো যাবে না। Facebook-এর মেসেজ আর বিক্রির হিসাব থেকে যাবে।", "Permanently delete all messages, notes and the name in this chat from this system? This cannot be undone. Messages on Facebook and sales records are kept.")) && (await run(() => deleteChat(chat.id)))) back();
                  }}
                  className="min-h-10 w-full rounded px-3 text-left text-sm text-red-700 hover:bg-red-50"
                >
                  {L("চ্যাটের তথ্য মুছুন", "Delete chat data")}
                </button>
              </div>
            </details>
          )}
          {labels.length > 0 && (
            <div className="flex w-full gap-1 overflow-x-auto lg:flex-wrap" role="group" aria-label={L("লেবেল", "Labels")}>
              {labels.map((l) => {
                const on = chat.labels.includes(l.id);
                return <button key={l.id} type="button" aria-pressed={on} disabled={busy} onClick={() => run(() => labelChat(chat.id, l.id, !on))} className={`min-h-8 shrink-0 rounded-full border px-2.5 text-xs ${on ? `border-transparent font-semibold ${hue(l.id)}` : "border-dashed border-gray-300 text-gray-600 hover:bg-gray-100"}`}>{on ? "✓ " : "+ "}{l.body}</button>;
              })}
            </div>
          )}
        </header>
        <div ref={box} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-[#eef2f7] p-4">
          {shown.map((m) => {
            const dd = dayOf(m.at);
            const head = dd !== day;
            day = dd;
            return (
              <div key={m.id} className="contents">
                {head && <div className="self-center text-xs text-gray-500">{dd}</div>}
                <Bubble wa={chat.channel === "whatsapp"} m={m} />
              </div>
            );
          })}
          {pend.map((x) => {
            const bad = x.state === "failed" || x.state === "held";
            return (
              <div key={x.key} className="contents">
                <Bubble wa={chat.channel === "whatsapp"} m={{ ...x.m, status: bad ? "failed" : x.state === "done" ? "sent" : "sending", error: x.state === "held" ? L("আগেরটা যায়নি বলে এটা থেমে আছে", "waiting because the previous one failed") : (x.error ?? null) }} />
                {bad && (
                  <div className="flex gap-3 self-end text-sm font-semibold">
                    <button type="button" onClick={() => resend(x.key)} className="min-h-8 text-brand hover:underline">{L("আবার পাঠান", "Resend")}</button>
                    <button type="button" onClick={() => drop(x.key)} className="min-h-8 text-gray-600 hover:underline">{L("সরান", "Remove")}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="space-y-2 border-t border-gray-200 p-3">
          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
          {!closed && replies.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={L("তৈরি উত্তর", "Saved replies")}>
              {replies.map((r) => <button key={r.id} type="button" title={r.body} onClick={() => put(r.body)} className="min-h-9 max-w-60 shrink-0 truncate rounded-full border border-gray-300 px-3 text-sm hover:bg-gray-100">{r.body}</button>)}
            </div>
          )}
          {cards.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={L("পাঠানোর বই", "Books to send")}>
              {cards.map((c) => (
                <div key={c.id} className="flex w-72 shrink-0 gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2 text-sm">
                  <Cover src={c.image} cls="h-16 w-12" />
                  <div className="min-w-0 flex-1"><b className="block truncate">{c.title}</b><span className="block truncate text-gray-700">{c.sub}</span>{!c.url && <span className="text-xs text-amber-800">{L("ওয়েবসাইটে নেই, লিংক যাবে না", "Not on the website, no link")}</span>}</div>
                  <button type="button" onClick={() => setCards((x) => x.filter((y) => y.id !== c.id))} className="h-8 w-8 shrink-0 text-gray-600 hover:text-red-700" aria-label={`${L("বাদ দিন", "Remove")}: ${c.title}`}>✕</button>
                </div>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pt-1.5 pr-1.5 pb-1" role="group" aria-label={L("পাঠানোর ফাইল", "Files to send")}>
              {files.map((x) => (
                <div key={x.key} className="relative shrink-0 rounded-xl border border-gray-200 bg-gray-50 p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {x.src ? <img src={x.src} alt={x.name} className={`h-20 w-20 rounded-lg object-cover ${x.url ? "" : "opacity-50"}`} /> : <span className="grid h-20 w-32 place-items-center px-2 text-center text-xs break-all">📄 {x.name.slice(0, 40)}</span>}
                  {!x.url && <span className="absolute inset-0 grid place-items-center text-xs font-semibold">{L("উঠছে…", "Uploading…")}</span>}
                  <button type="button" onClick={() => setFiles((l) => l.filter((y) => y.key !== x.key))} className="absolute -right-1 -top-1 h-7 w-7 rounded-full bg-gray-900 text-sm text-white" aria-label={`${L("বাদ দিন", "Remove")}: ${x.name}`}>✕</button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={pickFile} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
            <button type="button" disabled={closed} onClick={() => pickFile.current?.click()} className="btn-outline min-h-11 px-3 disabled:opacity-50" aria-label={L("ছবি বা PDF দিন", "Attach a photo or PDF")} title={L("ছবি বা PDF দিন", "Attach a photo or PDF")}><Ico n="clip" /></button>
            <textarea
              onPaste={(e) => {
                const fs = [...e.clipboardData.files];
                if (fs.length) { e.preventDefault(); addFiles(fs); }
              }}
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // কম্পিউটারে Enter-এ যায়, Shift+Enter-এ নতুন লাইন। মোবাইলে Enter মানে নতুন লাইনই
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || (touch && !e.ctrlKey && !e.metaKey)) return;
                e.preventDefault();
                submit();
              }}
              rows={text.includes("\n") ? 6 : 2}
              maxLength={MAX_TEXT}
              disabled={closed}
              aria-label={L("উত্তর", "Reply")}
              placeholder={closed ? L("কাস্টমার আবার লিখলে উত্তর দেওয়া যাবে", "You can reply once the customer writes again") : touch ? L("উত্তর লিখুন", "Write a reply") : L("উত্তর লিখুন। Enter চাপলে যাবে, Shift+Enter-এ নতুন লাইন", "Write a reply. Enter to send, Shift+Enter for a new line")}
              className="input flex-1 resize-y"
            />
            <button type="button" onClick={submit} disabled={closed || uploading || (!text.trim() && !cards.length && !files.length)} className="btn-primary min-h-11 px-4 disabled:opacity-50"><>{L("পাঠান", "Send")} <Ico n="send" s={17} /></></button>
          </div>
        </div>
      </section>
      <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-gray-200 p-4 max-lg:border-t lg:w-[320px] lg:border-l xl:w-[clamp(380px,32vw,520px)]">
        {panel && <Customer chat={chat} panel={panel} run={run} busy={busy} say={closed ? null : put} />}
        {canRemind && <Remind chat={chat} busy={busy} save={(o) => run(() => remindChat(chat.id, o))} />}
        <Notes notes={notes} busy={busy} save={(t) => run(() => noteChat(chat.id, t))} />
        {canDraft && <Order chat={chat} panel={panel} warehouses={warehouses} canSend={win === "open"} picked={cards.map((c) => c.id)} onPick={pick} onDone={(reply) => { setText(reply); void reload(); }} />}
      </aside>
    </>
  );
}

function Bubble({ m, wa }: { m: Msg; wa: boolean }) {
  // WhatsApp-এর ফাইল আমাদের সার্ভার ঘুরে আসে (টোকেন লাগে)
  const src = (a: Msg["atts"][number], i: number) => a.u ?? (a.m ? `/api/chat/media/${m.id}/${i}` : null);
  if (m.dir === "note") return <div className="max-w-[85%] self-center rounded-lg bg-amber-50 px-3 py-1.5 text-center text-sm whitespace-pre-wrap text-amber-950">{m.body}<div className="text-xs text-amber-800">{L("নোট, কাস্টমার দেখেন না", "Note, not visible to the customer")}, {m.by ?? ""} {clock(m.at)}</div></div>;
  const out = m.dir === "out";
  const bad = m.status === "failed" || m.status === "check";
  const dark = out && !bad;
  if (m.atts[0]?.t === "card")
    return (
      <div className="max-w-full self-end">
        <div className="flex max-w-full gap-2 overflow-x-auto">
          {m.atts.map((a, i) => (
            <div key={i} className={`w-60 shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm ${bad ? "border border-red-300" : ""}`}>
              <div className="flex justify-center bg-gray-200 py-2"><Cover src={a.i ?? null} cls="h-32 w-24" /></div>
              <div className="p-3 text-[15px]"><b className="line-clamp-2">{a.n}</b><div className="text-sm text-gray-700">{a.s}</div></div>
              {a.u && <a href={a.u} target="_blank" rel="noreferrer" className="block border-t border-gray-200 py-2.5 text-center text-sm font-semibold text-brand hover:bg-gray-50">{L("বইটি দেখুন", "View book")}</a>}
            </div>
          ))}
        </div>
        <div className="mt-1 text-right text-xs text-gray-600">{m.by ?? ""} {clock(m.at)}{m.status === "sending" && L(", যাচ্ছে…", ", sending…")}</div>
        {bad && <div className="text-right text-xs font-semibold text-red-700">{m.status === "failed" ? L("যায়নি: ", "Not sent: ") : ""}{m.error}</div>}
      </div>
    );
  return (
    <div className={`max-w-[82%] rounded-2xl px-3 py-2 text-[15px] ${bad ? "self-end border border-red-300 bg-red-50" : out ? "self-end rounded-br-md bg-brand text-white" : "self-start rounded-bl-md bg-white shadow-sm"}`}>
      {m.atts.map((x, i) => ({ ...x, u: src(x, i) })).map((a, i) =>
        a.u && (a.t === "image" || a.t === "sticker") ? (
          <a key={i} href={a.u} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.u} alt={out ? L("পাঠানো ছবি", "Sent image") : L("কাস্টমারের ছবি", "Image from customer")} referrerPolicy="no-referrer" className={`mb-1 rounded-lg ${a.t === "sticker" ? "h-20" : "max-h-64"}`} />
          </a>
        ) : a.u && a.t === "audio" ? (
          <audio key={i} controls preload="none" src={a.u} className="mb-1 max-w-full" />
        ) : a.u ? (
          <a key={i} href={a.u} target="_blank" rel="noreferrer" className={`mb-1 block underline ${dark ? "" : "text-brand"}`}>{L("", "Open ")}{a.n || att(a.t)}{L(" দেখুন", "")}</a>
        ) : (
          <span key={i} className={`block ${dark ? "" : "text-gray-600"}`}>[{att(a.t)}]</span>
        ),
      )}
      {m.body && <div className="break-words whitespace-pre-wrap">{m.body}</div>}
      <div className={`text-right text-xs ${dark ? "text-white" : "text-gray-500"}`}>{out && (m.by ?? (wa ? L("ফোন থেকে", "via phone") : L("Facebook থেকে", "via Facebook")))} {clock(m.at)}{m.status === "sending" && L(", যাচ্ছে…", ", sending…")}</div>
      {bad && <div className="text-xs font-semibold text-red-700">{m.status === "failed" ? L("যায়নি: ", "Not sent: ") : ""}{m.error}</div>}
    </div>
  );
}

function Cover({ src, cls }: { src: string | null; cls: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className={`${cls} shrink-0 rounded bg-white object-contain`} /> : <span aria-hidden className={`${cls} grid shrink-0 place-items-center rounded bg-emerald-700 text-2xl text-white`}>📖</span>;
}

type Up = { key: string; name: string; type: "image" | "file"; src: string | null; url?: string };

/** পরে মনে করানো: ওই দিন সকাল ১০টায় চ্যাটটা "উত্তর বাকি"-তে উপরে আসে */
function Remind({ chat, busy, save }: { chat: ChatRow; busy: boolean; save: (o: { day: string; note: string } | null) => Promise<boolean> }) {
  const plus = (n: number) => new Date(Date.now() + n * 86400_000).toLocaleDateString("en-CA", { timeZone: TZ });
  const [day, setDay] = useState("");
  const [note, setNote] = useState("");
  const due = chat.remind_at && new Date(chat.remind_at).getTime() <= Date.now();
  if (chat.remind_at)
    return (
      <div className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-sm ${due ? "border-violet-400 bg-violet-100 text-violet-950" : "border-violet-200 bg-violet-50 text-violet-950"}`}>
        <div className="min-w-0"><b>⏰ {due ? L("আজ যোগাযোগের কথা", "Reminder due") : L(`মনে করাবে ${dayOf(chat.remind_at)}`, `Reminder on ${dayOf(chat.remind_at)}`)}</b>{chat.remind_note && <div className="break-words">{chat.remind_note}</div>}</div>
        <button type="button" disabled={busy} onClick={() => save(null)} className="btn-outline min-h-9 shrink-0 bg-white text-sm">{due ? L("✓ হয়েছে", "✓ Done") : L("বাদ দিন", "Remove")}</button>
      </div>
    );
  return (
    <details className="rounded-xl border border-gray-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">⏰ {L("পরে মনে করান", "Remind me later")}</summary>
      <form className="mt-2 space-y-2" onSubmit={async (e) => { e.preventDefault(); if (day && (await save({ day, note }))) { setDay(""); setNote(""); } }}>
        <div className="flex flex-wrap gap-1">
          {([[1, "কাল", "Tomorrow"], [3, "৩ দিন পর", "In 3 days"], [7, "৭ দিন পর", "In 7 days"]] as const).map(([n, b, e]) => <button key={n} type="button" onClick={() => setDay(plus(n))} aria-pressed={day === plus(n)} className={`min-h-8 rounded-full border px-2.5 text-xs ${day === plus(n) ? "border-brand bg-brand text-white" : "border-gray-300 hover:bg-gray-100"}`}>{L(b, e)}</button>)}
        </div>
        <input type="date" value={day} min={plus(1)} max={plus(365)} onChange={(e) => setDay(e.target.value)} className="input" aria-label={L("কোন দিন", "Date")} />
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="input" placeholder={L("কী মনে করাবে (ইচ্ছা হলে)", "What about (optional)")} aria-label={L("কী মনে করাবে", "Reminder note")} />
        <button disabled={busy || !day} className="btn-primary min-h-10 disabled:opacity-50">{L("ঠিক আছে", "Set reminder")}</button>
      </form>
    </details>
  );
}

/** নিজেদের নোট: উত্তরের ঘর থেকে আলাদা, যাতে ভুলে কাস্টমারের কাছে না যায় */
function Notes({ notes, busy, save }: { notes: Note[]; busy: boolean; save: (t: string) => Promise<boolean> }) {
  const [v, setV] = useState("");
  const [all, setAll] = useState(false);
  return (
    <form
      className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
      onSubmit={async (e) => {
        e.preventDefault();
        if (v.trim() && (await save(v.trim()))) setV("");
      }}
    >
      <h2 className="font-semibold">{L("নিজেদের নোট", "Internal notes")}</h2>
      {(all ? notes : notes.slice(0, 3)).map((n) => <div key={n.id} className="border-l-2 border-amber-400 pl-2"><div className="break-words whitespace-pre-wrap">{n.body}</div><div className="text-xs text-amber-900">{n.by ?? ""}, {dayOf(n.at)} {clock(n.at)}</div></div>)}
      {notes.length > 3 && <button type="button" onClick={() => setAll(!all)} className="min-h-8 text-xs font-semibold underline">{all ? L("কম দেখান", "Show less") : L(`আরও ${bn(notes.length - 3)}টা`, `${notes.length - 3} more`)}</button>}
      <div className="flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={2000} className="input min-w-0 flex-1" placeholder={L("কাস্টমার দেখবেন না", "The customer never sees this")} aria-label={L("নতুন নোট", "New note")} />
        <button disabled={busy || !v.trim()} className="btn-outline min-h-10 shrink-0 bg-white disabled:opacity-50">{L("রাখুন", "Save")}</button>
      </div>
    </form>
  );
}

function Customer({ chat, panel, run, busy, say }: { say: ((t: string) => void) | null; chat: ChatRow; panel: Panel | null; run: (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => Promise<boolean>; busy: boolean }) {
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
        <h2 className="font-semibold">{L("এটা কোন কাস্টমার?", "Which customer is this?")}</h2>
        {panel?.guess && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm">
            {L("চ্যাটে লেখা নম্বর মিলেছে:", "Phone number in chat matches:")} {panel.guess.phone}, <b>{panel.guess.name}</b>
            <button type="button" disabled={busy} onClick={() => link(panel.guess!.id)} className="btn-primary mt-2 flex! min-h-10">{L("হ্যাঁ, ইনিই", "Yes, link")}</button>
          </div>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={L("নাম বা মোবাইল লিখুন", "Name or phone")} aria-label={L("কাস্টমার খুঁজুন", "Find customer")} />
        {hits.map((h) => (
          <button key={h.id} type="button" disabled={busy} onClick={() => link(h.id)} className="block w-full rounded-lg border border-gray-200 px-3 py-2 text-left text-sm hover:bg-gray-50"><b>{h.name}</b><span className="block text-gray-600">{[h.phone, h.address].filter(Boolean).join(", ")}</span></button>
        ))}
        <p className="text-xs text-gray-600">{L("একবার বেছে দিলে পরের বার নিজে থেকেই চিনবে। নতুন হলে", "Link once and it is remembered. If new,")} <Link href="/contacts/new" className="text-brand hover:underline">{L("কাস্টমার যোগ করুন", "add the customer")}</Link>{L(", অথবা না বেছেও অর্ডার নেওয়া যায়।", ", or take the order without linking.")}</p>
      </div>
    );
  const bill = (x: Panel["sales"][number]) => (
        <div key={x.id} className="border-t border-gray-100 py-1.5">
          <Link href={`/sales/${x.id}`} className="block hover:bg-gray-50"><span className="flex justify-between"><span>{x.no}, {dayOf(x.date + "T12:00:00+06:00")}</span><b className="tabular-nums">{tk(x.total)}</b></span>{x.parcel && <span className="text-gray-600">{L("কুরিয়ার", "Courier")}: {x.parcel}</span>}</Link>
          {say && <button type="button" onClick={() => say(x.say)} className="mt-1 min-h-8 rounded-lg border border-gray-300 px-2.5 text-xs hover:bg-gray-50">{L("অর্ডারের খবর উত্তরে দিন", "Put status in reply")}</button>}
        </div>
  );
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div><Link href={`/reports/ledger?type=customer&id=${c.id}`} className="font-semibold text-brand hover:underline">{c.name}</Link><div className="text-gray-600">{c.phone}</div><div className="text-gray-600">{c.address}</div></div>
        <button type="button" disabled={busy} onClick={() => link(null)} className="shrink-0 text-xs text-gray-600 hover:underline">{L("বদলান", "Change")}</button>
      </div>
      <div className={`rounded-lg px-3 py-2 ${c.balance > 0.004 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>{c.balance > 0.004 ? L("এখন বাকি", "Balance due") : c.balance < -0.004 ? L("অগ্রিম জমা", "Advance paid") : L("কোনো বাকি নেই", "No balance due")}{Math.abs(c.balance) > 0.004 && <b className="block text-2xl tabular-nums">{tk(Math.abs(c.balance))}</b>}</div>
      {panel!.drafts.map((x) => <Link key={x.id} href={`/sales/new?draft=${x.id}`} className="flex justify-between rounded-lg bg-amber-50 px-3 py-2 hover:bg-amber-100"><span>{L("ড্রাফট", "Draft")} D-{x.id}, {bn(x.items)}{L("টা বই", " books")}</span><b>{tk(x.total)}</b></Link>)}
      {panel!.sales.length > 0 && <h3 className="pt-1 font-semibold">{L("শেষ কেনাকাটা", "Recent purchases")}</h3>}
      {panel!.sales.slice(0, 2).map(bill)}
      {panel!.sales.length > 2 && <details><summary className="cursor-pointer py-1 text-xs text-brand">{L(`আগের আরও ${bn(panel!.sales.length - 2)}টা`, `${panel!.sales.length - 2} earlier`)}</summary>{panel!.sales.slice(2).map(bill)}</details>}
    </div>
  );
}

type Line = { itemId: number; barcode: string | null; name: string; price: number; stock: number | null; qty: number };
function Order({ chat, panel, warehouses, canSend, picked, onPick, onDone }: { chat: ChatRow; panel: Panel | null; warehouses: Wh[]; canSend: boolean; picked: number[]; onPick: (itemId: number) => Promise<void>; onDone: (reply: string) => void }) {
  const [wh, setWh] = useState(warehouses[0]?.id ?? 0);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [to, setTo] = useState<{ name?: string; phone?: string; address?: string }>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [made, setMade] = useState(0);
  // যে দামে অর্ডারে বসবে (ওয়েবসাইটের দাম); একবার আনা দাম আবার আনতে হয় না
  const [cost, setCost] = useState<Record<string, { mrp: number; price: number }>>({});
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
  const custId = chat.customer_id;
  const asked = useRef(new Set<string>());
  useEffect(() => {
    // কাস্টমার বদলালে, ওয়েবসাইটে নেই এমন বইয়ের দাম বদলাতে পারে
    asked.current.clear();
    setCost({});
  }, [custId]);
  useEffect(() => {
    const need = [...hits.map((h) => ({ itemId: h.id, barcode: h.barcode })), ...lines].filter((x) => !asked.current.has(`${x.itemId}:${x.barcode}`)).map(({ itemId, barcode }) => ({ itemId, barcode }));
    if (!need.length) return;
    for (const x of need) asked.current.add(`${x.itemId}:${x.barcode}`);
    chatPrices(chat.id, need)
      .then((r) => setCost((o) => ({ ...o, ...Object.fromEntries(r.map((x) => [x.k, x])) })))
      .catch(() => need.forEach((x) => asked.current.delete(`${x.itemId}:${x.barcode}`)));
  }, [hits, lines, chat.id, custId]);
  const priceTag = (k: string, mrp: number) => {
    const p = cost[k];
    return p && p.price < p.mrp ? <><b>{tk(p.price)}</b> <s className="text-xs text-gray-500">{tk(p.mrp)}</s></> : <b>{tk(p?.price ?? mrp)}</b>;
  };
  const sum = Math.floor(Math.round(lines.reduce((a, l) => a + l.qty * (cost[`${l.itemId}:${l.barcode}`]?.price ?? l.price), 0) * 100) / 100);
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
      setErr(L("ড্রাফট তৈরি হয়েছে কি না বোঝা যায়নি। ড্রাফটের তালিকা দেখে নিন।", "Not sure the draft was created. Please check the drafts list."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 border-t border-gray-200 pt-4 text-sm">
      <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">{L("বই পাঠান বা অর্ডার নিন", "Send books or take an order")}</h2>{warehouses.length > 1 && <select value={wh} onChange={(e) => { setWh(Number(e.target.value)); setLines((ls) => ls.map((l) => ({ ...l, stock: null }))); }} className="input w-auto max-w-40" aria-label={L("কোন গুদামের স্টক", "Stock from warehouse")}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}</div>
      {made > 0 && <p className="rounded-lg bg-green-50 p-3 text-green-900">{L(`ড্রাফট D-${made} তৈরি। উত্তরের ঘরে লেখা বসানো আছে, দেখে পাঠান।`, `Draft D-${made} created. A reply is ready in the box, check and send it.`)} <Link href={`/sales/new?draft=${made}`} className="font-semibold underline">{L("ড্রাফট খুলে বিক্রি করুন", "Open draft")}</Link></p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={L("বইয়ের নাম, কোড বা বারকোড", "Book name, code or barcode")} aria-label={L("বই খুঁজুন", "Find book")} />
      {hits.length > 0 && <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">{hits.map((h) => <div key={`${h.id}:${h.barcode}`} className="border-b border-gray-100 last:border-0"><button type="button" onClick={() => add(h)} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-gray-50"><span>{h.nameBn || h.name}<span className="block text-xs text-gray-600">{h.publisher}</span></span><span className="shrink-0 text-right">{priceTag(`${h.id}:${h.barcode}`, Number(h.salePrice))}<span className={`block text-xs ${h.stock !== null && Number(h.stock) <= 0 ? "font-semibold text-red-700" : "text-gray-600"}`}>{h.stock === null ? "" : `${L("স্টক", "Stock")} ${bn(Number(h.stock))}`}</span></span></button><div className="flex gap-2 px-3 pb-2"><button type="button" onClick={() => add(h)} className="btn-outline min-h-9 text-sm">{L("+ অর্ডারে", "+ Add to order")}</button>{canSend && <button type="button" aria-pressed={picked.includes(h.id)} onClick={() => void onPick(h.id)} className={`${picked.includes(h.id) ? "btn-primary" : "btn-outline"} min-h-9 text-sm`}>{picked.includes(h.id) ? L("✓ কার্ড নেওয়া", "✓ Card added") : L("কার্ড পাঠান", "Send card")}</button>}</div></div>)}</div>}
      {lines.map((l, i) => (
        <div key={`${l.itemId}:${l.barcode}`} className="flex items-center gap-2 border-t border-gray-100 pt-2">
          <div className="min-w-0 flex-1">{l.name}<div className="text-xs text-gray-600">{priceTag(`${l.itemId}:${l.barcode}`, l.price)}{l.stock !== null && l.qty > l.stock && <b className="text-red-700">{L(", স্টকে", ", in stock")} {bn(l.stock)}</b>}</div></div>
          <input type="number" min={1} value={l.qty || ""} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, qty: Math.max(0, Math.floor(Number(e.target.value))) } : x)))} className="input w-16 text-center" aria-label={`${l.name}: ${L("কত কপি", "copies")}`} />
          <button type="button" onClick={() => setLines(lines.filter((_, k) => k !== i))} className="h-10 w-8 text-red-700" aria-label={`${L("বাদ দিন", "Remove")}: ${l.name}`}>✕</button>
        </div>
      ))}
      {lines.length > 0 && (
        <>
          <div className="flex justify-between border-t border-gray-200 pt-2 font-semibold"><span>{L("মোট (ডেলিভারি ছাড়া)", "Total (without delivery)")}</span><span className="tabular-nums">{tk(sum)}</span></div>
          <input value={name} onChange={(e) => setTo({ ...to, name: e.target.value })} className="input" placeholder={L("প্রাপকের নাম", "Recipient name")} aria-label={L("প্রাপকের নাম", "Recipient name")} />
          <input value={phone} onChange={(e) => setTo({ ...to, phone: e.target.value })} className="input" placeholder={L("মোবাইল", "Phone")} aria-label={L("মোবাইল", "Phone")} inputMode="tel" />
          <textarea value={address} onChange={(e) => setTo({ ...to, address: e.target.value })} className="input" rows={2} placeholder={L("ঠিকানা (পরে বিলেও লেখা যাবে)", "Address (can also be added on the bill)")} aria-label={L("ঠিকানা", "Address")} />
          <p className="text-xs text-gray-600">{L("এখানে ওয়েবসাইটের দাম দেখানো, ড্রাফটেও এটাই বসবে। কম দিতে চাইলে ড্রাফট খুলে ছাড় বদলান।", "The website price is applied. To give a lower price, open the draft and change the discount.")}</p>
          <button type="button" onClick={make} disabled={busy || lines.some((l) => !(l.qty > 0))} className="btn-primary min-h-11 w-full justify-center disabled:opacity-50">{busy ? L("হচ্ছে…", "Working…") : L("ড্রাফট অর্ডার বানান", "Create draft order")}</button>
        </>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-800">{err}</p>}
    </div>
  );
}
