"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { bs } from "@/components/bs";
import { importItemsChunk, type ChunkResult, type ImportRow } from "./actions";

const CHUNK = 400;

/** একটা CSV লাইন ভাঙা (কোটেশনের ভেতরের কমা ঠিক রেখে) */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === "," || ch === "\t") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((c) => c.trim())) out.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}

const toRow = (r: unknown[]): ImportRow => ({
  code: String(r[0] ?? "").trim(),
  name: String(r[1] ?? "").trim(),
  author: String(r[2] ?? "").trim(),
  publisher: String(r[3] ?? "").trim(),
  category: String(r[4] ?? "").trim(),
  price: Number(String(r[5] ?? "0").replace(/,/g, "")) || 0,
  ecom: ["1", "true", "yes", "on", "হ্যাঁ"].includes(String(r[6] ?? "").trim().toLowerCase()),
  keywords: String(r[7] ?? "").trim(),
});

/** ফাইল থেকে সারি: পুরনো Items Management পেইজ (HTML), JSON বা CSV */
function parseFile(name: string, text: string): ImportRow[] {
  const m = text.match(/<script[^>]*id=["']itemsData["'][^>]*>([\s\S]*?)<\/script>/i);
  if (m) return (JSON.parse(m[1]) as unknown[][]).map(toRow);
  const t = text.trim();
  if (t.startsWith("[")) {
    const j = JSON.parse(t) as unknown[];
    return j.map((r) =>
      Array.isArray(r)
        ? toRow(r)
        : toRow(((o: Record<string, unknown>) => [o.code ?? o.item_code, o.name, o.author, o.publisher, o.category, o.price, o.ecommerce, o.keywords])(r as Record<string, unknown>)),
    );
  }
  const rows = parseCsv(text);
  // হেডার লাইন থাকলে বাদ
  if (rows.length && /code|কোড|name|নাম/i.test(rows[0].join(" ")) && !/\d{2,}/.test(rows[0][5] ?? "")) rows.shift();
  if (!rows.length) throw new Error(name + ": কোনো সারি পাওয়া যায়নি");
  return rows.map(toRow);
}

type Log = { t: string; tone: "ok" | "err" | "info" };

export function ImportClient({ defaultPrefix, nextNumbers, existing }: { defaultPrefix: string; nextNumbers: Record<string, number>; existing: number }) {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [err, setErr] = useState("");
  const [prefix, setPrefix] = useState(defaultPrefix);
  const [keepBarcode, setKeepBarcode] = useState(true);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [tot, setTot] = useState({ inserted: 0, skipped: 0, authors: 0, pubs: 0, cats: 0, first: "", last: "" });
  const [log, setLog] = useState<Log[]>([]);
  const stopRef = useRef(false);

  const P = prefix.replace(/[^A-Za-z0-9-]/g, "").toUpperCase();
  const startNo = (nextNumbers[P] ?? 0) + 1;
  const preview = (i: number) => P + String(startNo + i).padStart(4, "0");

  const onFile = async (f: File | undefined) => {
    setErr("");
    setRows(null);
    setLog([]);
    setDone(0);
    if (!f) return;
    setFileName(f.name);
    try {
      const text = await f.text();
      const r = parseFile(f.name, text).filter((x) => x.name);
      if (!r.length) throw new Error("ফাইলে কোনো আইটেম পাওয়া যায়নি");
      setRows(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const stats = rows && {
    n: rows.length,
    authors: new Set(rows.map((r) => r.author).filter(Boolean)).size,
    pubs: new Set(rows.map((r) => r.publisher).filter(Boolean)).size,
    cats: [...new Set(rows.map((r) => r.category).filter(Boolean))],
    ecom: rows.filter((r) => r.ecom).length,
    zero: rows.filter((r) => !r.price).length,
    noCode: rows.filter((r) => !r.code).length,
    dupCodes: (() => {
      const c = new Map<string, number>();
      for (const r of rows) if (r.code) c.set(r.code, (c.get(r.code) ?? 0) + 1);
      return [...c].filter(([, n]) => n > 1).map(([k]) => k);
    })(),
  };

  const run = async () => {
    if (!rows || running) return;
    if (!P) return setErr("কোডের প্রিফিক্স দিন");
    if (!confirm(`${rows.length.toLocaleString("en-IN")}টি আইটেম ইমপোর্ট হবে, নতুন কোড ${preview(0)} থেকে শুরু। শুরু করবেন?`)) return;
    stopRef.current = false;
    setRunning(true);
    setErr("");
    const acc = { inserted: 0, skipped: 0, authors: 0, pubs: 0, cats: 0, first: "", last: "" };
    setLog([{ t: `শুরু: ${rows.length}টি আইটেম, প্রতি ধাপে ${CHUNK}টি`, tone: "info" }]);
    for (let i = done; i < rows.length; i += CHUNK) {
      if (stopRef.current) {
        setLog((l) => [...l, { t: `থামানো হয়েছে — ${i}টি পর্যন্ত হয়েছে। আবার "শুরু" চাপলে বাকিগুলো হবে।`, tone: "info" }]);
        break;
      }
      const part = rows.slice(i, i + CHUNK);
      let res: ChunkResult;
      try {
        res = await importItemsChunk({ prefix: P, keepBarcode, rows: part });
      } catch (e) {
        res = { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
      if (!res.ok) {
        const msg = `সারি ${i + 1}–${i + part.length}: ব্যর্থ — ${res.error}`;
        setLog((l) => [...l, { t: msg, tone: "err" }]);
        setErr("ইমপোর্ট মাঝপথে থেমেছে। সমস্যা ঠিক করে আবার শুরু করুন — যা হয়ে গেছে তা আবার যোগ হবে না।");
        break;
      }
      acc.inserted += res.inserted;
      acc.skipped += res.skipped;
      acc.authors += res.newAuthors;
      acc.pubs += res.newPubs;
      acc.cats += res.newCats;
      if (res.firstCode && !acc.first) acc.first = res.firstCode;
      if (res.lastCode) acc.last = res.lastCode;
      setTot({ ...acc });
      setDone(Math.min(rows.length, i + part.length));
      const okMsg = `সারি ${i + 1}–${i + part.length}: ${res.inserted}টি যোগ${res.skipped ? `, ${res.skipped}টি আগে থেকেই ছিল` : ""}${res.firstCode ? ` (${res.firstCode} – ${res.lastCode})` : ""}`;
      setLog((l) => [...l, { t: okMsg, tone: "ok" }]);
    }
    setRunning(false);
  };

  const pct = rows ? Math.round((done / rows.length) * 100) : 0;
  const finished = rows && done >= rows.length;

  return (
    <div className="space-y-4">
      {/* ধাপ ১: ফাইল */}
      <div className={bs.card}>
        <div className={bs.cardHeader}>
          <h3 className={bs.cardTitle}>১. ফাইল বাছাই করুন</h3>
          <div className={bs.cardSub}>পুরনো সিস্টেমের Items Management পেইজের HTML ফাইল, অথবা JSON / CSV (কলাম: কোড, নাম, লেখক, প্রকাশনী, ক্যাটাগরি, দাম, ইকমার্স ১/০, কি-ওয়ার্ড)</div>
        </div>
        <div className="space-y-2 p-4">
          <input type="file" accept=".html,.htm,.json,.csv,.txt" disabled={running} onChange={(e) => onFile(e.target.files?.[0])} className={bs.input} />
          {err && <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{err}</p>}
        </div>
      </div>

      {rows && stats && (
        <>
          {/* ধাপ ২: যাচাই */}
          <div className={bs.card}>
            <div className={bs.cardHeader}>
              <h3 className={bs.cardTitle}>২. যাচাই করুন — {fileName}</h3>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
                <Box k="মোট আইটেম" v={stats.n} strong />
                <Box k="লেখক" v={stats.authors} />
                <Box k="প্রকাশনী" v={stats.pubs} />
                <Box k="ইকমার্সে ON" v={stats.ecom} />
                <Box k="দাম ০" v={stats.zero} warn={stats.zero > 0} />
                <Box k="কোড নেই" v={stats.noCode} warn={stats.noCode > 0} />
              </div>
              <div className="text-sm text-gray-600">
                ক্যাটাগরি: {stats.cats.join(", ") || "—"}
                {stats.dupCodes.length > 0 && <span className="ml-2 text-amber-700">· একই পুরনো কোড একাধিকবার: {stats.dupCodes.join(", ")} (দুটোই আলাদা আইটেম হিসেবে যাবে)</span>}
              </div>
              <div className="overflow-x-auto rounded border">
                <table className="w-full min-w-[800px] text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-600">
                    <tr className="[&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left">
                      <th>নতুন কোড</th>
                      <th>পুরনো কোড</th>
                      <th>বইয়ের নাম</th>
                      <th>লেখক</th>
                      <th>প্রকাশনী</th>
                      <th>ক্যাটাগরি</th>
                      <th className="text-right!">দাম</th>
                      <th>ইকমার্স</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y [&_td]:px-2 [&_td]:py-1">
                    {rows.slice(0, 15).map((r, i) => (
                      <tr key={i}>
                        <td className="font-mono font-semibold text-blue-700">{preview(i)}</td>
                        <td className="font-mono text-gray-500">{r.code || "—"}</td>
                        <td>{r.name}</td>
                        <td className="text-gray-600">{r.author || "—"}</td>
                        <td className="text-gray-600">{r.publisher || "—"}</td>
                        <td className="text-gray-600">{r.category || "—"}</td>
                        <td className="text-right tabular-nums">{r.price}</td>
                        <td>{r.ecom ? "ON" : "OFF"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 15 && <div className="bg-gray-50 px-2 py-1 text-xs text-gray-500">… আরও {(rows.length - 15).toLocaleString("en-IN")}টি · শেষটি পাবে কোড {preview(rows.length - 1)}</div>}
              </div>
            </div>
          </div>

          {/* ধাপ ৩: ইমপোর্ট */}
          <div className={bs.card}>
            <div className={bs.cardHeader}>
              <h3 className={bs.cardTitle}>৩. ইমপোর্ট</h3>
              <div className={bs.cardSub}>
                বর্তমানে সিস্টেমে {existing.toLocaleString("en-IN")}টি আইটেম আছে। নতুন আইটেম কোড শুরু হবে <b className="font-mono">{preview(0)}</b> থেকে।
              </div>
            </div>
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-end gap-4">
                <div className="w-40">
                  <label className={bs.label}>কোডের প্রিফিক্স</label>
                  <input className={`${bs.input} font-mono uppercase`} value={prefix} disabled={running || done > 0} onChange={(e) => setPrefix(e.target.value)} />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" checked={keepBarcode} disabled={running || done > 0} onChange={(e) => setKeepBarcode(e.target.checked)} />
                  পুরনো কোড বারকোড হিসেবেও রাখুন (পুরনো স্টিকার স্ক্যান করলে বই আসবে)
                </label>
              </div>

              {(running || done > 0) && (
                <div>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>
                      {done.toLocaleString("en-IN")} / {rows.length.toLocaleString("en-IN")}
                    </span>
                    <span className="font-semibold">{pct}%</span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-gray-200">
                    <div className="h-3 rounded-full bg-[#198754] transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!finished && (
                  <button type="button" disabled={running} onClick={run} className={`${bs.btn} ${bs.primary}`}>
                    {running ? "ইমপোর্ট চলছে…" : done > 0 ? "বাকিগুলো চালিয়ে যান" : `▶ ${rows.length.toLocaleString("en-IN")}টি আইটেম ইমপোর্ট শুরু করুন`}
                  </button>
                )}
                {running && (
                  <button type="button" onClick={() => (stopRef.current = true)} className={`${bs.btn} ${bs.light}`}>
                    ⏸ থামান
                  </button>
                )}
                {finished && (
                  <Link href="/items" className={`${bs.btn} ${bs.primary}`}>
                    আইটেম তালিকায় যান →
                  </Link>
                )}
              </div>

              {(tot.inserted > 0 || tot.skipped > 0) && (
                <div className={`rounded border p-3 text-sm ${finished ? "border-green-300 bg-green-50 text-green-900" : "border-gray-200 bg-gray-50"}`}>
                  {finished && <div className="mb-1 font-semibold">✓ ইমপোর্ট সম্পন্ন</div>}
                  নতুন আইটেম: <b>{tot.inserted.toLocaleString("en-IN")}</b>
                  {tot.first && (
                    <>
                      {" "}
                      (<span className="font-mono">{tot.first}</span> – <span className="font-mono">{tot.last}</span>)
                    </>
                  )}
                  {tot.skipped > 0 && <> · আগে থেকেই ছিল (বাদ): {tot.skipped.toLocaleString("en-IN")}</>}
                  <br />
                  নতুন লেখক: {tot.authors} · নতুন প্রকাশনী: {tot.pubs} · নতুন ক্যাটাগরি: {tot.cats}
                </div>
              )}

              {log.length > 0 && (
                <div className="max-h-56 overflow-auto rounded border bg-[#0f172a] p-2 font-mono text-xs leading-relaxed">
                  {log.map((l, i) => (
                    <div key={i} className={l.tone === "err" ? "text-red-400" : l.tone === "ok" ? "text-green-300" : "text-gray-300"}>
                      {l.t}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Box({ k, v, strong, warn }: { k: string; v: number; strong?: boolean; warn?: boolean }) {
  return (
    <div className={`rounded border px-3 py-2 ${warn ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className={`tabular-nums ${strong ? "text-xl font-bold" : "text-lg font-semibold"}`}>{v.toLocaleString("en-IN")}</div>
    </div>
  );
}
