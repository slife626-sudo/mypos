"use client";

import { useRouter } from "next/navigation";
import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { LpItem } from "@/lib/landing-shared";
import type { LookInside } from "@/lib/look-inside";
import { addToCart, toast } from "../_c/cart";
import { LookModal } from "../_c/LookInside";
import { goods, startPixel, track } from "./pixel";

/** ল্যান্ডিং পেইজের যেসব অংশে ব্রাউজারের কাজ আছে */

/** বই কার্টে দিয়ে সোজা চেকআউট; একাধিক সংস্করণ থাকলে বইয়ের পাতায় গিয়ে বাছতে হয় */
export function LpBuy({ b, base, className, style, children }: { b: LpItem | null; base: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const router = useRouter();
  const ok = Boolean(b && (b.inStock || b.preorder));
  return (
    <button
      type="button"
      className={className}
      style={style}
      disabled={!ok}
      onClick={() => {
        if (!b) return;
        if (b.variantCount > 1) {
          toast("সংস্করণ বেছে নিন");
          router.push(`${base}/product/${b.id}`);
          return;
        }
        addToCart({ id: b.id, variantId: null, name: b.name, variant: null, price: b.price, mrp: b.mrp, image: b.image });
        const g = goods([{ id: b.id, qty: 1, price: b.price }]);
        track("AddToCart", g);
        track("InitiateCheckout", g);
        router.push(`${base}/checkout`);
      }}
    >
      {children}
    </button>
  );
}

export function LpLook({ look, title, image, className, style, children }: { look: NonNullable<LookInside>; title: string; image: string | null; className?: string; style?: CSSProperties; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} style={style} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <LookModal look={look} title={title} image={image} open onClose={() => setOpen(false)} />}
    </>
  );
}

const p2 = (x: number) => x.toLocaleString("bn-BD", { minimumIntegerDigits: 2 });
export function LpCountdown({ end, label, over, v, style }: { end: string; label: string; over: string; v: string; style: CSSProperties }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? null : Math.max(0, Math.floor((new Date(end).getTime() - now) / 1000));
  if (left === 0) return over ? <p className="lp-cdover">{over}</p> : null;
  const x = left ?? 0;
  const parts: [number, string][] = [
    [Math.floor(x / 86400), "দিন"],
    [Math.floor((x % 86400) / 3600), "ঘণ্টা"],
    [Math.floor((x % 3600) / 60), "মিনিট"],
    [x % 60, "সেকেন্ড"],
  ];
  return (
    <div className={`lp-cd cd-${v}`} style={style}>
      {label && <p>{label}</p>}
      <div role="timer">
        {parts.map(([k, l]) => (
          <span key={l}>
            <b>{left === null ? "––" : p2(k)}</b>
            <small>{l}</small>
          </span>
        ))}
      </div>
    </div>
  );
}

/** পাশে সরে এমন সারি — আঙুলে টেনে বা তীর দিয়ে */
export function LpSlide({ children, style }: { children: ReactNode; style: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="lp-slw">
      <button type="button" className="l" onClick={() => go(-1)} aria-label="আগে">
        <i className="bi bi-chevron-left" />
      </button>
      <div className="lp-sl" ref={ref} style={style}>
        {Children.map(children, (c) => (
          <div>{c}</div>
        ))}
      </div>
      <button type="button" className="r" onClick={() => go(1)} aria-label="পরে">
        <i className="bi bi-chevron-right" />
      </button>
    </div>
  );
}

/** মোবাইলে নিচে লেগে থাকা বোতাম — অর্ডার ফর্ম পর্দায় এলে সরে যায় */
export function LpSticky({ children, edit }: { children: ReactNode; edit: boolean }) {
  const [hide, setHide] = useState(false);
  useEffect(() => {
    const el = document.getElementById("lp-order");
    if (!el || edit) return;
    const o = new IntersectionObserver(([e]) => setHide(e.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    o.observe(el);
    return () => o.disconnect();
  }, [edit]);
  return <div className={`lp-bar ${hide ? "off" : ""}`}>{children}</div>;
}

/** Facebook Pixel: পেইজ দেখা, মূল বই দেখা, আর কল/WhatsApp চাপা (অর্ডারের হিসাব OrderForm ও চেকআউটে) */
export function LpPixel({ id, view }: { id: string; view: { id: number; name: string; price: number } | null }) {
  const v = useRef(view);
  useEffect(() => {
    startPixel(id);
    if (v.current) track("ViewContent", { ...goods([{ ...v.current, qty: 1 }]), content_name: v.current.name });
    const on = (e: MouseEvent) => {
      const h = e.target instanceof Element ? e.target.closest(".lp a[href]")?.getAttribute("href") : null;
      if (h && /^(tel:|https:\/\/wa\.me\/)/.test(h)) track("Contact");
    };
    document.addEventListener("click", on);
    return () => document.removeEventListener("click", on);
  }, [id]);
  return null;
}

/** শুধু ওয়েবসাইটে: নিচে নামলে অ্যানিমেশন, আর পেইজ কতবার দেখা হলো গোনা */
export function LpLive({ slug, count }: { slug: string; count: boolean }) {
  useEffect(() => {
    // পর্দার নিচের জিনিসগুলো অপেক্ষায় থাকে, পর্দায় এলে অ্যানিমেশন শুরু (JS না চললেও সব দেখা যায়)
    const o = new IntersectionObserver(
      (l) =>
        l.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.remove("lp-wait");
          o.unobserve(e.target);
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    document.querySelectorAll<HTMLElement>(".lp .lp-an").forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      el.classList.add("lp-wait");
      o.observe(el);
    });
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    if (!count) return;
    try {
      const k = `lpv_${slug}`;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    } catch {
      /* প্রাইভেট মোড */
    }
    fetch("/api/public/lp-view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }), keepalive: true }).catch(() => {});
  }, [slug, count]);
  return null;
}
