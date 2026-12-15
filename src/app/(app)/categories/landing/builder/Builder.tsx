"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { SelOpt } from "@/components/SearchSelect";
import { MIME_EL, MIME_SEC, cmdOf, type Cmd, type Drag, type DropTo, type FromFrame, type Sel, type ToFrame } from "@/app/lp-frame/protocol";
import type { SavedLayout } from "@/lib/landing";
import { blankSec, PRESET_GROUPS, RATIOS, SECTION_PRESETS } from "@/lib/landing-presets";
import { cloneDoc, COL_FIELDS, dataNeeds, eachEl, EL_FIELDS, elDef, ELEMENTS, mainItem, newDoc, OPT_FIELDS, PALETTES, SEC_FIELDS, THEME_FIELDS, type Fld, type LpData, type LpDoc, type Props, type Sec, type Theme } from "@/lib/landing-shared";
import { deleteLayout, loadLandingData, saveLanding, saveLayout } from "../../landing-actions";
import { FieldList, type FieldCtx } from "./Fields";
import { MiniSec } from "./Mini";
import { addEl, addSecs, del, dropMove, dup, edit, elName, find, issues, move, secName, setRatio } from "./ops";

// ───────────────────────── Undo-সহ অবস্থা ─────────────────────────
type St = { doc: LpDoc; sel: Sel; past: LpDoc[]; future: LpDoc[]; tag: string; at: number };
type Ac = { a: "doc"; doc: LpDoc; sel?: Sel; tag?: string } | { a: "sel"; sel: Sel } | { a: "undo" } | { a: "redo" } | { a: "swap"; from: LpDoc; doc: LpDoc };
const keep = (d: LpDoc, s: Sel) => (find(d, s) ? s : null);
function reduce(s: St, x: Ac): St {
  switch (x.a) {
    case "sel":
      return { ...s, sel: x.sel, tag: "" };
    case "doc": {
      if (x.doc === s.doc) return x.sel === undefined ? s : { ...s, sel: x.sel };
      const now = Date.now();
      // একই ঘরে একটানা লিখলে এক Undo-তেই ফেরে
      const merge = x.tag && x.tag === s.tag && now - s.at < 1200;
      return { doc: x.doc, sel: x.sel === undefined ? s.sel : x.sel, past: merge ? s.past : [...s.past.slice(-79), s.doc], future: [], tag: x.tag ?? "", at: now };
    }
    case "undo": {
      const p = s.past[s.past.length - 1];
      return p ? { ...s, doc: p, past: s.past.slice(0, -1), future: [s.doc, ...s.future], sel: keep(p, s.sel), tag: "" } : s;
    }
    case "redo": {
      const [n, ...rest] = s.future;
      return n ? { ...s, doc: n, past: [...s.past, s.doc], future: rest, sel: keep(n, s.sel), tag: "" } : s;
    }
    case "swap":
      return s.doc === x.from ? { ...s, doc: x.doc } : s;
  }
}

type Tab = "add" | "tree" | "theme" | "page";
const DEVICES = [
  ["desktop", "laptop", "কম্পিউটার", 1280],
  ["tablet", "tablet", "ট্যাবলেট", 820],
  ["phone", "phone", "মোবাইল", 390],
] as const;

export function Builder({
  page,
  data: data0,
  layouts: layouts0,
  cats,
  camps,
  shopUrl,
  canDelete,
}: {
  page: { id: number; title: string; slug: string; rev: number; published: boolean; dirty: boolean; active: boolean; doc: LpDoc };
  data: LpData;
  layouts: SavedLayout[];
  cats: SelOpt[];
  camps: SelOpt[];
  shopUrl: string;
  canDelete: boolean;
}) {
  const [st, go] = useReducer(reduce, { doc: page.doc, sel: null, past: [], future: [], tag: "", at: 0 });
  const { doc, sel } = st;
  const [title, setTitle] = useState(page.title);
  const [slug, setSlug] = useState(page.slug);
  const [saved, setSaved] = useState({ doc: page.doc, title: page.title, slug: page.slug });
  const [live, setLive] = useState({ on: page.published && page.active, dirty: page.dirty });
  const rev = useRef(page.rev);
  const [data, setData] = useState(data0);
  const [layouts, setLayouts] = useState(layouts0);
  const [tab, setTab] = useState<Tab>(page.doc.secs.length ? "tree" : "add");
  const [dev, setDev] = useState<(typeof DEVICES)[number][0]>("desktop");
  const [pane, setPane] = useState<"left" | "mid" | "right">("mid");
  const [busy, setBusy] = useState<"" | "save" | "pub">("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [conflict, setConflict] = useState<boolean | null>(null);
  const [showIss, setShowIss] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(0);
  const [scroll, setScroll] = useState(0);
  const unsaved = doc !== saved.doc || title !== saved.title || slug !== saved.slug;
  const iss = useMemo(() => issues(doc, data), [doc, data]);

  const say = useCallback((ok: boolean, t: string) => setMsg({ ok, t }), []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.ok ? 3000 : 7000);
    return () => clearTimeout(t);
  }, [msg]);
  useEffect(() => {
    if (!unsaved) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [unsaved]);

  // বই/ক্যাম্পেইন বাছাই বদলালে তবেই নতুন ডাটা (লেখা বা রং বদলালে নয়)
  const need = useMemo(() => JSON.stringify(dataNeeds(doc)), [doc]);
  const got = useRef(need);
  const docRef = useRef(doc);
  docRef.current = doc;
  useEffect(() => {
    if (got.current === need) return;
    let on = true;
    const t = setTimeout(async () => {
      try {
        const d = await loadLandingData(JSON.stringify(docRef.current));
        if (!on) return;
        got.current = need;
        setData(d);
      } catch {
        if (on) say(false, "বইয়ের তথ্য আনা যায়নি — ইন্টারনেট সংযোগ দেখুন");
      }
    }, 350);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [need, say]);

  // ───── সেভ ─────
  const save = useCallback(
    async (publish: boolean, force = false) => {
      if (busy) return;
      setBusy(publish ? "pub" : "save");
      setConflict(null);
      const sent = doc;
      try {
        const r = await saveLanding(page.id, { title, slug, doc: JSON.stringify(sent), rev: rev.current }, publish, force);
        if (!r.ok) {
          if (r.conflict) setConflict(publish);
          else say(false, r.error);
          return;
        }
        rev.current = r.rev;
        go({ a: "swap", from: sent, doc: r.doc });
        setSaved({ doc: docRef.current === sent ? r.doc : sent, title, slug: r.slug });
        setSlug((x) => (x === slug ? r.slug : x));
        setLive((x) => (publish ? { on: true, dirty: false } : { ...x, dirty: true }));
        say(true, publish ? "পাবলিশ হয়েছে — ওয়েবসাইটে দেখা যাচ্ছে" : "সেভ হয়েছে (ওয়েবসাইটে এখনো বদলায়নি)");
      } catch {
        say(false, "সেভ হয়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন");
      } finally {
        setBusy("");
      }
    },
    [busy, doc, page.id, say, slug, title],
  );

  const run = useCallback(
    (c: Cmd) => {
      if (c === "save") return void save(false);
      if (c === "undo" || c === "redo") return go({ a: c });
      if (c === "esc") return go({ a: "sel", sel: null });
      if (!sel) return;
      if (c === "parent") {
        const a = find(doc, sel);
        if (a) go({ a: "sel", sel: sel.k === "e" ? { k: "c", id: a.col!.id } : { k: "s", id: a.sec.id } });
        return;
      }
      const r = c === "up" ? move(doc, sel, -1) : c === "down" ? move(doc, sel, 1) : c === "dup" ? dup(doc, sel) : del(doc, sel);
      go({ a: "doc", doc: r.doc, sel: r.sel });
    },
    [doc, save, sel],
  );
  const insert = useCallback(
    (d: Drag, to?: DropTo | null) => {
      const main = mainItem(doc);
      const at = to && "sec" in to ? to.sec : undefined;
      let r: { doc: LpDoc; sel: Sel } | null = null;
      if ("move" in d) r = dropMove(doc, d.move, to ?? null);
      else if ("el" in d) r = addEl(doc, d.el, sel, to, main);
      else if ("ratio" in d) r = addSecs(doc, [blankSec(d.ratio)], sel, at);
      else if ("preset" in d) {
        const p = SECTION_PRESETS.find((x) => x.key === d.preset);
        if (p) r = addSecs(doc, [p.make(data.products[main] ?? null)], sel, at);
      } else {
        const l = layouts.find((x) => x.id === d.saved);
        if (l) r = addSecs(doc, cloneDoc(l.doc).secs, sel, at);
      }
      if (!r) return;
      if (r.doc === doc && !("move" in d)) return say(false, "আর জায়গা নেই — একটা পেইজে এর বেশি সেকশন দেওয়া যায় না");
      go({ a: "doc", doc: r.doc, sel: r.sel });
      if (!to) setScroll((n) => n + 1);
      setPane("mid");
    },
    [data.products, doc, layouts, say, sel],
  );

  // ───── ক্যানভাসের সাথে যোগাযোগ ─────
  const h = useRef({ run, insert, doc });
  h.current = { run, insert, doc };
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as FromFrame;
      if (m.lp === "ready") setReady((n) => n + 1);
      else if (m.lp === "sel") go({ a: "sel", sel: m.sel });
      else if (m.lp === "cmd") h.current.run(m.cmd);
      else if (m.lp === "drop") h.current.insert(m.drag, m.to);
      else if (m.lp === "rich") {
        setPane("right");
        setTimeout(() => document.getElementById("lp-rich")?.focus(), 80);
      } else if (m.lp === "text") {
        const a = find(h.current.doc, { k: "e", id: m.id });
        if (a?.el && a.el.p.text !== m.text) go({ a: "doc", doc: edit(h.current.doc, (c) => void (find(c, { k: "e", id: m.id })!.el!.p.text = m.text)) });
      }
    };
    const key = (e: KeyboardEvent) => {
      const c = cmdOf(e);
      // প্যানেলের বোতামে ফোকাস থাকা অবস্থায় Delete চাপলে যেন এলিমেন্ট না মোছে
      if (!c || (c === "del" && e.target !== document.body)) return;
      e.preventDefault();
      h.current.run(c);
    };
    window.addEventListener("message", on);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("message", on);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // ক্যানভাস সবসময় আসল মাপে (কম্পিউটার = কমপক্ষে ১২৮০px), জায়গা কম হলে ছোট করে দেখানো
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.innerWidth < 1024) setDev("phone");
  }, []);
  const [room, setRoom] = useState({ w: 800, h: 700 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const o = new ResizeObserver(() => el.clientWidth && setRoom({ w: el.clientWidth, h: el.clientHeight }));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const view = useMemo(() => {
    const want = DEVICES.find(([k]) => k === dev)![3];
    const w = dev === "desktop" ? Math.max(want, room.w) : want;
    const k = Math.min(1, room.w / w);
    return { w, h: room.h / k, k, x: Math.max(0, (room.w - w * k) / 2) };
  }, [dev, room]);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ lp: "state", doc, data, sel, scroll, zoom: view.k } satisfies ToFrame, window.location.origin);
  }, [doc, data, sel, scroll, ready, view.k]);

  const pick = (s: Sel) => {
    go({ a: "sel", sel: s });
    setScroll((n) => n + 1);
  };
  const images = useMemo(() => {
    const out = new Set<string>();
    const add = (v: unknown) => typeof v === "string" && v && out.add(v);
    doc.secs.forEach((s) => add(s.s.img));
    eachEl(doc, (e) => {
      add(e.p.src);
      if (Array.isArray(e.p.items)) (e.p.items as Props[]).forEach((x) => x && typeof x === "object" && (add(x.src), add(x.img)));
    });
    return [...out].filter((x) => /^(https?:|\/)/.test(x));
  }, [doc]);
  const ctx: FieldCtx = { doc, cats, camps, images };
  const patch = (tag: string, f: (c: LpDoc) => void) => go({ a: "doc", doc: edit(doc, f), tag });
  const cur = find(doc, sel);
  const link = `${shopUrl}/lp/${saved.slug}`;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#e9ebef] text-gray-900">
      {/* উপরের বার */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-300 bg-white px-3 py-2">
        <Link
          href="/categories/landing"
          onClick={(e) => {
            if (unsaved && !window.confirm("সেভ না করা বদল হারিয়ে যাবে। তবু বের হবেন?")) e.preventDefault();
          }}
          className="btn-outline"
        >
          ← সব পেইজ
        </Link>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} aria-label="পেইজের নাম" className="w-40 min-w-0 flex-1 rounded-md border border-transparent px-2 py-1.5 font-semibold hover:border-gray-300 focus:border-brand focus:outline-none sm:max-w-64" />
        <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5" role="group" aria-label="কোন পর্দায় দেখবেন">
          {DEVICES.map(([k, ic, l]) => (
            <button key={k} type="button" onClick={() => setDev(k)} aria-pressed={dev === k} title={l} aria-label={l} className={`rounded-md px-2.5 py-1 ${dev === k ? "bg-white text-brand shadow-sm" : "text-gray-500"}`}>
              <i className={`bi bi-${ic}`} />
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <IconBtn icon="arrow-counterclockwise" l="আগের অবস্থায় (Ctrl+Z)" onClick={() => go({ a: "undo" })} disabled={!st.past.length} />
          <IconBtn icon="arrow-clockwise" l="আবার করুন (Ctrl+Y)" onClick={() => go({ a: "redo" })} disabled={!st.future.length} />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {iss.length > 0 && (
            <div className="relative">
              <button type="button" onClick={() => setShowIss(!showIss)} aria-expanded={showIss} className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-sm font-medium text-amber-900">
                ⚠ {iss.length.toLocaleString("bn-BD")}টা কাজ বাকি
              </button>
              {showIss && (
                <div className="absolute top-full right-0 z-20 mt-1 max-h-96 w-80 overflow-auto rounded-lg border border-gray-200 bg-white p-1 shadow-xl">
                  <p className="px-2 py-1.5 text-xs text-gray-500">এগুলো ঠিক না করলে ওয়েবসাইটে দেখাবে না বা কাজ করবে না।</p>
                  {iss.map((x, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (x.id) pick({ k: "e", id: x.id });
                        else setTab("page");
                        setShowIss(false);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-gray-100"
                    >
                      {x.text}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <span className={`text-xs ${unsaved ? "text-amber-700" : "text-gray-500"}`}>{unsaved ? "সেভ করা হয়নি" : !live.on ? "ড্রাফট" : live.dirty ? "সেভ আছে, পাবলিশ বাকি" : "পাবলিশ করা আছে"}</span>
          <a href={live.on && !live.dirty && !unsaved ? link : `/shop/lp/${saved.slug}?draft=1`} target="_blank" className="btn-outline" title={unsaved ? "সর্বশেষ সেভ করা অবস্থা দেখাবে" : undefined}>
            দেখুন ↗
          </a>
          <button type="button" onClick={() => save(false)} disabled={Boolean(busy) || !unsaved} className="btn-outline disabled:opacity-50">
            {busy === "save" ? "সেভ হচ্ছে…" : "সেভ"}
          </button>
          <button type="button" onClick={() => save(true)} disabled={Boolean(busy) || (!unsaved && live.on && !live.dirty)} className="btn-primary disabled:opacity-50">
            {busy === "pub" ? "পাবলিশ হচ্ছে…" : "🚀 পাবলিশ"}
          </button>
        </div>
      </header>
      {conflict !== null && (
        <div className="flex flex-wrap items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800" role="alert">
          এই পেইজটা অন্য ট্যাব বা অন্য কেউ এর মধ্যে বদলে সেভ করেছে।
          <button type="button" onClick={() => save(conflict, true)} className="btn-danger">
            আমারটাই রাখুন
          </button>
          <button type="button" onClick={() => window.location.reload()} className="btn-outline">
            নতুনটা লোড করুন (আমার বদল বাদ)
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* বাঁ প্যানেল */}
        <aside className={`${pane === "left" ? "flex" : "hidden"} w-full flex-col border-r border-gray-300 bg-white lg:flex lg:w-72`}>
          <div className="flex border-b border-gray-200" role="tablist">
            {(
              [
                ["add", "যোগ করুন"],
                ["tree", "সাজানো"],
                ["theme", "থিম"],
                ["page", "পেইজ"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 border-b-2 px-1 py-2.5 text-sm whitespace-nowrap ${tab === k ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600"}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {tab === "add" && (
              <AddPanel
                th={doc.theme}
                layouts={layouts}
                insert={insert}
                canDelete={canDelete}
                drop={async (id) => {
                  if (!window.confirm("এই লেআউটটা তালিকা থেকে মুছবেন? আগে যে পেইজে বসিয়েছেন সেখানে থাকবে।")) return;
                  await deleteLayout(id);
                  setLayouts((l) => l.filter((x) => x.id !== id));
                }}
              />
            )}
            {tab === "tree" && <Tree doc={doc} sel={sel} pick={pick} insert={insert} />}
            {tab === "theme" && <ThemePanel doc={doc} ctx={ctx} patch={patch} />}
            {tab === "page" && (
              <div className="space-y-5">
                <div>
                  <label htmlFor="lp-slug" className="label">
                    পেইজের লিংক
                  </label>
                  <input id="lp-slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 110))} className="input font-mono" />
                  <p className="mt-1 text-xs break-all text-gray-500">
                    {shopUrl}/lp/{slug || "…"}
                  </p>
                  {live.on && slug !== saved.slug && <p className="mt-1 text-xs text-amber-700">পেইজটা চালু আছে — লিংক বদলালে আগে শেয়ার করা লিংক আর খুলবে না।</p>}
                </div>
                <FieldList fields={OPT_FIELDS} p={doc.opts} set={(k, v) => patch(`o-${k}`, (c) => void (c.opts[k] = v))} ctx={ctx} />
                <SaveAs
                  label="পুরো পেইজটা টেমপ্লেট হিসেবে রাখুন"
                  hint="পরে নতুন পেইজ বানাতে এটা দিয়েই শুরু করা যাবে"
                  name0={title}
                  onSave={async (nm) => {
                    const r = await saveLayout(nm, "page", JSON.stringify(doc));
                    if (r.layout) setLayouts((l) => [r.layout!, ...l]);
                    say(Boolean(r.layout), r.error ?? "টেমপ্লেট রাখা হয়েছে — নতুন পেইজ বানানোর সময় পাবেন");
                  }}
                />
              </div>
            )}
          </div>
        </aside>

        {/* ক্যানভাস */}
        <main className={`${pane === "mid" ? "flex" : "hidden"} min-w-0 flex-1 justify-center overflow-auto p-2 lg:flex lg:p-3`} onClick={(e) => e.target === e.currentTarget && go({ a: "sel", sel: null })}>
          <div ref={stage} className="relative h-full w-full">
            <iframe
              ref={frame}
              src="/lp-frame"
              title="পেইজের ক্যানভাস"
              className="absolute top-0 origin-top-left rounded-md border border-gray-300 bg-white shadow-sm"
              style={{ width: view.w, height: view.h, left: view.x, transform: `scale(${view.k})` }}
            />
          </div>
        </main>

        {/* ডান প্যানেল */}
        <aside className={`${pane === "right" ? "flex" : "hidden"} w-full flex-col border-l border-gray-300 bg-white lg:flex lg:w-80`}>
          {cur ? (
            <Inspector
              key={sel!.id}
              cur={cur}
              sel={sel!}
              ctx={ctx}
              patch={patch}
              run={run}
              pick={pick}
              ratio={(w) => go({ a: "doc", doc: setRatio(doc, cur.sec.id, w) })}
              keep={async (s, nm) => {
                const r = await saveLayout(nm, "section", JSON.stringify(newDoc([s], doc.theme)));
                if (r.layout) setLayouts((l) => [r.layout!, ...l]);
                say(Boolean(r.layout), r.error ?? "\"আমার লেআউট\"-এ রাখা হয়েছে");
              }}
            />
          ) : (
            <div className="space-y-3 p-5 text-sm leading-relaxed text-gray-600">
              <p className="font-semibold text-gray-900">কিছু বাছা নেই</p>
              <p>মাঝের পেইজে যেকোনো লেখা, ছবি বা বোতামে চাপ দিন। এখানে তার সব সেটিং আসবে।</p>
              <p>শিরোনাম বা বোতামে ডাবল-ক্লিক করলে সেখানেই লেখা বদলানো যায়।</p>
              <p>বাঁ পাশের &quot;যোগ করুন&quot; থেকে জিনিস টেনে পেইজের যেকোনো জায়গায় ছাড়তে পারেন।</p>
            </div>
          )}
        </aside>
      </div>

      {/* ছোট পর্দায় প্যানেল বদল */}
      <nav className="flex border-t border-gray-300 bg-white lg:hidden">
        {(
          [
            ["left", "যোগ / থিম"],
            ["mid", "পেইজ"],
            ["right", cur ? "সেটিং ●" : "সেটিং"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setPane(k)} aria-pressed={pane === k} className={`flex-1 py-3 text-sm ${pane === k ? "font-semibold text-brand" : "text-gray-600"}`}>
            {l}
          </button>
        ))}
      </nav>
      {msg && (
        <div role="status" className={`fixed bottom-16 left-1/2 z-[70] max-w-[90vw] -translate-x-1/2 rounded-lg px-4 py-2.5 text-sm text-white shadow-xl lg:bottom-6 ${msg.ok ? "bg-green-700" : "bg-red-700"}`}>
          {msg.t}
        </div>
      )}
    </div>
  );
}

function IconBtn({ icon, l, onClick, disabled }: { icon: string; l: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={l} aria-label={l} onClick={onClick} disabled={disabled} className="grid h-8 w-8 place-items-center rounded-md text-gray-700 hover:bg-gray-100 disabled:opacity-30">
      <i className={`bi bi-${icon}`} />
    </button>
  );
}
const drag = (kind: "el" | "sec", d: Drag) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => {
    e.dataTransfer.setData(kind === "sec" ? MIME_SEC : MIME_EL, JSON.stringify(d));
    e.dataTransfer.effectAllowed = "copyMove";
  },
});

// ───────────────────────── যোগ করুন ─────────────────────────
const EL_GROUPS = [
  ["basic", "সাধারণ"],
  ["book", "বই ও অর্ডার"],
  ["promo", "প্রচার"],
] as const;
function AddPanel({ th, layouts, insert, drop, canDelete }: { th: Theme; layouts: SavedLayout[]; canDelete: boolean; insert: (d: Drag) => void; drop: (id: number) => void }) {
  const [view, setView] = useState<"sec" | "el">("sec");
  // টেমপ্লেটের id প্রতিবার নতুন হয়, তাই ছবির জন্য একবারই বানানো
  const minis = useMemo(() => SECTION_PRESETS.map((p) => ({ ...p, sec: p.make(null) })), []);
  const tile = (key: string | number, label: string, d: Drag, pic: ReactNode, extra?: ReactNode) => (
    <div key={key} className="group relative">
      <button type="button" onClick={() => insert(d)} {...drag("sec", d)} className="block w-full overflow-hidden rounded-lg border border-gray-200 text-left hover:border-brand hover:shadow-md" title="চাপলে যোগ হবে, টেনেও নেওয়া যায়">
        {pic}
        <span className="block border-t border-gray-200 bg-white px-2 py-1.5 text-xs">{label}</span>
      </button>
      {extra}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5">
        {(
          [
            ["sec", "সেকশন"],
            ["el", "এলিমেন্ট"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`flex-1 rounded-md py-1.5 text-sm ${view === k ? "bg-white font-semibold text-brand shadow-sm" : "text-gray-600"}`}>
            {l}
          </button>
        ))}
      </div>
      {view === "el"
        ? EL_GROUPS.map(([g, l]) => (
            <section key={g}>
              <h3 className="mb-1.5 text-sm font-semibold">{l}</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {ELEMENTS.filter((e) => e.group === g).map((e) => (
                  <button key={e.t} type="button" onClick={() => insert({ el: e.t })} {...drag("el", { el: e.t })} className="flex cursor-grab flex-col items-center gap-1 rounded-lg border border-gray-200 px-1 py-2.5 text-center text-xs leading-tight hover:border-brand hover:text-brand">
                    <i className={`bi bi-${e.icon} text-xl leading-none`} />
                    {e.bn}
                  </button>
                ))}
              </div>
            </section>
          ))
        : PRESET_GROUPS.map((g, gi) => (
            <section key={g}>
              {gi === 1 && layouts.length > 0 && (
                <div className="mb-4">
                  <h3 className="mb-1.5 text-sm font-semibold">আমার লেআউট</h3>
                  <div className="space-y-2">
                    {layouts.map((l) =>
                      tile(
                        l.id,
                        l.kind === "page" ? `${l.name} (পুরো পেইজ)` : l.name,
                        { saved: l.id },
                        <span className="block max-h-28 overflow-hidden">
                          {l.doc.secs.slice(0, 4).map((s) => (
                            <MiniSec key={s.id} s={s} th={th} />
                          ))}
                        </span>,
                        canDelete && (
                          <button type="button" onClick={() => drop(l.id)} aria-label={`${l.name} মুছুন`} className="absolute top-1 right-1 grid h-6 w-6 place-items-center rounded bg-white/90 text-xs text-gray-500 shadow hover:text-red-600">
                          ✕
                        </button>
                        ),
                      ),
                    )}
                  </div>
                </div>
              )}
              <h3 className="mb-1.5 text-sm font-semibold">{g}</h3>
              {gi === 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {RATIOS.map((r) => (
                    <button key={r.bn} type="button" onClick={() => insert({ ratio: r.w })} {...drag("sec", { ratio: r.w })} className="rounded-lg border border-gray-200 p-2 text-xs hover:border-brand hover:text-brand">
                      <RatioPic w={r.w} />
                      {r.bn}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">{minis.filter((p) => p.group === g).map((p) => tile(p.key, p.bn, { preset: p.key }, <MiniSec s={p.sec} th={th} />))}</div>
              )}
            </section>
          ))}
    </div>
  );
}
const RatioPic = ({ w }: { w: number[] }) => (
  <span className="mb-1.5 grid h-6 gap-0.5" style={{ gridTemplateColumns: w.map((x) => `${x}fr`).join(" ") }}>
    {w.map((_, i) => (
      <span key={i} className="rounded-sm bg-gray-300" />
    ))}
  </span>
);

// ───────────────────────── সাজানো (স্তর) ─────────────────────────
function Tree({ doc, sel, pick, insert }: { doc: LpDoc; sel: Sel; pick: (s: Sel) => void; insert: (d: Drag, to: DropTo) => void }) {
  const here = find(doc, sel)?.sec.id ?? null;
  const [shut, setShut] = useState<Set<string>>(new Set(doc.secs.map((s) => s.id)));
  const [hot, setHot] = useState("");
  // ক্যানভাসে কিছু বাছলে তার সেকশন এখানে খুলে যায়
  useEffect(() => {
    if (here) setShut((x) => (x.has(here) ? new Set([...x].filter((y) => y !== here)) : x));
  }, [here]);
  const zone = (key: string, mime: string, to: DropTo) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(mime)) return;
      e.preventDefault();
      e.stopPropagation();
      setHot(key);
    },
    onDragLeave: () => setHot((x) => (x === key ? "" : x)),
    onDrop: (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData(mime);
      setHot("");
      if (!raw) return;
      e.preventDefault();
      e.stopPropagation();
      insert(JSON.parse(raw) as Drag, to);
    },
  });
  const row = (on: boolean) => `flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${on ? "bg-brand text-white" : "hover:bg-gray-100"}`;
  if (!doc.secs.length) return <p className="text-sm text-gray-500">পেইজটা খালি। &quot;যোগ করুন&quot; থেকে শুরু করুন।</p>;
  return (
    <div>
      <p className="mb-2 text-xs text-gray-500">ধরে টেনে ক্রম বদলান। চাপলে পেইজে সেটা দেখাবে।</p>
      {doc.secs.map((s, si) => {
        const open = !shut.has(s.id);
        return (
          <div key={s.id} {...zone(`s${s.id}`, MIME_SEC, { sec: si })} className={`border-t-2 ${hot === `s${s.id}` ? "border-orange-500" : "border-transparent"}`}>
            <div className="flex items-center">
              <button type="button" onClick={() => setShut((x) => new Set(open ? [...x, s.id] : [...x].filter((y) => y !== s.id)))} aria-expanded={open} aria-label="ভেতরের জিনিস দেখান" className="px-1 text-xs text-gray-400">
                <i className={`bi bi-chevron-${open ? "down" : "right"}`} />
              </button>
              <button type="button" {...drag("sec", { move: s.id })} onClick={() => pick({ k: "s", id: s.id })} className={`${row(sel?.id === s.id)} font-medium`}>
                <span className="truncate">{secName(s, si)}</span>
                {Boolean(s.s.hide) && <i className="bi bi-eye-slash ml-auto text-xs opacity-60" />}
              </button>
            </div>
            {open &&
              s.cols.map((c, ci) => (
                <div key={c.id} {...zone(`c${c.id}`, MIME_EL, { col: c.id, at: c.els.length })} className={`ml-5 border-l pl-1.5 ${hot === `c${c.id}` ? "border-orange-500 bg-orange-50" : "border-gray-200"}`}>
                  {s.cols.length > 1 && (
                    <button type="button" onClick={() => pick({ k: "c", id: c.id })} className={`${row(sel?.id === c.id)} !py-1 text-xs ${sel?.id === c.id ? "" : "text-gray-500"}`}>
                      কলাম {(ci + 1).toLocaleString("bn-BD")}
                    </button>
                  )}
                  {c.els.map((e, ei) => (
                    <div key={e.id} {...zone(`e${e.id}`, MIME_EL, { col: c.id, at: ei })} className={`border-t-2 ${hot === `e${e.id}` ? "border-orange-500" : "border-transparent"}`}>
                      <button type="button" {...drag("el", { move: e.id })} onClick={() => pick({ k: "e", id: e.id })} className={`${row(sel?.id === e.id)} !py-1`}>
                        <i className={`bi bi-${elDef(e.t)?.icon} flex-none opacity-60`} />
                        <span className="truncate">{elName(e)}</span>
                      </button>
                    </div>
                  ))}
                  {!c.els.length && <p className="px-2 py-1 text-xs text-gray-400">খালি</p>}
                </div>
              ))}
          </div>
        );
      })}
      <div {...zone("end", MIME_SEC, { sec: doc.secs.length })} className={`h-8 border-t-2 ${hot === "end" ? "border-orange-500" : "border-transparent"}`} />
    </div>
  );
}

// ───────────────────────── থিম ─────────────────────────
function ThemePanel({ doc, ctx, patch }: { doc: LpDoc; ctx: FieldCtx; patch: (tag: string, f: (c: LpDoc) => void) => void }) {
  const th = doc.theme;
  const COLORS = ["pr", "ac", "bg", "sf", "tx", "mu"] as const;
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-1.5 text-sm font-semibold">রেডি রং</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {PALETTES.map((p) => {
            const on = COLORS.every((k) => th[k].toLowerCase() === p[k].toLowerCase());
            return (
              <button key={p.name} type="button" aria-pressed={on} onClick={() => patch("", (c) => COLORS.forEach((k) => (c.theme[k] = p[k])))} className={`overflow-hidden rounded-lg border text-left text-xs ${on ? "border-brand ring-2 ring-brand" : "border-gray-200 hover:border-gray-400"}`}>
                <span className="flex h-8" aria-hidden="true">
                  <span className="flex-[3]" style={{ background: p.pr }} />
                  <span className="flex-[2]" style={{ background: p.ac }} />
                  <span className="flex-[2]" style={{ background: p.sf }} />
                  <span className="flex-1" style={{ background: p.tx }} />
                </span>
                <span className="block px-2 py-1.5">{p.name}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold">নিজের মতো রং</h3>
        <div className="space-y-2">
          {THEME_FIELDS.filter((f) => f.t === "color").map((f) => (
            <label key={f.k} className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="color" value={String(th[f.k as "pr"])} onChange={(e) => patch(`t-${f.k}`, (c) => void (c.theme[f.k as "pr"] = e.target.value))} className="h-8 w-11 flex-none cursor-pointer rounded border border-gray-300 bg-white p-0.5" />
              {f.l}
            </label>
          ))}
        </div>
      </section>
      <FieldList fields={THEME_FIELDS.filter((f) => f.t !== "color")} p={th as unknown as Props} set={(k, v) => patch(`t-${k}`, (c) => void ((c.theme as unknown as Props)[k] = v))} ctx={ctx} />
    </div>
  );
}

// ───────────────────────── ডান পাশের সেটিং ─────────────────────────
function Inspector({
  cur,
  sel,
  ctx,
  patch,
  run,
  pick,
  ratio,
  keep,
}: {
  cur: NonNullable<ReturnType<typeof find>>;
  sel: NonNullable<Sel>;
  ctx: FieldCtx;
  patch: (tag: string, f: (c: LpDoc) => void) => void;
  run: (c: Cmd) => void;
  pick: (s: Sel) => void;
  ratio: (w: number[]) => void;
  keep: (s: Sec, name: string) => Promise<void>;
}) {
  const { sec, col, el } = cur;
  const def = el ? elDef(el.t) : undefined;
  const body = (def?.f ?? []).filter((f) => !f.look);
  const look = (def?.f ?? []).filter((f) => f.look);
  const [tab, setTab] = useState<"body" | "look">("body");
  const si = ctx.doc.secs.indexOf(sec);
  const set = (where: "p" | "s") => (k: string, v: unknown) =>
    patch(`${sel.id}-${where}-${k}`, (c) => {
      const a = find(c, sel)!;
      if (a.el) a.el[where][k] = v;
      else (a.col ?? a.sec).s[k] = v;
    });
  const crumb = (s: Sel, l: string, on: boolean) => (
    <button type="button" onClick={() => pick(s)} disabled={on} className={`max-w-32 truncate ${on ? "font-semibold text-gray-900" : "text-brand hover:underline"}`}>
      {l}
    </button>
  );
  const F = (fields: readonly Fld[], p: Props, where: "p" | "s") => <FieldList fields={fields} p={p} set={set(where)} ctx={ctx} />;
  return (
    <>
      <div className="border-b border-gray-200 px-3 pt-2.5 pb-2">
        <div className="flex items-center gap-1.5 text-sm">
          {crumb({ k: "s", id: sec.id }, secName(sec, si), sel.k === "s")}
          {col && (
            <>
              <span className="text-gray-400">›</span>
              {crumb({ k: "c", id: col.id }, `কলাম ${(cur.ci! + 1).toLocaleString("bn-BD")}`, sel.k === "c")}
            </>
          )}
          {el && (
            <>
              <span className="text-gray-400">›</span>
              {crumb(sel, def?.bn ?? "", true)}
            </>
          )}
        </div>
        <div className="-ml-1.5 flex gap-0.5 pt-1">
          <IconBtn icon={sel.k === "c" ? "arrow-left" : "arrow-up"} l={sel.k === "c" ? "বাঁয়ে সরান" : "উপরে সরান"} onClick={() => run("up")} />
          <IconBtn icon={sel.k === "c" ? "arrow-right" : "arrow-down"} l={sel.k === "c" ? "ডানে সরান" : "নিচে সরান"} onClick={() => run("down")} />
          <IconBtn icon="copy" l="কপি (Ctrl+D)" onClick={() => run("dup")} />
          <IconBtn icon="trash3" l="মুছুন (Delete)" onClick={() => run("del")} />
        </div>
      </div>
      {el && (
        <div className="flex border-b border-gray-200" role="tablist">
          {(
            [
              ["body", "লেখা ও তথ্য"],
              ["look", "চেহারা"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 border-b-2 py-2 text-sm ${tab === k ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600"}`}>
              {l}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-16">
        {el && tab === "body" && F(body, el.p, "p")}
        {el && tab === "look" && (
          <div className="space-y-5">
            {look.length > 0 && F(look, el.p, "p")}
            <h3 className={`text-sm font-semibold ${look.length ? "border-t border-gray-200 pt-4" : ""}`}>জায়গা ও ফাঁকা</h3>
            {F(EL_FIELDS, el.s, "s")}
          </div>
        )}
        {!el && col && (
          <div className="space-y-5">
            {sec.cols.length > 1 && (
              <div>
                <label htmlFor="lp-colw" className="label">
                  অন্য কলামের তুলনায় চওড়া
                </label>
                <input id="lp-colw" type="range" min={1} max={6} step={0.1} value={col.w} onChange={(e) => patch(`${col.id}-w`, (c) => void (find(c, sel)!.col!.w = Number(e.target.value)))} className="w-full accent-brand" />
              </div>
            )}
            {F(COL_FIELDS, col.s, "s")}
          </div>
        )}
        {!el && !col && (
          <div className="space-y-5">
            <div>
              <span className="label">কলামের ভাগ</span>
              <div className="grid grid-cols-5 gap-1">
                {RATIOS.map((r) => {
                  const on = r.w.length === sec.cols.length && r.w.every((x, i) => x === sec.cols[i].w);
                  return (
                    <button key={r.bn} type="button" title={r.bn} aria-label={r.bn} aria-pressed={on} onClick={() => ratio(r.w)} className={`rounded border px-1 pt-1.5 ${on ? "border-brand bg-brand-light" : "border-gray-200 hover:border-gray-400"}`}>
                      <RatioPic w={r.w} />
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-gray-500">কলাম কমালে ভেতরের জিনিস শেষ কলামে চলে যায়, মোছে না।</p>
            </div>
            <div>
              <label htmlFor="lp-sname" className="label">
                সেকশনের নাম (শুধু আপনি দেখবেন)
              </label>
              <input id="lp-sname" value={sec.name} maxLength={80} onChange={(e) => patch(`${sec.id}-n`, (c) => void (find(c, sel)!.sec.name = e.target.value))} placeholder={secName(sec, si)} className="input" />
            </div>
            {F(SEC_FIELDS, sec.s, "s")}
            <SaveAs label={`এই সেকশনটা "আমার লেআউট"-এ রাখুন`} hint="পরে যেকোনো পেইজে এক চাপে বসানো যাবে" name0={secName(sec, si)} onSave={(nm) => keep(sec, nm)} />
          </div>
        )}
      </div>
    </>
  );
}

function SaveAs({ label, hint, name0, onSave }: { label: string; hint: string; name0: string; onSave: (name: string) => Promise<void> }) {
  const [nm, setNm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (nm === null)
    return (
      <div className="border-t border-gray-200 pt-4">
        <button type="button" onClick={() => setNm(name0)} className="btn-outline w-full justify-center">
          ☆ {label}
        </button>
        <p className="mt-1 text-xs text-gray-500">{hint}</p>
      </div>
    );
  return (
    <form
      className="space-y-2 border-t border-gray-200 pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSave(nm);
          setNm(null);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="label">
        কী নামে রাখবেন
        <input value={nm} onChange={(e) => setNm(e.target.value)} maxLength={120} autoFocus required className="input mt-1 font-normal" />
      </label>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>
          {busy ? "রাখা হচ্ছে…" : "রাখুন"}
        </button>
        <button type="button" onClick={() => setNm(null)} className="btn-outline">
          বাদ দিন
        </button>
      </div>
    </form>
  );
}
