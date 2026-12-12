"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { addToCart, toast } from "./cart";

export type CardInfo = { id: number; name: string; price: number; mrp: number; image: string | null; variantCount: number; inStock: boolean; preorder: boolean; upcoming?: boolean };

/** বইয়ের কার্ডের "এখনই কিনুন" / "কার্টে" — একাধিক সংস্করণ থাকলে বইয়ের পাতায় গিয়ে বাছতে হয় */
export function AddButtons({ b, base }: { b: CardInfo; base: string }) {
  const router = useRouter();
  // প্রকাশিতব্য: অর্ডার নয়, বিস্তারিত দেখার বোতাম
  if (!b.inStock && !b.preorder && b.upcoming)
    return (
      <div className="acts">
        <Link className="upc" href={`${base}/product/${b.id}`}>
          <i className="bi bi-hourglass-split" /> শীঘ্রই আসছে
        </Link>
      </div>
    );
  if (!b.inStock && !b.preorder)
    return (
      <div className="acts">
        <button className="cart" disabled style={{ opacity: 0.6, borderColor: "#9ca3af", color: "#6c757d" }}>
          স্টক নেই
        </button>
      </div>
    );
  const add = (now: boolean) => {
    if (b.variantCount > 1) {
      toast("সংস্করণ বেছে নিন");
      router.push(`${base}/product/${b.id}`);
      return;
    }
    addToCart({ id: b.id, variantId: null, name: b.name, variant: null, price: b.price, mrp: b.mrp, image: b.image });
    if (now) router.push(`${base}/cart`);
    else toast("কার্টে যোগ হয়েছে");
  };
  return (
    <div className="acts">
      <button className="buy" onClick={() => add(true)}>
        {b.preorder && !b.inStock ? "প্রি-অর্ডার" : "এখনই কিনুন"}
      </button>
      <button className="cart" onClick={() => add(false)} aria-label="কার্টে যোগ করুন">
        <i className="bi bi-cart-plus" /> কার্টে
      </button>
    </div>
  );
}
