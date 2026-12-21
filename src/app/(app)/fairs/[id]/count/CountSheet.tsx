"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ItemHit } from "@/lib/item-hit";
import type { FairRow } from "@/lib/fairs";
import { countChange, countRows } from "../../actions";

type Kind = "ret" | "gift" | "damage";
const MY = { ret: "my_ret", gift: "my_gift", damage: "my_damage" } as const;
const KL = { ret: "ফেরত", gift: "সৌজন্য", damage: "নষ্ট" } as const;
const n = (x: number) => (Math.round(x * 1000) / 1000).toLocaleString("bn-BD");
const key = (r: { item_id: number; barcode: string }) => `${r.item_id}:${r.barcode}`;

/** মেলা শেষে বাকি বই গোনা: স্ক্যান করলে +১, কয়েকজন একসাথে, সবার গোনা যোগ হয়ে এক তালিকায় */
export function CountSheet({ fairId, wh, initial, locked }: { fairId: number; wh: number; initial: FairRow[]; locked: boolean }) {
  const [rows, setRows] = useState(initial);
  const [kind, setKind] = useState<Kind>("ret");
  const [blind, setBlind] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ItemHit[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [flash, setFlash] = useState("");
  const [filter, setFilter] = useState("");
  const [, go] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  const busy = useRef(0);

  // অন্যদের গোনা দেখতে প্রতি ৮ সেকেন্ডে আবার আনা (নিজের সেভ চলার সময় নয়)
  useEffect(() => {
    const t = setInterval(async () => {
      if (busy.current || document.hidden) return;
      const r = await countRows(fairId).catch(() => null);
      if (r?.rows && !busy.current) setRows(r.rows);
    }, 8000);
    return () => clearInterval(t);
  }, [fairId]);

  const apply = async (itemId: number, barcode: string, op: { delta?: number; set?: number }, k: Kind = kind, label = "") => {
    busy.current++;
    try {
      const r = await countChange(fairId, itemId, barcode, k, op);
      if (r.error) return setMsg({ ok: false, t: r.error });
      if (r.rows) {
        setRows(r.rows);
        const row = r.rows.find((x) => x.item_id === itemId && (x.barcode === barcode || !barcode));
        setFlash(row ? key(row) : "");
        if (label && row) setMsg({ ok: true, t: `${label} (${KL[k]}): আমার গোনা ${n(row[MY[k]])}, সবার মিলে ${n(row[k])}` });
      }
    } catch {
      setMsg({ ok: false, t: "সেভ হয়নি, ইন্টারনেট দেখে আবার স্ক্যান করুন" });
    } finally {
      busy.current--;
    }
  };

  const pick = (h: ItemHit) => {
    setHits([]);
    setQ("");
    go(() => apply(h.id, h.barcode ?? "", { delta: 1 }, kind, h.nameBn || h.name));
    box.current?.focus();
  };
  const search = async () => {
    const s = q.trim();
    if (!s) return;
    setMsg(null);
    const r = await fetch(`/api/items/search?q=${encodeURIComponent(s)}&wh=${wh}`, { cache: "no-store" }).then((x) => x.json()).catch(() => ({ items: [] }));
    const items: ItemHit[] = r.items ?? [];
    const exact = items.filter((h) => h.barcode === s || h.sku === s);
    if (exact.length === 1 || items.length === 1) return pick(exact[0] ?? items[0]);
    if (!items.length) {
      setMsg({ ok: false, t: `"${s}" পাওয়া যায়নি` });
      setQ("");
      return;
    }
    setHits(items.slice(0, 12));
  };

  const mine = rows.filter((r) => r[MY[kind]] > 0);
  const tot = rows.reduce((a, r) => ({ stock: a.stock + r.stock, ret: a.ret + r.ret, gift: a.gift + r.gift, damage: a.damage + r.damage }), { stock: 0, ret: 0, gift: 0, damage: 0 });
  const used = (r: FairRow) => r.ret + r.gift + r.damage;
  const f = filter.trim().toLowerCase();
  const shown = rows.filter((r) => used(r) > 0 && (!f || `${r.name} ${r.sku ?? ""} ${r.barcode} ${r.publisher ?? ""}`.toLowerCase().includes(f)));
  const none = rows.filter((r) => r.stock > 0 && used(r) === 0);
  const over = rows.filter((r) => used(r) > r.stock + 0.0005);

  return (
    <div className="space-y-4">
      {locked && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">মেলা বন্ধ করা শুরু হয়ে গেছে, তাই গোনা আর বদলানো যাবে না।</p>}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="কী গুনছেন">
          {(
            [
              ["ret", "📦 ফেরত আসা বই"],
              ["gift", "🎁 সৌজন্য কপি"],
              ["damage", "⚠ নষ্ট বই"],
            ] as [Kind, string][]
          ).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`rounded-full border px-4 py-2 text-sm font-semibold ${kind === k ? (k === "ret" ? "border-blue-600 bg-blue-600 text-white" : k === "gift" ? "border-rose-600 bg-rose-600 text-white" : "border-amber-600 bg-amber-600 text-white") : "border-gray-300 bg-white text-gray-700"}`}>
              {l}
            </button>
          ))}
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-gray-700" title="গোনার সময় পাঠানো সংখ্যা লুকানো থাকবে, যাতে মিলিয়ে না দিয়ে সত্যিই গোনা হয়">
            <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} className="h-4 w-4" />
            অন্ধ গোনা (পাঠানো সংখ্যা লুকান)
          </label>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
          className="relative"
        >
          <input
            ref={box}
            autoFocus
            disabled={locked}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={kind === "ret" ? "বারকোড স্ক্যান করুন বা নাম লিখুন" : kind === "gift" ? "উপহার দেওয়া বইয়ের বারকোড বা নাম" : "নষ্ট বইয়ের বারকোড বা নাম"}
            className={`input h-12 text-base ${kind === "gift" ? "border-rose-300" : kind === "damage" ? "border-amber-400" : ""}`}
            aria-label="বারকোড বা নাম"
          />
          {hits.length > 0 && (
            <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {hits.map((h) => (
                <li key={`${h.id}:${h.barcode}`}>
                  <button type="button" onClick={() => pick(h)} className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50">
                    {h.nameBn || h.name} <span className="text-gray-500">{[h.publisher, h.barcode].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
        {msg && (
          <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            {msg.ok ? "✓ " : "⚠ "}
            {msg.t}
          </p>
        )}
      </div>

      <div className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-3 font-semibold">
          আমার গোনা <span className="font-normal text-gray-500">({KL[kind]} · শুধু আপনি বদলাতে পারবেন)</span>
        </h2>
        <table className="data-table">
          <tbody>
            {mine.map((r) => {
              const my = r[MY[kind]];
              return (
                <tr key={key(r)} className={flash === key(r) ? "bg-amber-50" : ""}>
                  <td>
                    {r.name}
                    <div className="text-xs text-gray-500">{[r.publisher, r.barcode].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="w-44 whitespace-nowrap text-right">
                    <button type="button" disabled={locked} onClick={() => go(() => apply(r.item_id, r.barcode, { delta: -1 }))} className="btn-outline px-3" aria-label="এক কমান">
                      −
                    </button>
                    <input
                      key={my}
                      defaultValue={my}
                      disabled={locked}
                      inputMode="decimal"
                      aria-label="আমার সংখ্যা"
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0 && v !== my) go(() => apply(r.item_id, r.barcode, { set: v }));
                      }}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      className="input mx-1 inline-block w-16 text-center tabular-nums"
                    />
                    <button type="button" disabled={locked} onClick={() => go(() => apply(r.item_id, r.barcode, { delta: 1 }))} className="btn-outline px-3" aria-label="এক বাড়ান">
                      +
                    </button>
                  </td>
                </tr>
              );
            })}
            {!mine.length && (
              <tr>
                <td className="py-6 text-center text-gray-600">আপনি এখনো কিছু গোনেননি। উপরে স্ক্যান করুন।</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <h2 className="mr-auto font-semibold">সবার গোনা মিলে</h2>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="তালিকায় খুঁজুন" className="input w-52" aria-label="তালিকায় খুঁজুন" />
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>বই</th>
              {!blind && <th className="text-right">মেলায় ছিল</th>}
              <th className="text-right">ফেরত গোনা</th>
              <th className="text-right">সৌজন্য</th>
              <th className="text-right">নষ্ট</th>
              {!blind && <th className="text-right">বিক্রি ধরা হবে</th>}
              <th>কে কত গুনেছে</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const sold = r.stock - used(r);
              return (
                <tr key={key(r)} className={flash === key(r) ? "bg-amber-50" : ""}>
                  <td>
                    {r.name}
                    <div className="text-xs text-gray-500">{[r.publisher, r.barcode].filter(Boolean).join(" · ")}</div>
                  </td>
                  {!blind && <td className="text-right tabular-nums">{n(r.stock)}</td>}
                  <td className="text-right font-semibold tabular-nums">{n(r.ret)}</td>
                  <td className="text-right tabular-nums">{r.gift ? n(r.gift) : "—"}</td>
                  <td className="text-right tabular-nums">{r.damage ? n(r.damage) : "—"}</td>
                  {!blind && <td className={`text-right font-semibold tabular-nums ${sold < -0.0005 ? "text-red-700" : ""}`}>{sold < -0.0005 ? `${n(-sold)} বেশি গোনা!` : n(sold)}</td>}
                  <td className="text-xs text-gray-600">{r.counters}</td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-600">
                  এখনো কিছু গোনা হয়নি
                </td>
              </tr>
            )}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr className="font-semibold">
                <td>মোট</td>
                {!blind && <td className="text-right tabular-nums">{n(tot.stock)}</td>}
                <td className="text-right tabular-nums">{n(tot.ret)}</td>
                <td className="text-right tabular-nums">{n(tot.gift)}</td>
                <td className="text-right tabular-nums">{n(tot.damage)}</td>
                {!blind && <td className="text-right tabular-nums">{n(tot.stock - tot.ret - tot.gift - tot.damage)}</td>}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {!blind && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">
            একটাও ফেরত গোনা হয়নি <span className="rounded-full bg-gray-200 px-2 text-sm">{n(none.length)}টা বই</span>
            <span className="ml-2 text-sm font-normal text-gray-600">· এগুলোর সব কপি বিক্রি ধরা হবে। ভুলে কোনো কার্টন বাদ পড়ল কি না মিলিয়ে নিন।</span>
          </summary>
          <ul className="mt-2 divide-y divide-gray-100 text-sm">
            {none.map((r) => (
              <li key={key(r)} className="flex gap-2 py-1.5">
                <span className="mr-auto">
                  {r.name} <span className="text-gray-500">{r.publisher}</span>
                </span>
                <span className="tabular-nums">{n(r.stock)} কপি</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {over.length > 0 && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">⚠ {n(over.length)}টা বই মেলায় যত ছিল তার চেয়ে বেশি গোনা হয়েছে। মেলা বন্ধের আগে ঠিক করুন।</p>}
      <div className="flex flex-wrap gap-2">
        <Link href={`/fairs/${fairId}`} className="btn-outline">
          ← মেলার পাতা
        </Link>
        <Link href={`/fairs/${fairId}/close`} className="btn-primary">
          সব গোনা শেষ: পর্যালোচনা ও বন্ধ →
        </Link>
      </div>
    </div>
  );
}
