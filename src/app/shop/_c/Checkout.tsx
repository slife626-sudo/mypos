"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { readCart, writeCart, type CartLine } from "./cart";
import { coverStyle } from "./cover";
import { trackOrder } from "../_lp/pixel";

const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;
const FORM_KEY = "shop_ck_v1";

type Cfg = { zones: { name: string; charge: number }[]; freeOver: number; bkash: string; hotline: string; orderNote: string; shipNote: string };
type Done = { id: number; total: number; charge: number; name: string; phone: string; pay: string };

/** চেকআউট: নাম, মোবাইল, ঠিকানা, এলাকা, পেমেন্ট → অর্ডার ERP-র ড্রাফট বক্সে */
export function Checkout({ base, cfg }: { base: string; cfg: Cfg }) {
  const [l, setL] = useState<CartLine[] | null>(null);
  const [f, setF] = useState({ name: "", phone: "", address: "", zone: "", note: "", pay: "cod", trx: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [campFree, setCampFree] = useState(false);

  useEffect(() => {
    const cart = readCart();
    setL(cart);
    // সার্ভার থেকে আজকের দাম (ক্যাম্পেইনের ছাড়সহ) ও ফ্রি শিপিং মিলিয়ে নেওয়া
    if (cart.length)
      fetch("/api/public/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quote: true, lines: cart.map((x) => ({ id: x.id, variantId: x.variantId, qty: x.qty })) }),
      })
        .then((r) => r.json())
        .then((j) => {
          if (!j.ok) return setErr(j.error || "");
          setCampFree(Boolean(j.campFree));
          type Pr = { id: number; variantId: number | null; price: number; mrp: number };
          const pr = (j.prices ?? []) as Pr[];
          const next = cart.map((x) => {
            const m = pr.find((y) => y.id === x.id && (y.variantId ?? null) === (x.variantId ?? null));
            return m ? { ...x, price: m.price, mrp: m.mrp } : x;
          });
          if (next.some((x, i) => x.price !== cart[i].price || x.mrp !== cart[i].mrp)) {
            setL(next);
            writeCart(next);
          }
        })
        .catch(() => {});
    // আগের বার দেওয়া নাম/নম্বর/ঠিকানা মনে রাখা (এই ব্রাউজারেই)
    try {
      const v = JSON.parse(localStorage.getItem(FORM_KEY) || "{}");
      setF((x) => ({ ...x, name: v.name ?? "", phone: v.phone ?? "", address: v.address ?? "", zone: v.zone ?? "" }));
    } catch {
      /* কিছু না */
    }
  }, []);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  if (done)
    return (
      <div className="sc ckdone">
        <div className="ckok">
          <i className="bi bi-check-lg" />
        </div>
        <h1>অর্ডার সম্পন্ন হয়েছে!</h1>
        <p className="ckno">
          অর্ডার নম্বর: <b>D-{done.id}</b>
        </p>
        <p>
          মোট <b>{tk(done.total)}</b>
          {done.charge > 0 ? ` (ডেলিভারি চার্জ ${tk(done.charge)} সহ)` : " (ডেলিভারি ফ্রি)"} · {done.pay}
        </p>
        {cfg.orderNote && <p className="muted">{cfg.orderNote}</p>}
        {cfg.hotline && (
          <p className="muted">
            যেকোনো প্রয়োজনে কল করুন: <a href={`tel:${cfg.hotline.replace(/\s/g, "")}`}>{cfg.hotline}</a> — অর্ডার নম্বরটা বলবেন।
          </p>
        )}
        <Link className="ckout ckback" href={base || "/"}>
          আরও বই দেখুন
        </Link>
      </div>
    );

  if (l === null) return <div className="sc empty">লোড হচ্ছে…</div>;
  if (!l.length)
    return (
      <div className="sc empty">
        <i className="bi bi-bag" style={{ fontSize: 40 }} />
        <p>কার্ট খালি</p>
        <Link className="more" href={base || "/"}>
          বই দেখুন
        </Link>
      </div>
    );

  const sub = l.reduce((a, x) => a + x.price * x.qty, 0);
  const z = f.zone === "" ? null : cfg.zones[Number(f.zone)];
  const free = campFree || (cfg.freeOver > 0 && sub >= cfg.freeOver);
  const charge = z ? (free ? 0 : z.charge) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (f.zone === "") return setErr("ডেলিভারি এলাকা বেছে নিন");
    setBusy(true);
    try {
      const r = await fetch("/api/public/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, zone: Number(f.zone), lines: l.map((x) => ({ id: x.id, variantId: x.variantId, qty: x.qty })) }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: "সার্ভার থেকে উত্তর আসেনি" }));
      if (!j.ok) {
        setErr(j.error || "অর্ডার নেওয়া যায়নি");
        return;
      }
      try {
        localStorage.setItem(FORM_KEY, JSON.stringify({ name: f.name, phone: f.phone, address: f.address, zone: f.zone }));
      } catch {
        /* কিছু না */
      }
      // ল্যান্ডিং পেইজ থেকে এসে থাকলে তবেই Facebook Pixel চালু থাকে
      trackOrder(j.id, l, Number(j.subtotal) || sub);
      writeCart([]);
      setDone({ id: j.id, total: j.total, charge: j.charge, name: f.name, phone: f.phone, pay: f.pay === "bkash" ? "বিকাশ/নগদ" : "ক্যাশ অন ডেলিভারি" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErr("ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sc cartw ckw" onSubmit={submit}>
      <div className="ckf">
        <section>
          <h2>
            <span>১</span> ডেলিভারির তথ্য
          </h2>
          <div className="ckg">
            <label>
              আপনার নাম *
              <input value={f.name} onChange={(e) => set({ name: e.target.value })} required maxLength={100} autoComplete="name" placeholder="পূর্ণ নাম" />
            </label>
            <label>
              মোবাইল নম্বর *
              <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} required inputMode="tel" maxLength={20} autoComplete="tel" placeholder="01XXXXXXXXX" />
            </label>
            <label className="wide">
              পূর্ণ ঠিকানা *
              <textarea value={f.address} onChange={(e) => set({ address: e.target.value })} required rows={2} maxLength={500} autoComplete="street-address" placeholder="বাসা/রোড, এলাকা, থানা, জেলা" />
            </label>
            {/* বটের জন্য লুকানো ঘর — মানুষ দেখে না */}
            <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set({ website: e.target.value })} aria-hidden="true" />
          </div>
        </section>

        <section>
          <h2>
            <span>২</span> ডেলিভারি এলাকা
          </h2>
          <div className="ckopts">
            {cfg.zones.map((x, i) => (
              <label key={i} className={f.zone === String(i) ? "on" : ""}>
                <input type="radio" name="zone" checked={f.zone === String(i)} onChange={() => set({ zone: String(i) })} />
                <span>{x.name}</span>
                <b>{free ? "ফ্রি" : tk(x.charge)}</b>
              </label>
            ))}
          </div>
          {campFree && <p className="ckfree"><i className="bi bi-truck" /> ফ্রি শিপিং অফারের বই আছে — পুরো অর্ডারে ডেলিভারি চার্জ ফ্রি!</p>}
          {cfg.shipNote && <p className="muted">{cfg.shipNote}</p>}
        </section>

        <section>
          <h2>
            <span>৩</span> পেমেন্ট
          </h2>
          <div className="ckopts">
            <label className={f.pay === "cod" ? "on" : ""}>
              <input type="radio" name="pay" checked={f.pay === "cod"} onChange={() => set({ pay: "cod" })} />
              <span>
                <i className="bi bi-cash-coin" /> ক্যাশ অন ডেলিভারি
                <small>বই হাতে পেয়ে টাকা দিন</small>
              </span>
            </label>
            {cfg.bkash && (
              <label className={f.pay === "bkash" ? "on" : ""}>
                <input type="radio" name="pay" checked={f.pay === "bkash"} onChange={() => set({ pay: "bkash" })} />
                <span>
                  <i className="bi bi-phone" /> বিকাশ / নগদ
                  <small>আগে টাকা পাঠিয়ে TrxID দিন</small>
                </span>
              </label>
            )}
          </div>
          {f.pay === "bkash" && cfg.bkash && (
            <div className="ckbk">
              <p>
                <b>{tk(sub + charge)}</b> পাঠান এই নম্বরে (Send Money): <b className="num">{cfg.bkash}</b>
              </p>
              <label>
                TrxID *
                <input value={f.trx} onChange={(e) => set({ trx: e.target.value })} required maxLength={40} placeholder="যেমন: 9JK2AB3XYZ" />
              </label>
            </div>
          )}
          <label className="cknote">
            অর্ডার নিয়ে কিছু বলার থাকলে (ঐচ্ছিক)
            <textarea value={f.note} onChange={(e) => set({ note: e.target.value })} rows={2} maxLength={500} />
          </label>
        </section>
      </div>

      <aside className="cartsum">
        <h3>আপনার অর্ডার</h3>
        <ul className="ckitems">
          {l.map((x) => (
            <li key={`${x.id}-${x.variantId}`}>
              {x.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={x.image} alt="" />
              ) : (
                <span className="pcv" style={coverStyle(x.id)} />
              )}
              <div>
                <b>{x.name}</b>
                {x.variant && <small>{x.variant}</small>}
                <small>
                  {x.qty} × {tk(x.price)}
                </small>
              </div>
              <span>{tk(x.price * x.qty)}</span>
            </li>
          ))}
        </ul>
        <div>
          <span>বই/পণ্য</span>
          <b>{tk(sub)}</b>
        </div>
        <div>
          <span>ডেলিভারি চার্জ</span>
          <b>{z ? (charge ? tk(charge) : "ফ্রি") : "—"}</b>
        </div>
        <div className="cktot">
          <span>সর্বমোট</span>
          <b>{tk(sub + charge)}</b>
        </div>
        {err && <p className="ckerr">{err}</p>}
        <button className="ckout" disabled={busy}>
          {busy ? "অর্ডার হচ্ছে…" : "অর্ডার নিশ্চিত করুন"}
        </button>
        <Link href={`${base}/cart`} className="muted ckedit">
          ← কার্টে ফিরে বদলান
        </Link>
      </aside>
    </form>
  );
}
