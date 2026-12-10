"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readCart, writeCart, type CartLine } from "./cart";
import { coverStyle } from "./cover";

const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;

/** কার্ট: পরিমাণ বদলানো, মোছা, মোট → চেকআউট */
export function CartView({ base, note }: { base: string; note: string }) {
  const [l, setL] = useState<CartLine[] | null>(null);
  useEffect(() => {
    const up = () => setL(readCart());
    up();
    window.addEventListener("shop-cart", up);
    return () => window.removeEventListener("shop-cart", up);
  }, []);
  const set = (n: CartLine[]) => {
    setL(n);
    writeCart(n);
  };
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
  const total = l.reduce((a, x) => a + x.price * x.qty, 0);
  const saved = l.reduce((a, x) => a + Math.max(0, x.mrp - x.price) * x.qty, 0);
  return (
    <div className="sc cartw">
      <div className="cartl">
        {l.map((x, i) => (
          <div className="cl" key={`${x.id}-${x.variantId}`}>
            <Link href={`${base}/product/${x.id}`} className="clc">
              {x.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={x.image} alt="" />
              ) : (
                <span className="pcv" style={coverStyle(x.id)}>
                  {x.name}
                </span>
              )}
            </Link>
            <div className="cli">
              <Link href={`${base}/product/${x.id}`}>
                <b>{x.name}</b>
              </Link>
              {x.variant && <small>{x.variant}</small>}
              <span>
                {tk(x.price)}
                {x.mrp > x.price && <s>{tk(x.mrp)}</s>}
              </span>
            </div>
            <div className="qty">
              <div>
                <button onClick={() => set(l.map((y, k) => (k === i ? { ...y, qty: Math.max(1, y.qty - 1) } : y)))} aria-label="কমান">
                  −
                </button>
                <span>{x.qty}</span>
                <button onClick={() => set(l.map((y, k) => (k === i ? { ...y, qty: Math.min(99, y.qty + 1) } : y)))} aria-label="বাড়ান">
                  +
                </button>
              </div>
            </div>
            <b className="clt">{tk(x.price * x.qty)}</b>
            <button className="cld" onClick={() => set(l.filter((_, k) => k !== i))} aria-label="মুছুন">
              <i className="bi bi-trash" />
            </button>
          </div>
        ))}
      </div>
      <aside className="cartsum">
        <h3>অর্ডারের হিসাব</h3>
        <div>
          <span>বই/পণ্য ({l.reduce((a, x) => a + x.qty, 0)}টি)</span>
          <b>{tk(total)}</b>
        </div>
        {saved > 0 && (
          <div className="sv">
            <span>আপনার সাশ্রয়</span>
            <b>{tk(saved)}</b>
          </div>
        )}
        <div className="muted">ডেলিভারি চার্জ পরের ধাপে যোগ হবে</div>
        <Link className="ckout" href={`${base}/checkout`}>
          অর্ডার করুন <i className="bi bi-arrow-right" />
        </Link>
        {note && <p className="muted">{note}</p>}
      </aside>
    </div>
  );
}
