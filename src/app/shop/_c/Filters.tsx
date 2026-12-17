"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export type Facet = { key: string; title: string; opts: { value: string; label: string; count: number }[] };

/** বাম পাশের ফিল্টার (দাম, বিষয়, লেখক, প্রকাশনী, ক্যাটাগরির নিজস্ব ঘর) — টিক দিলেই পাতা বদলায় */
export function Filters({ facets, priceHint, count, noun }: { facets: Facet[]; priceHint: [number, number]; count: number; noun: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [min, setMin] = useState(sp.get("min") ?? "");
  const [max, setMax] = useState(sp.get("max") ?? "");
  const [find, setFind] = useState<Record<string, string>>({});

  const push = (q: URLSearchParams) => {
    q.delete("page");
    const s = q.toString();
    router.push(s ? `${path}?${s}` : path, { scroll: false });
  };
  const toggle = (k: string, v: string) => {
    const q = new URLSearchParams(sp.toString());
    const cur = q.getAll(k);
    q.delete(k);
    for (const x of cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]) q.append(k, x);
    push(q);
  };
  const price = () => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of [
      ["min", min],
      ["max", max],
    ] as const)
      if (Number(v) > 0) q.set(k, String(Math.round(Number(v))));
      else q.delete(k);
    push(q);
  };
  const clear = () => {
    const q = new URLSearchParams();
    for (const k of ["q", "sort"]) if (sp.get(k)) q.set(k, sp.get(k)!);
    setMin("");
    setMax("");
    push(q);
  };
  const chips = facets.flatMap((f) => sp.getAll(f.key).map((v) => ({ k: f.key, v, label: (["au", "tr", "ed"].includes(f.key) ? `${f.title}: ` : "") + (f.opts.find((o) => o.value === v)?.label ?? v) })));
  const pr = [sp.get("min"), sp.get("max")];

  return (
    <>
      <div className="fbar2">
        <button className="fbtn" onClick={() => setOpen((x) => !x)}>
          <i className="bi bi-funnel" /> ফিল্টার {chips.length > 0 && `(${chips.length})`}
        </button>
        {(chips.length > 0 || pr[0] || pr[1]) && (
          <div className="chips">
            {chips.map((c) => (
              <button key={c.k + c.v} onClick={() => toggle(c.k, c.v)}>
                {c.label} ✕
              </button>
            ))}
            {(pr[0] || pr[1]) && (
              <button
                onClick={() => {
                  setMin("");
                  setMax("");
                  const q = new URLSearchParams(sp.toString());
                  q.delete("min");
                  q.delete("max");
                  push(q);
                }}
              >
                ৳ {pr[0] || 0} – {pr[1] || "∞"} ✕
              </button>
            )}
          </div>
        )}
      </div>
      <aside className={`fcard ${open ? "open" : ""}`} aria-label="ফিল্টার">
        <div className="fs">
          <div className="ftl">
            <span>দামের পরিসর</span>
            {priceHint[1] > 0 && (
              <small>
                ৳{priceHint[0]}–{priceHint[1]}
              </small>
            )}
          </div>
          <div className="prow">
            <input type="number" min={0} placeholder="সর্বনিম্ন" value={min} onChange={(e) => setMin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && price()} />
            –
            <input type="number" min={0} placeholder="সর্বোচ্চ" value={max} onChange={(e) => setMax(e.target.value)} onKeyDown={(e) => e.key === "Enter" && price()} />
            <button className="pgo" onClick={price} aria-label="দাম দিয়ে ছাঁকুন">
              <i className="bi bi-arrow-right" />
            </button>
          </div>
        </div>
        {facets
          .filter((f) => f.opts.length > 0)
          .map((f) => {
            const sel = sp.getAll(f.key);
            const q = (find[f.key] ?? "").trim();
            const list = q ? f.opts.filter((o) => o.label.includes(q)) : f.opts;
            return (
              <div className="fs" key={f.key}>
                <div className="ftl">
                  <span>{f.title}</span>
                  <small>{f.opts.length}</small>
                </div>
                {f.opts.length > 6 && <input className="fsrch" placeholder={`${f.title} খুঁজুন…`} value={find[f.key] ?? ""} onChange={(e) => setFind((x) => ({ ...x, [f.key]: e.target.value }))} />}
                <div className="fl2">
                  {list.map((o) => (
                    <label className="ci" key={o.value}>
                      <input type="checkbox" checked={sel.includes(o.value)} onChange={() => toggle(f.key, o.value)} />
                      <span className="tx">{o.label}</span>
                      <span className="cn">{o.count}</span>
                    </label>
                  ))}
                  {list.length === 0 && <div className="cn">কিছু পাওয়া যায়নি</div>}
                </div>
              </div>
            );
          })}
        <div className="fs">
          <button className="clr" onClick={clear}>
            <i className="bi bi-arrow-clockwise" /> সব ফিল্টার সরান
          </button>
          <div className="cn" style={{ textAlign: "center", marginTop: 4 }}>
            {count}টি {noun}
          </div>
        </div>
      </aside>
    </>
  );
}

export function SortSelect({ value }: { value: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <select
      className="ssel"
      value={value}
      aria-label="সাজানো"
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        q.set("sort", e.target.value);
        q.delete("page");
        router.push(`${path}?${q.toString()}`, { scroll: false });
      }}
    >
      <option value="newest">নতুন প্রথমে</option>
      <option value="popularity">জনপ্রিয় প্রথমে</option>
      <option value="price_low">কম দাম প্রথমে</option>
      <option value="price_high">বেশি দাম প্রথমে</option>
      <option value="name">নাম অনুযায়ী</option>
    </select>
  );
}
