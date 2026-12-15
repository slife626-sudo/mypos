"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cartCount, readCart, readWish, toast } from "./cart";

const bn = (n: number) => n.toLocaleString("bn-BD");

/** মেনুর উপরের তিন ঘর: উইশলিস্ট · কার্ট · কল */
export function MenuQuick({ base, tel }: { base: string; tel: string }) {
  const [c, setC] = useState({ w: 0, k: 0 });
  useEffect(() => {
    const up = () => setC({ w: readWish().length, k: cartCount(readCart()) });
    up();
    for (const e of ["shop-wish", "shop-cart", "storage"]) window.addEventListener(e, up);
    return () => {
      for (const e of ["shop-wish", "shop-cart", "storage"]) window.removeEventListener(e, up);
    };
  }, []);
  return (
    <div className="mnq">
      <Link href={`${base}/wishlist`}>
        <i className="bi bi-heart" />
        <span>উইশলিস্ট{c.w > 0 && ` (${bn(c.w)})`}</span>
      </Link>
      <Link href={`${base}/cart`}>
        <i className="bi bi-cart3" />
        <span>কার্ট{c.k > 0 && ` (${bn(c.k)})`}</span>
      </Link>
      {tel ? (
        <a href={`tel:${tel}`}>
          <i className="bi bi-telephone" />
          <span>কল করুন</span>
        </a>
      ) : (
        <Link href={`${base}/offers`}>
          <i className="bi bi-fire" />
          <span>অফার</span>
        </Link>
      )}
    </div>
  );
}

/** "ওয়েবসাইট শেয়ার করুন" — ফোনের শেয়ার মেনু, না থাকলে লিংক কপি */
export function ShareSite({ name }: { name: string }) {
  const go = async () => {
    const url = window.location.origin + (window.location.pathname.startsWith("/shop") ? "/shop" : "/");
    try {
      if (navigator.share) return await navigator.share({ title: name, url });
      await navigator.clipboard.writeText(url);
      toast("লিংক কপি হয়েছে");
    } catch {
      /* বাতিল */
    }
  };
  return (
    <button type="button" className="mnr" onClick={go}>
      <span className="mni">
        <i className="bi bi-share" />
      </span>
      <span>ওয়েবসাইট শেয়ার করুন</span>
      <i className="bi bi-chevron-right mnc" />
    </button>
  );
}
