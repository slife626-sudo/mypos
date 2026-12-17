"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/bs";
import { findCampCodes, searchCampBooks } from "./book-actions";
import type { CampBook } from "./books";

/** pct খালি = উপরের সাধারণ ছাড় */
export type CampLine = { book: CampBook; pct: string };
const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;
const bn = (n: number) => n.toLocaleString("bn-BD");
/** বাংলা অঙ্কও চলে; ০–৯০ */
const clean = (v: string) => {
  const t = v.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^\d.]/g, "");
  return Number(t) > 90 ? "90" : t.slice(0, 5);
};

/** plain = ছাড়ের ঘর ছাড়া (ওয়েবসাইট সেকশনের হাতে বাছাই)। ক্যাম্পেইনের বই বাছাই: খোঁজা / বারকোড স্ক্যান / একসাথে পেস্ট, প্রতিটার ছাড় ও অফার মূল্য, টেনে ক্রম বদল */
export function BookPicker({ lines, onChange, pct = "", optional = false, plain = false }: { lines: CampLine[]; onChange: (l: CampLine[]) => void; pct?: string; optional?: boolean; plain?: boolean }) {
  const MAX = plain ? 200 : 500;
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CampBook[] | null>(null);
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  /** state পরের রেন্ডারে বসে; দ্রুত টানলেও যেন ধরা পড়ে */
  const dragAt = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const last = useRef("");
  /** এখনকার তালিকাটা কোন লেখার জন্য — পুরনো তালিকা থেকে ভুল বই যেন যোগ না হয় */
  const hitsFor = useRef("");
  // স্ক্যানার দ্রুত পরপর পাঠালেও আগের বইটা যেন হারায় না
  const cur = useRef(lines);
  cur.current = lines;
  const put = (l: CampLine[]) => {
    cur.current = l;
    onChange(l);
  };
  const has = (id: number) => cur.current.some((l) => l.book.id === id);

  const add = (b: CampBook) => {
    if (has(b.id)) return setMsg({ ok: true, t: `"${b.name}" আগেই তালিকায় আছে` });
    if (cur.current.length >= MAX) return setMsg({ ok: false, t: `একটা ${plain ? "সেকশনে" : "ক্যাম্পেইনে"} সর্বোচ্চ ${bn(MAX)}টা বই দেওয়া যায়` });
    put([...cur.current, { book: b, pct: "" }]);
    setMsg(null);
  };
  const drop = (id: number) => put(cur.current.filter((l) => l.book.id !== id));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= cur.current.length || from === to) return;
    const l = [...cur.current];
    l.splice(to, 0, ...l.splice(from, 1));
    put(l);
  };

  useEffect(() => {
    const s = q.trim();
    last.current = s;
    if (!s) return setHits(null);
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await searchCampBooks(s);
        if (last.current !== s) return;
        hitsFor.current = s;
        setHits(r.books);
        setHi(0);
      } catch {
        if (last.current === s) setMsg({ ok: false, t: "খোঁজা যায়নি — ইন্টারনেট সংযোগ দেখুন" });
      } finally {
        setBusy(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!hits) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setHits(null);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [hits]);

  /** Enter: তালিকা খোলা থাকলে বাছাই করাটা; স্ক্যান করলে (তালিকা আসার আগেই Enter) হুবহু মেলা বইটা */
  const enter = async () => {
    const s = q.trim();
    if (!s) return;
    if (hits && hitsFor.current === s && hits[hi]) {
      add(hits[hi]);
      setQ("");
      return;
    }
    last.current = "";
    setQ("");
    setBusy(true);
    try {
      const r = await searchCampBooks(s);
      const b = r.books.find((x) => x.id === r.exact) ?? (r.books.length === 1 ? r.books[0] : undefined);
      if (b) add(b);
      else if (r.books.length) setQ(s);
      else setMsg({ ok: false, t: `"${s}" দিয়ে কোনো বই পাওয়া যায়নি` });
    } catch {
      setMsg({ ok: false, t: "খোঁজা যায়নি — ইন্টারনেট সংযোগ দেখুন" });
    } finally {
      setBusy(false);
    }
  };

  const addPasted = async () => {
    // প্রতি লাইনে "কোড", "কোড | ৪৫", অথবা Excel থেকে দুই কলাম
    const rows = (paste ?? "")
      .split("\n")
      .map((ln) => ln.split(/[|\t]/).map((x) => x.trim()))
      .filter(([c]) => c);
    if (!rows.length) return;
    setBusy(true);
    try {
      const r = await findCampCodes(rows.map(([c]) => c));
      const want = new Map<string, string>();
      for (const [c, d] of rows) if (!want.has(c)) want.set(c, clean(d ?? ""));
      const l = [...cur.current];
      let n = 0;
      for (const { code, book } of r.found) {
        const at = l.findIndex((x) => x.book.id === book.id);
        const d = want.get(code) ?? "";
        if (at >= 0) {
          if (d) l[at] = { ...l[at], pct: d };
        } else if (l.length < MAX) {
          l.push({ book, pct: d });
          n++;
        }
      }
      put(l);
      setMsg({ ok: !r.missing.length, t: `${bn(n)}টা বই যোগ হয়েছে${r.missing.length ? ` · ${bn(r.missing.length)}টা কোড পাওয়া যায়নি, নিচে রইল` : ""}` });
      // না পাওয়াগুলো ঘরে থেকে যায় — ঠিক করে আবার দেওয়া যায়
      setPaste(r.missing.length ? r.missing.map((c) => (want.get(c) ? `${c} | ${want.get(c)}` : c)).join("\n") : null);
    } catch {
      setMsg({ ok: false, t: "কোডগুলো মেলানো যায়নি — আবার চেষ্টা করুন" });
    } finally {
      setBusy(false);
    }
  };

  const base = Number(clean(pct)) || 0;
  const offWeb = lines.filter((l) => !l.book.web).length;
  const G = plain ? "md:grid md:grid-cols-[1.75rem_2.5rem_minmax(0,1fr)_5rem_2rem] md:items-center md:gap-3" : "md:grid md:grid-cols-[1.75rem_2.5rem_minmax(0,1fr)_5rem_6rem_7.5rem_2rem] md:items-center md:gap-3";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-gray-700">
          {plain ? "যে বইগুলো দেখাবে *" : optional ? "বাড়তি বই বা আলাদা ছাড় (ঐচ্ছিক)" : "ক্যাম্পেইনের বই *"}
          {lines.length > 0 && <span className="ml-2 rounded-full bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand">{bn(lines.length)}টা</span>}
        </span>
        <button type="button" onClick={() => {
            setPaste(paste === null ? "" : null);
            setMsg(null);
          }} aria-expanded={paste !== null} className="ml-auto text-sm text-brand hover:underline">
          {paste === null ? "একসাথে অনেক কোড দিন" : "বন্ধ করুন"}
        </button>
      </div>

      {paste !== null && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <label htmlFor="camp-paste" className="mb-1.5 block text-sm text-gray-600">
            প্রতি লাইনে একটা কোড বা বারকোড।
            {!plain && (
              <>
                {" "}
                আলাদা ছাড় দিতে পাশে লিখুন: <code className="rounded bg-white px-1">কোড | ৪৫</code> (Excel-এর দুই কলাম কপি করলেও চলবে)
              </>
            )}
          </label>
          <textarea id="camp-paste" value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} autoFocus className="input font-mono" />
          <button type="button" onClick={addPasted} disabled={busy || !paste.trim()} className="btn-primary mt-2 disabled:opacity-50">
            {busy ? "মেলানো হচ্ছে…" : "তালিকায় যোগ করুন"}
          </button>
        </div>
      )}

      {/* খোঁজা */}
      <div ref={box} className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-gray-400" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              enter();
            } else if (e.key === "Escape") setHits(null);
            else if (hits?.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              const n = Math.max(0, Math.min(hits.length - 1, hi + (e.key === "ArrowDown" ? 1 : -1)));
              setHi(n);
              document.getElementById(`camp-hit-${n}`)?.scrollIntoView({ block: "nearest" });
            }
          }}
          role="combobox"
          aria-expanded={Boolean(hits)}
          aria-controls="camp-hits"
          aria-label="বই খুঁজুন"
          autoComplete="off"
          placeholder="বই, লেখক, প্রকাশনী বা কোড লিখে খুঁজুন, অথবা বারকোড স্ক্যান করুন"
          className="input !py-2.5 !pl-10"
        />
        {busy && paste === null && <span className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-gray-300 border-t-brand" />}
        {hits && (
          <div id="camp-hits" role="listbox" className="absolute z-30 mt-1 max-h-96 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
            {!hits.length && <p className="px-4 py-6 text-center text-sm text-gray-500">কোনো বই পাওয়া যায়নি</p>}
            {hits.map((b, i) => {
              const on = lines.some((l) => l.book.id === b.id);
              return (
                <button
                  key={b.id}
                  id={`camp-hit-${i}`}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => {
                    if (on) drop(b.id);
                    else add(b);
                    input.current?.focus();
                  }}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === hi ? "bg-brand-light" : ""}`}
                >
                  <Cover b={b} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{b.name}</span>
                    <Sub b={b} />
                  </span>
                  <span className="text-right text-sm whitespace-nowrap tabular-nums">
                    {tk(b.mrp)}
                    <span className={`block text-xs ${b.stock > 0 ? "text-gray-500" : "text-red-600"}`}>{b.stock > 0 ? `স্টক ${bn(b.stock)}` : "স্টক নেই"}</span>
                  </span>
                  <span className={`grid h-6 w-6 flex-none place-items-center rounded-full border text-xs ${on ? "border-green-600 bg-green-600 text-white" : "border-gray-300 text-gray-500"}`}>
                    <Icon name={on ? "check" : "plus"} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {msg && (
        <p role="status" className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>
          {msg.t}
        </p>
      )}

      {/* বাছাই করা বই */}
      {lines.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 px-4 py-9 text-center">
          <Icon name="book" className="text-3xl text-gray-300" />
          <p className="mt-2 text-sm text-gray-600">{optional ? "আলাদা ছাড় দিতে চাইলে উপরে খুঁজে বই যোগ করুন" : "এখনো কোনো বই নেই। উপরে খুঁজে যোগ করুন"}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200">
          <div className={`hidden bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-600 ${G}`}>
            <span />
            <span />
            <span>বই</span>
            <span className="text-right">{plain ? "দাম" : "মূল দাম"}</span>
            {!plain && <span>ছাড়</span>}
            {!plain && <span className="text-right">অফার মূল্য</span>}
            <span />
          </div>
          <ul className="max-h-[30rem] divide-y divide-gray-100 overflow-auto">
            {lines.map((l, i) => {
              const b = l.book;
              const mine = l.pct === "" ? base : Number(l.pct) || 0;
              const eff = Math.max(mine, b.own);
              return (
                <li
                  key={b.id}
                  onDragOver={(e) => {
                    if (dragAt.current === null) return;
                    e.preventDefault();
                    setOver(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragAt.current !== null) move(dragAt.current, i);
                    dragAt.current = null;
                    setDrag(null);
                    setOver(null);
                  }}
                  className={`relative grid grid-cols-[2.5rem_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-2 bg-white px-3 py-2.5 ${G} ${drag === i ? "opacity-40" : ""} ${over === i && drag !== null && drag !== i ? (drag > i ? "shadow-[inset_0_2px_0_#0d6efd]" : "shadow-[inset_0_-2px_0_#0d6efd]") : ""}`}
                >
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", b.name);
                      dragAt.current = i;
                      setDrag(i);
                    }}
                    onDragEnd={() => {
                      dragAt.current = null;
                      setDrag(null);
                      setOver(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                      e.preventDefault();
                      move(i, i + (e.key === "ArrowUp" ? -1 : 1));
                    }}
                    title="ধরে টেনে ক্রম বদলান (বা ↑ ↓ চাপুন)"
                    aria-label={`${b.name} — ক্রম ${bn(i + 1)}, ↑ ↓ চেপে বদলান`}
                    className="hidden cursor-grab rounded text-center text-xs text-gray-400 tabular-nums hover:bg-gray-100 hover:text-gray-700 md:block"
                  >
                    ⠿<span className="block">{bn(i + 1)}</span>
                  </button>
                  <Cover b={b} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={b.name}>
                      {b.name}
                    </p>
                    <Sub b={b} />
                  </div>
                  <button type="button" onClick={() => drop(b.id)} aria-label={`${b.name} বাদ দিন`} title="বাদ দিন" className="grid h-8 w-8 place-items-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 md:order-last">
                    <Icon name="x" />
                  </button>
                  <span className="hidden text-right text-sm text-gray-500 tabular-nums md:block">{tk(b.mrp)}</span>
                  {!plain && (
                  <label className="col-start-2 flex w-24 items-center rounded-lg border border-gray-300 bg-white pr-2 text-sm focus-within:border-brand md:col-start-auto md:w-full">
                    <input
                      value={l.pct}
                      onChange={(e) => put(cur.current.map((x) => (x.book.id === b.id ? { ...x, pct: clean(e.target.value) } : x)))}
                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                      inputMode="decimal"
                      placeholder={base ? String(base) : "0"}
                      aria-label={`${b.name} — আলাদা ছাড় %`}
                      className="w-full min-w-0 bg-transparent py-1.5 pl-2.5 tabular-nums outline-none"
                    />
                    <span className="text-gray-400">%</span>
                  </label>
                  )}
                  {!plain && (
                  <div className="col-start-2 -mt-1 text-sm tabular-nums md:col-start-auto md:mt-0 md:text-right">
                    <b>{tk(b.mrp - (b.mrp * eff) / 100)}</b>
                    <s className="ml-2 text-gray-400 md:hidden">{tk(b.mrp)}</s>
                    {b.own > mine && <span className="block text-xs leading-tight text-amber-700">নিজের ছাড় {b.own}% বেশি</span>}
                  </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
            <span>{plain ? <><span className="hidden md:inline">ক্রম বদলাতে বাম পাশের ⠿ ধরে টানুন।</span><span className="md:hidden">যে ক্রমে যোগ করবেন সেভাবেই দেখাবে।</span></> : <>ওয়েবসাইটে এই ক্রমেই দেখাবে। ছাড়ের ঘর খালি রাখলে উপরের সাধারণ ছাড়{base ? ` (${base}%)` : ""} বসবে।</>}</span>
            {offWeb > 0 && <span className="text-amber-700">{bn(offWeb)}টা বই ওয়েবসাইটে দেখানো হয় না, তাই {plain ? "সেকশনেও" : "অফারেও"} আসবে না।</span>}
            <button type="button" onClick={() => window.confirm("তালিকার সব বই বাদ দেবেন?") && put([])} className="ml-auto text-red-600 hover:underline">
              সব বাদ দিন
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Cover({ b }: { b: CampBook }) {
  return b.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={b.image} alt="" loading="lazy" className="h-13 w-10 flex-none rounded border border-gray-100 bg-gray-50 object-contain" />
  ) : (
    <span className="grid h-13 w-10 flex-none place-items-center rounded bg-gray-100 text-gray-400">
      <Icon name="book" />
    </span>
  );
}
function Sub({ b }: { b: CampBook }) {
  return (
    <span className="block truncate text-xs text-gray-500">
      {!b.web && <span className="mr-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">ওয়েবসাইটে নেই</span>}
      {b.who && `${b.who} · `}
      <span className="font-mono">{b.sku}</span>
    </span>
  );
}
