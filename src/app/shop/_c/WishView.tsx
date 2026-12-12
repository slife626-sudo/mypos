"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addToCart, readCart, readWish, toast, writeWish, type WishItem } from "./cart";
import { coverStyle } from "./cover";

const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;
const BN = "০১২৩৪৫৬৭৮৯";
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[Number(d)]);

type Live = { id: number; name: string; nameBn: string | null; price: number; mrp: number; image: string | null; author: string | null; inStock: boolean; preorder: boolean; upcoming: boolean; variantCount: number };

/** উইশলিস্ট: বইগুলোর তালিকা, মোট মূল্য, কার্টে যোগ, বাদ, সব খালি */
export function WishView({ base }: { base: string }) {
  const [l, setL] = useState<WishItem[] | null>(null);
  const [gone, setGone] = useState<Set<number>>(new Set());
  const [fresh, setFresh] = useState(false);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    const up = () => setL(readWish());
    up();
    window.addEventListener("shop-wish", up);
    window.addEventListener("storage", up);
    // দাম ও স্টক সার্ভার থেকে হালনাগাদ
    const w = readWish();
    if (w.length)
      fetch(`/api/public/items?ids=${w.map((x) => x.id).join(",")}&limit=100`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { items?: Live[] } | null) => {
          if (!j?.items) return;
          const m = new Map(j.items.map((x) => [x.id, x]));
          const cur = readWish();
          setGone(new Set(cur.filter((x) => !m.has(x.id)).map((x) => x.id)));
          writeWish(
            cur.map((x) => {
              const v = m.get(x.id);
              return v
                ? { id: x.id, name: v.nameBn || v.name, price: v.price, mrp: v.mrp, image: v.image, author: v.author, variantCount: v.variantCount, inStock: v.inStock, preorder: v.preorder, upcoming: v.upcoming }
                : x;
            }),
          );
          setFresh(true);
        })
        .catch(() => {});
    else setFresh(true);
    return () => {
      window.removeEventListener("shop-wish", up);
      window.removeEventListener("storage", up);
    };
  }, []);

  if (l === null) return <div className="sc empty">লোড হচ্ছে…</div>;
  if (!l.length)
    return (
      <div className="sc empty">
        <i className="bi bi-heart" style={{ fontSize: 40, color: "#dc3545" }} />
        <p>উইশলিস্টে কোনো বই নেই</p>
        <p className="muted" style={{ fontSize: 14 }}>পছন্দের বইয়ের ছবির কোণের ♡ চাপলে এখানে জমা থাকবে</p>
        <Link className="more" href={base || "/"}>
          বই দেখুন
        </Link>
      </div>
    );

  const ok = (x: WishItem) => !gone.has(x.id) && (x.inStock || x.preorder);
  const live = l.filter((x) => !gone.has(x.id));
  const mrpT = live.reduce((a, x) => a + x.mrp, 0);
  const priceT = live.reduce((a, x) => a + x.price, 0);
  const orderable = l.filter(ok);
  const orderT = orderable.reduce((a, x) => a + x.price, 0);
  const remove = (id: number) => writeWish(readWish().filter((x) => x.id !== id));
  const toCart = (x: WishItem) => addToCart({ id: x.id, variantId: null, name: x.name, variant: null, price: x.price, mrp: x.mrp, image: x.image });
  const allToCart = () => {
    const inCart = new Set(readCart().map((c) => c.id));
    const can = orderable.filter((x) => x.variantCount <= 1 && !inCart.has(x.id));
    can.forEach(toCart);
    const multi = orderable.filter((x) => x.variantCount > 1).length;
    toast(can.length ? `${bn(can.length)}টি বই কার্টে যোগ হয়েছে${multi ? ` · ${bn(multi)}টির সংস্করণ বেছে নিতে হবে` : ""}` : multi ? "এগুলোর সংস্করণ বইয়ের পাতা থেকে বেছে নিন" : "সবগুলো আগেই কার্টে আছে");
  };

  return (
    <div className="sc cartw">
      <div className="cartl">
        {l.map((x) => {
          const href = `${base}/product/${x.id}`;
          const st = gone.has(x.id) ? "এখন পাওয়া যাচ্ছে না" : x.inStock ? (x.preorder ? "প্রি-অর্ডার" : "স্টকে আছে") : x.preorder ? "প্রি-অর্ডার" : x.upcoming ? "প্রকাশিতব্য" : "স্টক নেই";
          const stc = gone.has(x.id) || (!x.inStock && !x.preorder) ? (x.upcoming ? "upc" : "no") : "";
          return (
            <div className="cl wl" key={x.id}>
              <Link href={href} className="clc">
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
                <Link href={href}>
                  <b>{x.name}</b>
                </Link>
                {x.author && <small>{x.author}</small>}
                <span>
                  {tk(x.price)}
                  {x.mrp > x.price && <s>{tk(x.mrp)}</s>}
                </span>
                <em className={`wst ${stc}`}>{st}</em>
              </div>
              <div className="wla">
                {ok(x) &&
                  (x.variantCount > 1 ? (
                    <Link className="wlc" href={href}>
                      সংস্করণ বাছুন
                    </Link>
                  ) : (
                    <button className="wlc" onClick={() => (toCart(x), toast("কার্টে যোগ হয়েছে"))}>
                      <i className="bi bi-cart-plus" /> কার্টে
                    </button>
                  ))}
              </div>
              <button className="cld" onClick={() => remove(x.id)} aria-label="উইশলিস্ট থেকে বাদ দিন" title="বাদ দিন">
                <i className="bi bi-trash" />
              </button>
            </div>
          );
        })}
        <div className="clbar">
          <Link href={base || "/"}>
            <i className="bi bi-arrow-left" /> আরও বই দেখুন
          </Link>
          {ask ? (
            <span className="clq">
              উইশলিস্টের সব বই বাদ দেবেন?
              <button className="y" onClick={() => (writeWish([]), setAsk(false))}>
                হ্যাঁ, খালি করুন
              </button>
              <button onClick={() => setAsk(false)}>না</button>
            </span>
          ) : (
            <button className="cempty" onClick={() => setAsk(true)}>
              <i className="bi bi-trash3" /> উইশলিস্ট খালি করুন
            </button>
          )}
        </div>
      </div>
      <aside className="cartsum">
        <h3>
          <i className="bi bi-heart-fill" style={{ color: "#dc3545" }} /> উইশলিস্টের হিসাব
        </h3>
        <div>
          <span>মোট বই</span>
          <b>{bn(live.length)}টি</b>
        </div>
        <div>
          <span>মুদ্রিত মূল্য</span>
          <b>{tk(mrpT)}</b>
        </div>
        {mrpT > priceT && (
          <div className="sv">
            <span>ছাড়</span>
            <b>− {tk(mrpT - priceT)}</b>
          </div>
        )}
        <div className="cktot">
          <span>মোট মূল্য</span>
          <b>{tk(priceT)}</b>
        </div>
        {orderable.length < live.length && (
          <div className="muted" style={{ fontSize: 13 }}>
            এখন অর্ডারযোগ্য {bn(orderable.length)}টি — {tk(orderT)}
          </div>
        )}
        {orderable.length > 0 && (
          <button className="ckout" onClick={allToCart}>
            <i className="bi bi-cart-plus" /> সব কার্টে যোগ করুন
          </button>
        )}
        <Link className="wlgo" href={`${base}/cart`}>
          কার্টে যান <i className="bi bi-arrow-right" />
        </Link>
        {!fresh && <p className="muted" style={{ fontSize: 12 }}>দাম হালনাগাদ হচ্ছে…</p>}
      </aside>
    </div>
  );
}
