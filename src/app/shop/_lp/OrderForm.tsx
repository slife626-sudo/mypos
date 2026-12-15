"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { tk, type LpProduct, type LpShop } from "@/lib/landing-shared";
import { coverStyle } from "../_c/cover";
import { goods, track, trackOrder } from "./pixel";

/** চেকআউটের সাথে একই ঘর — আগে অর্ডার করে থাকলে নাম-ঠিকানা নিজে বসে */
const FORM_KEY = "shop_ck_v1";
type Pick = { on: boolean; qty: number; variantId: number | null };
type Opts = { one: boolean; all: boolean; title: string; btn: string; note: boolean; done: string; card: string; two: boolean };
type Quote = { prices: { id: number; variantId: number | null; price: number; mrp: number }[]; campFree: boolean };

/**
 * ল্যান্ডিং পেইজের ভেতরেই অর্ডার — কার্ট বা আলাদা চেকআউট লাগে না।
 * একই /api/public/order-এ যায়, তাই দাম, স্টক, ফ্রি ডেলিভারি সব সার্ভারেই মেলানো হয়।
 */
export function OrderForm({ items, shop, hotline, slug, preview, o, color }: { items: LpProduct[]; shop: LpShop; hotline: string; slug: string; preview: boolean; o: Opts; color: CSSProperties }) {
  const [picks, setPicks] = useState<Record<number, Pick>>(() => {
    const firstOk = items.find((i) => i.ok)?.id;
    return Object.fromEntries(
      items.map((i) => [i.id, { on: i.ok && (i.id === firstOk || (!o.one && o.all)), qty: 1, variantId: i.variants.find((v) => v.ok)?.id ?? null }]),
    );
  });
  const [f, setF] = useState({ name: "", phone: "", address: "", zone: shop.zones.length === 1 ? "0" : "", note: "", pay: "cod", trx: "", website: "" });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  /** দাম মেলানোর সময়ের সমস্যা (যেমন স্টক শেষ) — ফর্মের ভুলের বার্তা থেকে আলাদা */
  const [stockErr, setStockErr] = useState("");
  const [done, setDone] = useState<{ id: number; total: number; charge: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (preview) return;
    try {
      const v = JSON.parse(localStorage.getItem(FORM_KEY) || "{}");
      setF((x) => ({ ...x, name: v.name ?? "", phone: v.phone ?? "", address: v.address ?? "", zone: shop.zones[Number(v.zone)] && v.zone !== "" && v.zone !== undefined ? String(v.zone) : x.zone }));
    } catch {
      /* কিছু না */
    }
  }, [preview, shop.zones]);

  const lines = useMemo(() => items.filter((i) => picks[i.id]?.on).map((i) => ({ id: i.id, variantId: picks[i.id].variantId, qty: picks[i.id].qty })), [items, picks]);
  const sig = JSON.stringify(lines);
  // বাছাই বদলালে সার্ভার থেকে এখনকার দাম আর ফ্রি ডেলিভারি মিলিয়ে নেওয়া
  useEffect(() => {
    if (preview || sig === "[]") return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/public/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"quote":true,"lines":${sig}}`, signal: ac.signal })
        .then((r) => r.json())
        .then((j) => (j.ok ? (setQuote({ prices: j.prices ?? [], campFree: Boolean(j.campFree) }), setStockErr("")) : setStockErr(j.error || "")))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [sig, preview]);

  const priceOf = (i: LpProduct) => {
    const v = i.variants.find((x) => x.id === picks[i.id]?.variantId);
    const q = quote?.prices.find((x) => x.id === i.id && (x.variantId ?? null) === (v?.id ?? null));
    return { price: q?.price ?? v?.price ?? i.price, mrp: q?.mrp ?? v?.mrp ?? i.mrp };
  };
  const change = (id: number, p: Partial<Pick>) => setPicks((x) => (o.one && p.on ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { ...v, on: Number(k) === id }])) : { ...x, [id]: { ...x[id], ...p } }));

  const sub = items.reduce((a, i) => a + (picks[i.id]?.on ? priceOf(i).price * picks[i.id].qty : 0), 0);
  const z = f.zone === "" ? null : shop.zones[Number(f.zone)];
  const free = Boolean(quote?.campFree) || (shop.freeOver > 0 && sub >= shop.freeOver);
  const charge = z ? (free ? 0 : z.charge) : 0;

  // Facebook Pixel: ফর্মে প্রথমবার হাত দিলে "অর্ডার শুরু" — একবারই
  const begun = useRef(false);
  const bought = () => items.filter((i) => picks[i.id]?.on).map((i) => ({ id: i.id, qty: picks[i.id].qty, price: priceOf(i).price }));
  const begin = () => {
    if (begun.current || preview) return;
    begun.current = true;
    track("InitiateCheckout", goods(bought()));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (preview) return;
    setErr("");
    if (!lines.length) return setErr("অন্তত একটা বই বেছে নিন");
    if (f.zone === "") return setErr("ডেলিভারি এলাকা বেছে নিন");
    setBusy(true);
    try {
      const r = await fetch("/api/public/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, zone: Number(f.zone), lines, lp: slug }) });
      const j = await r.json().catch(() => ({ ok: false, error: "সার্ভার থেকে উত্তর আসেনি" }));
      if (!j.ok) return setErr(j.error || "অর্ডার নেওয়া যায়নি");
      try {
        localStorage.setItem(FORM_KEY, JSON.stringify({ name: f.name, phone: f.phone, address: f.address, zone: f.zone }));
      } catch {
        /* কিছু না */
      }
      trackOrder(j.id, bought(), Number(j.subtotal) || sub);
      setDone({ id: j.id, total: j.total, charge: j.charge });
      requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
    } catch {
      setErr("ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন");
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <div ref={box} className={`lp-of k-${o.card} ok`} style={color} role="status">
        <i className="bi bi-check-circle-fill" />
        <h3>অর্ডার সম্পন্ন হয়েছে!</h3>
        <p>
          অর্ডার নম্বর <b>D-{done.id}</b> · মোট <b>{tk(done.total)}</b> {done.charge > 0 ? `(ডেলিভারি ${tk(done.charge)} সহ)` : "(ডেলিভারি ফ্রি)"}
        </p>
        <p className="pre">{o.done || shop.orderNote}</p>
        {hotline && (
          <p>
            প্রয়োজনে কল করুন: <a href={`tel:${hotline.replace(/[^\d+]/g, "")}`}>{hotline}</a>
          </p>
        )}
      </div>
    );

  const single = items.length === 1;
  return (
    <div ref={box} className={`lp-of k-${o.card} ${o.two ? "two" : ""}`} style={color}>
      {o.title && <h3 className="t">{o.title}</h3>}
      <form onSubmit={submit} onFocusCapture={begin}>
        <div className="a">
          <fieldset>
            <legend>{single ? "আপনার বই" : o.one ? "একটা বেছে নিন" : "বই বেছে নিন"}</legend>
            {items.map((i) => {
              const k = picks[i.id];
              const pr = priceOf(i);
              return (
                <div key={i.id} className={`it ${k.on ? "on" : ""} ${i.ok ? "" : "na"}`}>
                  <label>
                    {!single && <input type={o.one ? "radio" : "checkbox"} name={`lp-pick-${slug}`} checked={k.on} disabled={!i.ok} onChange={(e) => change(i.id, { on: e.target.checked })} />}
                    {i.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.image} alt="" />
                    ) : (
                      <span className="cv" style={coverStyle(i.id)} />
                    )}
                    <span className="nm">
                      <b>{i.name}</b>
                      <span>
                        {i.ok ? (
                          <>
                            {tk(pr.price)} {pr.mrp > pr.price && <s>{tk(pr.mrp)}</s>}
                          </>
                        ) : i.upcoming ? (
                          "শীঘ্রই আসছে"
                        ) : (
                          "এখন স্টকে নেই"
                        )}
                      </span>
                    </span>
                  </label>
                  {k.on && (
                    <div className="opt">
                      {i.variants.length > 0 && (
                        <select value={k.variantId ?? ""} onChange={(e) => change(i.id, { variantId: Number(e.target.value) || null })} aria-label={`${i.name} — সংস্করণ`}>
                          {i.variants.map((v) => (
                            <option key={v.id} value={v.id} disabled={!v.ok}>
                              {v.label} — {v.ok ? tk(v.price) : "স্টক নেই"}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="q">
                        <button type="button" onClick={() => change(i.id, { qty: Math.max(1, k.qty - 1) })} aria-label="একটা কমান">
                          −
                        </button>
                        <output>{k.qty}</output>
                        <button type="button" onClick={() => change(i.id, { qty: Math.min(99, k.qty + 1) })} aria-label="একটা বাড়ান">
                          +
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>
          <fieldset>
            <legend>ডেলিভারির তথ্য</legend>
            <label className="f">
              আপনার নাম
              <input value={f.name} onChange={(e) => set({ name: e.target.value })} required maxLength={100} autoComplete="name" />
            </label>
            <label className="f">
              মোবাইল নম্বর
              <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} required inputMode="tel" maxLength={20} autoComplete="tel" placeholder="01XXXXXXXXX" />
            </label>
            <label className="f">
              পূর্ণ ঠিকানা
              <textarea value={f.address} onChange={(e) => set({ address: e.target.value })} required rows={2} maxLength={500} autoComplete="street-address" placeholder="বাসা/রোড, এলাকা, থানা, জেলা" />
            </label>
            {o.note && (
              <label className="f">
                কিছু বলার থাকলে (ঐচ্ছিক)
                <textarea value={f.note} onChange={(e) => set({ note: e.target.value })} rows={2} maxLength={500} />
              </label>
            )}
            {/* বটের জন্য লুকানো ঘর — মানুষ দেখে না */}
            <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set({ website: e.target.value })} aria-hidden="true" />
          </fieldset>
        </div>
        <div className="b">
          <fieldset>
            <legend>ডেলিভারি এলাকা</legend>
            {shop.zones.map((x, i) => (
              <label key={i} className={`r ${f.zone === String(i) ? "on" : ""}`}>
                <input type="radio" name={`lp-zone-${slug}`} checked={f.zone === String(i)} onChange={() => set({ zone: String(i) })} />
                <span>{x.name}</span>
                <b>{free ? "ফ্রি" : tk(x.charge)}</b>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>পেমেন্ট</legend>
            <label className={`r ${f.pay === "cod" ? "on" : ""}`}>
              <input type="radio" name={`lp-pay-${slug}`} checked={f.pay === "cod"} onChange={() => set({ pay: "cod" })} />
              <span>ক্যাশ অন ডেলিভারি</span>
            </label>
            {shop.bkash && (
              <label className={`r ${f.pay === "bkash" ? "on" : ""}`}>
                <input type="radio" name={`lp-pay-${slug}`} checked={f.pay === "bkash"} onChange={() => set({ pay: "bkash" })} />
                <span>বিকাশ / নগদ</span>
              </label>
            )}
            {f.pay === "bkash" && shop.bkash && (
              <label className="f">
                <span>
                  <b>{tk(sub + charge)}</b> Send Money করুন <b>{shop.bkash}</b> নম্বরে, তারপর TrxID দিন
                </span>
                <input value={f.trx} onChange={(e) => set({ trx: e.target.value })} required maxLength={40} placeholder="যেমন: 9JK2AB3XYZ" />
              </label>
            )}
          </fieldset>
          <dl>
            <div>
              <dt>বইয়ের দাম</dt>
              <dd>{tk(sub)}</dd>
            </div>
            <div>
              <dt>ডেলিভারি চার্জ</dt>
              <dd>{z ? (charge ? tk(charge) : "ফ্রি") : "এলাকা বাছুন"}</dd>
            </div>
            <div className="tot">
              <dt>সর্বমোট</dt>
              <dd>{tk(sub + charge)}</dd>
            </div>
          </dl>
          {(err || stockErr) && (
            <p className="err" role="alert">
              {err || stockErr}
            </p>
          )}
          <button className="lp-btn v-solid z-l full" disabled={busy || !items.some((i) => i.ok)}>
            {busy ? "অর্ডার হচ্ছে…" : o.btn || "অর্ডার নিশ্চিত করুন"}
          </button>
        </div>
      </form>
    </div>
  );
}
