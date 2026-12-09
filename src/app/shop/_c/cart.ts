"use client";

/** কার্ট — ব্রাউজারে রাখা (localStorage); অর্ডারের সময় দাম সার্ভার থেকে আবার মিলিয়ে নেওয়া হবে */
export type CartLine = { id: number; variantId: number | null; name: string; variant: string | null; price: number; mrp: number; image: string | null; qty: number };
const KEY = "shop_cart_v1";

export function readCart(): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && Number(x.id) > 0 && Number(x.qty) > 0) : [];
  } catch {
    return [];
  }
}
export function writeCart(l: CartLine[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l.slice(0, 100)));
  } catch {
    /* প্রাইভেট মোডে জায়গা না থাকলে */
  }
  window.dispatchEvent(new Event("shop-cart"));
}
export function addToCart(line: Omit<CartLine, "qty">, qty = 1) {
  const l = readCart();
  const i = l.findIndex((x) => x.id === line.id && x.variantId === line.variantId);
  if (i >= 0) l[i] = { ...l[i], ...line, qty: Math.min(99, l[i].qty + qty) };
  else l.push({ ...line, qty: Math.min(99, qty) });
  writeCart(l);
}
export const cartCount = (l: CartLine[]) => l.reduce((a, x) => a + x.qty, 0);

/** উপরে ছোট বার্তা */
export function toast(msg: string, ok = true) {
  let d = document.getElementById("shop-toast");
  if (!d) {
    d = document.createElement("div");
    d.id = "shop-toast";
    d.className = "toast2";
    d.setAttribute("role", "status");
    (document.querySelector(".shop") ?? document.body).appendChild(d);
  }
  d.textContent = msg;
  d.style.background = ok ? "#198754" : "#dc3545";
  d.hidden = false;
  clearTimeout(Number(d.dataset.t));
  d.dataset.t = String(window.setTimeout(() => d && (d.hidden = true), 2400));
}
