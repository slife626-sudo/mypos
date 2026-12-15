"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { elDef, type LpData, type LpDoc } from "@/lib/landing-shared";
import { LandingView } from "../shop/_lp/Render";
import { cmdOf, MIME_EL, MIME_SEC, type Cmd, type Drag, type DropTo, type FromFrame, type Sel, type ToFrame } from "./protocol";

type Box = { x: number; y: number; w: number; h: number };
const send = (m: FromFrame) => window.parent.postMessage(m, window.location.origin);
const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
};
const nodeOf = (s: Sel) => (s ? document.querySelector<HTMLElement>(`[data-${s.k}="${s.id}"]`) : null);
/** ক্যানভাসেই ডাবল-ক্লিক করে লেখা বদলানো যায় */
const INLINE = ["heading", "badge", "button"];

export function Frame() {
  const [st, setSt] = useState<{ doc: LpDoc; data: LpData; sel: Sel; zoom: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [line, setLine] = useState<Box | null>(null);
  const [typing, setTyping] = useState<{ id: string; box: Box; text: string; css: React.CSSProperties } | null>(null);
  const scroll = useRef(0);
  const sel = st?.sel ?? null;

  useEffect(() => {
    if (window.parent === window) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const m = e.data as ToFrame;
      if (m?.lp !== "state") return;
      clearInterval(hail);
      setSt({ doc: m.doc, data: m.data, sel: m.sel, zoom: m.zoom });
      // প্যানেল থেকে বাছলে (বা নতুন কিছু যোগ হলে) সেখানে স্ক্রল
      if (m.scroll !== scroll.current) {
        scroll.current = m.scroll;
        setTimeout(() => nodeOf(m.sel)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
      }
    };
    window.addEventListener("message", on);
    send({ lp: "ready" });
    // ক্যানভাস বিল্ডারের আগে তৈরি হয়ে গেলে প্রথম বার্তা কেউ শোনে না — উত্তর না আসা পর্যন্ত আবার
    const hail = setInterval(() => send({ lp: "ready" }), 250);
    return () => {
      clearInterval(hail);
      window.removeEventListener("message", on);
    };
  }, []);

  // বাছাই করা জিনিসের চারপাশে দাগ — মাপ বদলালে (ছবি লোড, ফন্ট) সাথে সাথে
  const measure = useCallback(() => {
    const n = nodeOf(sel);
    setBox((b) => {
      const x = n ? boxOf(n) : null;
      return b && x && b.x === x.x && b.y === x.y && b.w === x.w && b.h === x.h ? b : x;
    });
  }, [sel]);
  useLayoutEffect(measure);
  useEffect(() => {
    const o = new ResizeObserver(measure);
    o.observe(document.body);
    return () => o.disconnect();
  }, [measure]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const cmd = cmdOf(e);
      if (!cmd) return;
      e.preventDefault();
      send({ lp: "cmd", cmd });
    };
    const inBar = (e: Event) => e.target instanceof Element && Boolean(e.target.closest(".lpx"));
    const click = (e: MouseEvent) => {
      if (inBar(e)) return;
      // ক্যানভাসে লিংক, বোতাম, ফর্ম কাজ করে না — শুধু বাছাই হয়
      e.preventDefault();
      e.stopPropagation();
      const t = e.target as Element;
      const el = t.closest<HTMLElement>("[data-e]");
      if (el) return send({ lp: "sel", sel: { k: "e", id: el.dataset.e! } });
      const c = t.closest<HTMLElement>("[data-c]");
      if (c) return send({ lp: "sel", sel: { k: "c", id: c.dataset.c! } });
      const s = t.closest<HTMLElement>("[data-s]");
      send({ lp: "sel", sel: s ? { k: "s", id: s.dataset.s! } : null });
    };
    const down = (e: MouseEvent) => {
      if (inBar(e)) return;
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.focus();
    };
    const submit = (e: Event) => e.preventDefault();
    window.addEventListener("keydown", key);
    document.addEventListener("click", click, true);
    document.addEventListener("mousedown", down, true);
    document.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("click", click, true);
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("submit", submit, true);
    };
  }, []);

  const dbl = (e: React.MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-e]");
    if (!el || !st) return;
    const t = el.dataset.t ?? "";
    if (t === "text") return send({ lp: "rich" });
    if (!INLINE.includes(t)) return;
    const item = st.doc.secs.flatMap((s) => s.cols.flatMap((c) => c.els)).find((x) => x.id === el.dataset.e);
    const node = el.firstElementChild as HTMLElement | null;
    if (!item || !node) return;
    const cs = getComputedStyle(node);
    const b = boxOf(t === "heading" ? el : node);
    setTyping({
      id: item.id,
      box: b,
      text: String(item.p.text ?? ""),
      css: { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight as never, lineHeight: cs.lineHeight, textAlign: cs.textAlign as never, padding: t === "heading" ? 0 : cs.padding },
    });
  };
  const commit = () => {
    if (typing) send({ lp: "text", id: typing.id, text: typing.text });
    setTyping(null);
  };

  // ───── টেনে বসানো ─────
  const target = (e: React.DragEvent, kind: "el" | "sec"): { to: DropTo | null; line: Box | null } => {
    if (kind === "sec") {
      const secs = [...document.querySelectorAll<HTMLElement>("[data-s]")];
      let at = secs.findIndex((s) => {
        const r = s.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      });
      if (at < 0) at = secs.length;
      const ref = secs[at] ?? secs[secs.length - 1];
      const b = ref ? boxOf(ref) : { x: 0, y: 0, w: document.body.clientWidth, h: 0 };
      return { to: { sec: at }, line: { x: b.x + 4, y: (secs[at] ? b.y : b.y + b.h) - 3, w: b.w - 8, h: 6 } };
    }
    const t = e.target as Element;
    const col = t.closest<HTMLElement>("[data-c]") ?? t.closest("[data-s]")?.querySelector<HTMLElement>("[data-c]") ?? null;
    if (!col) return { to: null, line: null };
    const els = [...col.querySelectorAll<HTMLElement>(":scope > [data-e]")];
    let at = els.findIndex((x) => {
      const r = x.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    if (at < 0) at = els.length;
    const c = boxOf(col);
    const y = els[at] ? boxOf(els[at]).y - 6 : els.length ? boxOf(els[els.length - 1]).y + boxOf(els[els.length - 1]).h + 4 : c.y + 4;
    return { to: { col: col.dataset.c!, at }, line: { x: c.x, y, w: c.w, h: 5 } };
  };
  const kindOf = (e: React.DragEvent) => (e.dataTransfer.types.includes(MIME_SEC) ? "sec" : e.dataTransfer.types.includes(MIME_EL) ? "el" : null);
  const over = (e: React.DragEvent) => {
    const kind = kindOf(e);
    if (!kind) return;
    e.preventDefault();
    setLine(target(e, kind).line);
  };
  const drop = (e: React.DragEvent) => {
    const kind = kindOf(e);
    setLine(null);
    if (!kind) return;
    e.preventDefault();
    try {
      const drag = JSON.parse(e.dataTransfer.getData(kind === "sec" ? MIME_SEC : MIME_EL)) as Drag;
      send({ lp: "drop", kind, drag, to: target(e, kind).to });
    } catch {
      /* অন্য কিছু টানা হয়েছে */
    }
  };

  if (!st) return <div className="lpx-blank">লোড হচ্ছে…</div>;
  // ক্যানভাস ছোট করে দেখালেও বাছাইয়ের বার যেন পড়ার মতো থাকে
  const up = 1 / (st.zoom || 1);
  const cmd = (c: Cmd) => send({ lp: "cmd", cmd: c });
  const label = !sel ? "" : sel.k === "s" ? "সেকশন" : sel.k === "c" ? "কলাম" : (elDef(nodeOf(sel)?.dataset.t ?? "")?.bn ?? "এলিমেন্ট");
  return (
    <div onDoubleClick={dbl} onDragOver={over} onDrop={drop} onDragLeave={(e) => e.relatedTarget === null && setLine(null)} style={{ minHeight: "100vh", background: st.doc.theme.bg }}>
      {st.doc.secs.length ? (
        <LandingView doc={st.doc} data={st.data} base="/shop" slug="preview" edit />
      ) : (
        <div className="lpx-blank">
          <div>
            <b>পেইজটা এখনো খালি</b>
            বাঁ পাশের &quot;যোগ করুন&quot; থেকে একটা রেডি সেকশন চাপুন,
            <br />
            অথবা টেনে এনে এখানে ছেড়ে দিন।
          </div>
        </div>
      )}
      {sel && box && !typing && (
        <>
          <div className={`lpx lpx-box ${sel.k}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />
          <div className={`lpx lpx-bar ${sel.k}`} style={{ left: Math.max(4, Math.min(box.x, document.documentElement.clientWidth - 290 * up)), top: box.y >= 38 * up ? box.y - 36 * up : box.y + 4, transform: `scale(${up})`, transformOrigin: "top left" }}>
            <span
              className="grip"
              draggable={sel.k !== "c"}
              onDragStart={(e) => {
                e.dataTransfer.setData(sel.k === "s" ? MIME_SEC : MIME_EL, JSON.stringify({ move: sel.id }));
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setLine(null)}
              title={sel.k === "c" ? undefined : "ধরে টেনে অন্য জায়গায় নিন"}
            >
              {sel.k !== "c" && <i className="bi bi-grip-vertical" />}
              {label}
            </span>
            {sel.k !== "s" && (
              <button type="button" onClick={() => cmd("parent")} title={sel.k === "e" ? "কলাম বাছুন" : "সেকশন বাছুন"} aria-label="বাইরেরটা বাছুন">
                <i className="bi bi-box-arrow-up-left" />
              </button>
            )}
            <button type="button" onClick={() => cmd("up")} title={sel.k === "c" ? "বাঁয়ে" : "উপরে"} aria-label={sel.k === "c" ? "বাঁয়ে সরান" : "উপরে সরান"}>
              <i className={`bi bi-arrow-${sel.k === "c" ? "left" : "up"}`} />
            </button>
            <button type="button" onClick={() => cmd("down")} title={sel.k === "c" ? "ডানে" : "নিচে"} aria-label={sel.k === "c" ? "ডানে সরান" : "নিচে সরান"}>
              <i className={`bi bi-arrow-${sel.k === "c" ? "right" : "down"}`} />
            </button>
            <button type="button" onClick={() => cmd("dup")} title="কপি (Ctrl+D)" aria-label="কপি">
              <i className="bi bi-copy" />
            </button>
            <button type="button" onClick={() => cmd("del")} title="মুছুন (Delete)" aria-label="মুছুন">
              <i className="bi bi-trash3" />
            </button>
          </div>
        </>
      )}
      {line && <div className="lpx lpx-line" style={{ left: line.x, top: line.y, width: line.w, height: line.h }} />}
      {typing && (
        <textarea
          className="lpx lpx-ta"
          autoFocus
          value={typing.text}
          onFocus={(e) => {
            e.target.select();
            e.target.style.height = `${Math.max(typing.box.h, e.target.scrollHeight)}px`;
          }}
          onChange={(e) => {
            e.target.style.height = `${e.target.scrollHeight + 4}px`;
            setTyping({ ...typing, text: e.target.value });
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") setTyping(null);
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              commit();
            }
          }}
          style={{ ...typing.css, left: typing.box.x, top: typing.box.y, width: Math.max(typing.box.w, 160), minHeight: typing.box.h }}
        />
      )}
    </div>
  );
}
