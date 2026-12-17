"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ProductVariant } from "@/lib/shop";
import { addToCart, toast } from "./cart";
import { QtyInput, WishHeart } from "./Wish";

const tk = (n: number) => `৳ ${Math.round(n).toLocaleString("en-US")}`;

/** বইয়ের পাতার দাম, সংস্করণ বাছাই, পরিমাণ আর কেনার বাটন */
export function ProductBuy({
  p,
  base,
  variantLabel,
  excerpt,
  pack,
}: {
  p: { id: number; name: string; image: string | null; mrp: number; price: number; discount: number; inStock: boolean; preorder: boolean; upcoming: boolean; variants: ProductVariant[] };
  base: string;
  variantLabel: string;
  /** বিবরণের শুরুর অংশ (সাধারণ লেখা) */
  excerpt?: string;
  /** প্যাকেজ: কয়টা বই, আলাদা কিনলে মোট কত */
  pack?: { books: number; separate: number };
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
  const upc = !ok && (v ? v.status === "UPCOMING" : p.upcoming);
  // সম্ভাব্য প্রকাশের তারিখ (বারকোডের Launch date থেকে)
  const launch = upc ? (v ?? p.variants.find((x) => x.status === "UPCOMING"))?.launch ?? null : null;
  const BNM = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
  const bnd = (d: string) => `${Number(d.slice(8, 10)).toLocaleString("bn-BD")} ${BNM[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(0, 4)).toLocaleString("bn-BD", { useGrouping: false })}`;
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
      {/* ছাড়ের % উপরেই আছে; এখানে শুধু প্যাকেজের লাভ একবার */}
      {pack && (
        <div className="ppk">
          <i className="bi bi-box-seam" />
          <div>
            <b>{pack.books.toLocaleString("bn-BD")}টি বইয়ের প্যাকেজ</b>
            {pack.separate > price && (
              <span>
                আলাদা কিনলে {tk(pack.separate)}, প্যাকেজে <em>{tk(pack.separate - price)} কম</em>
              </span>
            )}
          </div>
          <a href="#package">
            বইগুলো দেখুন <i className="bi bi-chevron-down" />
          </a>
        </div>
      )}
      {excerpt && (
        <div className="pexc">
          <p>{excerpt}</p>
          <button type="button" onClick={() => openInfo("intro")}>
            আরও দেখুন <i className="bi bi-chevron-down" />
          </button>
        </div>
      )}
      <div className={`stk ${ok ? "" : upc ? "upc" : "no"}`}>
        <i className={`bi bi-${ok ? "check-circle" : upc ? "hourglass-split" : "x-circle"}`} /> {pre ? "প্রি-অর্ডার চলছে" : ok ? "স্টকে আছে" : upc ? (launch ? `প্রকাশিতব্য — সম্ভাব্য প্রকাশ ${bnd(launch)}` : "প্রকাশিতব্য — শীঘ্রই আসছে") : "স্টক নেই"}
      </div>
      {vs.length > 0 && (
        <>
          <div className="vlabel">{variantLabel}:</div>
          <div className="vrs">
            {vs.map((x, i) => (
              <button key={x.id} className={`vr ${i === vi ? "on" : ""} ${x.inStock ? "" : "out"}`} onClick={() => setVi(i)} aria-pressed={i === vi}>
                <b>{x.label}</b>
                <span>{x.inStock ? tk(x.price) : x.status === "UPCOMING" ? "প্রকাশিতব্য" : "স্টক নেই"}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {ok && (
          <div className="qty">
            পরিমাণ:
            <QtyInput value={qty} onChange={setQty} />
          </div>
      )}
      <div className="pbt">
        {ok && (
          <>
            <button className="g" onClick={() => add(false)}>
              <i className="bi bi-cart-plus" /> কার্টে যোগ করুন
            </button>
            <button className="r" onClick={() => add(true)}>
              <i className="bi bi-lightning-charge-fill" /> {pre ? "প্রি-অর্ডার করুন" : "এখনই কিনুন"}
            </button>
          </>
        )}
        <WishHeart full item={{ id: p.id, name: p.name, price: p.price, mrp: p.mrp, image: p.image, variantCount: p.variants.length, inStock: p.inStock, preorder: p.preorder, upcoming: p.upcoming }} />
        <Share title={p.name} />
      </div>
    </>
  );
}

/** নিচের ট্যাবে নিয়ে যায় ও সেই ট্যাব খুলে পুরো লেখা দেখায় */
function openInfo(key: string) {
  window.dispatchEvent(new CustomEvent("shop-info", { detail: key }));
  document.getElementById("info")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** শেয়ার: Facebook, WhatsApp, লিংক কপি, মোবাইলের শেয়ার মেনু */
function Share({ title }: { title: string }) {
  const [native, setNative] = useState(false);
  useEffect(() => setNative(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  const url = () => window.location.href.split("#")[0];
  const open = (u: string) => window.open(u, "_blank", "noopener,width=640,height=560");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      toast("লিংক কপি হয়েছে");
    } catch {
      toast("কপি করা যায়নি", false);
    }
  };
  return (
    <div className="pshare">
      <span>শেয়ার:</span>
      <button type="button" className="fb" title="Facebook-এ শেয়ার" aria-label="Facebook-এ শেয়ার" onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`)}>
        <i className="bi bi-facebook" />
      </button>
      <button type="button" className="wa" title="WhatsApp-এ পাঠান" aria-label="WhatsApp-এ পাঠান" onClick={() => open(`https://wa.me/?text=${encodeURIComponent(`${title}\n${url()}`)}`)}>
        <i className="bi bi-whatsapp" />
      </button>
      <button type="button" className="cp" title="লিংক কপি" aria-label="লিংক কপি" onClick={copy}>
        <i className="bi bi-link-45deg" />
      </button>
      {native && (
        <button type="button" className="mo" title="আরও" aria-label="আরও জায়গায় শেয়ার" onClick={() => navigator.share({ title, url: url() }).catch(() => {})}>
          <i className="bi bi-share" />
        </button>
      )}
    </div>
  );
}

export type InfoTab = { key: string; label: string; html?: string; people?: { name: string; image: string | null; href: string; linkText: string; html: string }[] };

/** বইয়ের পরিচিতি / লেখক / অনুবাদক / সম্পাদক / প্রকাশনী — ট্যাব; লম্বা লেখা ছোট করে "আরও দেখুন" */
export function InfoTabs({ tabs }: { tabs: InfoTab[] }) {
  const [t, setT] = useState(tabs[0]?.key);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const k = (e as CustomEvent<string>).detail;
      if (tabs.some((x) => x.key === k)) setT(k);
      setOpen(true);
    };
    window.addEventListener("shop-info", on);
    return () => window.removeEventListener("shop-info", on);
  }, [tabs]);
  const cur = tabs.find((x) => x.key === t) ?? tabs[0];
  if (!cur) return null;
  return (
    <div className="tabs2" id="info">
      <nav role="tablist">
        {tabs.map((x) => (
          <button
            key={x.key}
            role="tab"
            aria-selected={x.key === cur.key}
            className={x.key === cur.key ? "on" : ""}
            onClick={() => {
              setT(x.key);
              setOpen(false);
            }}
          >
            {x.label}
          </button>
        ))}
      </nav>
      <div className="tc">
        {cur.html !== undefined && <Clamp key={cur.key} html={cur.html} open={open} setOpen={setOpen} />}
        {cur.people?.map((x) => <PersonInfo key={cur.key + x.href} x={x} />)}
      </div>
    </div>
  );
}

/** একজনের ছবি, নাম, লিংক ও পরিচিতি (পরিচিতি না থাকলে শুধু নাম) */
function PersonInfo({ x }: { x: NonNullable<InfoTab["people"]>[number] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tcp">
      <div className="tch">
        {x.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={x.image} alt="" />
        ) : (
          <span>{x.name.trim()[0]}</span>
        )}
        <div>
          <b>{x.name}</b>
          <a href={x.href}>
            {x.linkText} <i className="bi bi-arrow-right" />
          </a>
        </div>
      </div>
      {x.html && <Clamp html={x.html} open={open} setOpen={setOpen} />}
    </div>
  );
}

/** লেখা ২২০px-এর বেশি লম্বা হলে কেটে দেখায় */
function Clamp({ html, open, setOpen }: { html: string; open: boolean; setOpen: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setLong(el.scrollHeight > 260);
  }, [html]);
  return (
    <>
      <div ref={ref} className={`tcb ${long && !open ? "cut" : ""}`} dangerouslySetInnerHTML={{ __html: html }} />
      {long && (
        <button type="button" className="tcm" onClick={() => setOpen(!open)}>
          {open ? (
            <>
              কম দেখুন <i className="bi bi-chevron-up" />
            </>
          ) : (
            <>
              আরও দেখুন <i className="bi bi-chevron-down" />
            </>
          )}
        </button>
      )}
    </>
  );
}
