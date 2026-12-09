"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cartCount, readCart } from "./cart";

/** হেডারের কার্ট বাটন — কার্ট বদলালে সংখ্যা নিজে থেকে বদলায় */
export function CartBadge({ href }: { href: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const up = () => setN(cartCount(readCart()));
    up();
    window.addEventListener("shop-cart", up);
    window.addEventListener("storage", up);
    return () => {
      window.removeEventListener("shop-cart", up);
      window.removeEventListener("storage", up);
    };
  }, []);
  return (
    <Link className="hb" href={href} title="কার্ট">
      <i className="bi bi-bag" />
      {n > 0 && <span className="bdg2">{n}</span>}
      <small>কার্ট</small>
    </Link>
  );
}
