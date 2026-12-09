"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ProductVariant } from "@/lib/shop";
import { addToCart, toast } from "./cart";

const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;

/** বইয়ের পাতার দাম, সংস্করণ বাছাই, পরিমাণ আর কেনার বাটন */
export function ProductBuy({
  p,
  base,
  variantLabel,
}: {
  p: { id: number; name: string; image: string | null; mrp: number; price: number; discount: number; inStock: boolean; preorder: boolean; variants: ProductVariant[] };
  base: string;
  variantLabel: string;
}) {
  const router = useRouter();
  const vs = p.variants.length > 1 ? p.variants : [];
  const first = vs.findIndex((v) => v.inStock);
  const [vi, setVi] = useState(first >= 0 ? first : 0);
  const [qty, setQty] = useState(1);
  const v = vs[vi];
  const price = v ? v.price : p.price;
  const mrp = v ? v.mrp : p.mrp;
  const disc = v ? v.discount : p.discount;
  const ok = v ? v.inStock : p.inStock || p.preorder;
  const pre = v ? v.status === "PRE-ORDER" : p.preorder && !p.inStock;
  const add = (now: boolean) => {
    addToCart({ id: p.id, variantId: v?.id ?? null, name: p.name, variant: v?.label ?? null, price, mrp, image: p.image }, qty);
    if (now) router.push(`${base}/cart`);
    else toast(`কার্টে যোগ হয়েছে (${qty}টি)`);
  };
  return (
    <>
      <div className="pp">
        <span className="now">{tk(price)}</span>
        {disc > 0 && (
          <>
            <s>{tk(mrp)}</s>
            <span className="b">{disc}% ছাড়</span>
          </>
        )}
      </div>
      <div className={`stk ${ok ? "" : "no"}`}>
        <i className={`bi bi-${ok ? "check-circle" : "x-circle"}`} /> {pre ? "প্রি-অর্ডার চলছে" : ok ? "স্টকে আছে" : "স্টক নেই"}
      </div>
      {vs.length > 0 && (
        <>
          <div className="vlabel">{variantLabel}:</div>
          <div className="vrs">
            {vs.map((x, i) => (
              <button key={x.id} className={`vr ${i === vi ? "on" : ""} ${x.inStock ? "" : "out"}`} onClick={() => setVi(i)} aria-pressed={i === vi}>
                <b>{x.label}</b>
                <span>{x.inStock ? tk(x.price) : "স্টক নেই"}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {ok && (
        <>
          <div className="qty">
            পরিমাণ:
            <div>
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="কমান">
                −
              </button>
              <span>{qty}</span>
              <button onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="বাড়ান">
                +
              </button>
            </div>
          </div>
          <div className="pbt">
            <button className="g" onClick={() => add(false)}>
              <i className="bi bi-cart-plus" /> কার্টে যোগ করুন
            </button>
            <button className="r" onClick={() => add(true)}>
              <i className="bi bi-lightning-charge-fill" /> {pre ? "প্রি-অর্ডার করুন" : "এখনই কিনুন"}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** বইয়ের পরিচিতি / লেখক / প্রকাশনী — ট্যাব */
export function InfoTabs({ tabs }: { tabs: { key: string; label: string; html: string }[] }) {
  const [t, setT] = useState(tabs[0]?.key);
  const cur = tabs.find((x) => x.key === t) ?? tabs[0];
  if (!cur) return null;
  return (
    <div className="tabs2">
      <nav role="tablist">
        {tabs.map((x) => (
          <button key={x.key} role="tab" aria-selected={x.key === cur.key} className={x.key === cur.key ? "on" : ""} onClick={() => setT(x.key)}>
            {x.label}
          </button>
        ))}
      </nav>
      <div className="tc" dangerouslySetInnerHTML={{ __html: cur.html }} />
    </div>
  );
}
