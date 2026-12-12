"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { addToCart, toast } from "./cart";

type Book = {
  id: number;
  name: string;
  author: string | null;
  publisher: string | null;
  image: string | null;
  price: number;
  mrp: number;
  discount: number;
  inStock: boolean;
  preorder: boolean;
  upcoming: boolean;
  variantCount: number;
};
type Person = { name: string; slug: string; image: string | null; count: number };
type Res = { q: string; total: number; books: Book[]; categories?: Person[]; authors: Person[]; publishers: Person[] };
type Row = { kind: "book"; b: Book } | { kind: "category" | "author" | "publisher"; p: Person };

const tk = (n: number) => `৳${Math.round(n).toLocaleString("en-US")}`;
const BN = "০১২৩৪৫৬৭৮৯";
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[Number(d)]);

/** হেডারের সার্চ বক্স — লিখতে লিখতে বই, লেখক, প্রকাশনীর সাজেশন; সাজেশন থেকেই কার্টে যোগ */
export function SearchBox({ base, q0 }: { base: string; q0: string }) {
  const router = useRouter();
  const [q, setQ] = useState(q0);
  const [res, setRes] = useState<Res | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLFormElement>(null);
  const cache = useRef(new Map<string, Res>());

  // লেখা থামার ২০০ ms পরে খোঁজা; আগের অনুরোধ বাতিল
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) {
      setRes(null);
      return;
    }
    const hit = cache.current.get(t);
    if (hit) {
      setRes(hit);
      return;
    }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      fetch(`/api/public/suggest?q=${encodeURIComponent(t)}`, { signal: ac.signal })
        .then((r) => r.json())
        .then((j: Res) => {
          cache.current.set(t, j);
          setRes(j);
          setAt(-1);
        })
        .catch(() => {})
        .finally(() => setBusy(false));
    }, 200);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [q]);

  // বাইরে ক্লিক করলে বন্ধ
  useEffect(() => {
    const on = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", on);
    return () => document.removeEventListener("mousedown", on);
  }, []);

  const rows: Row[] = res
    ? [...res.books.map((b) => ({ kind: "book" as const, b })), ...(res.categories ?? []).map((p) => ({ kind: "category" as const, p })), ...res.authors.map((p) => ({ kind: "author" as const, p })), ...res.publishers.map((p) => ({ kind: "publisher" as const, p }))]
    : [];
  const hrefOf = (r: Row) => (r.kind === "book" ? `${base}/product/${r.b.id}` : `${base}/${r.kind}/${r.p.slug}`);
  const go = (r: Row) => {
    setOpen(false);
    router.push(hrefOf(r));
  };
  const submit = () => {
    const t = q.trim();
    if (!t) return;
    setOpen(false);
    router.push(`${base}/search?q=${encodeURIComponent(t)}`);
  };
  const add = (b: Book) => {
    if (b.variantCount > 1) {
      toast("সংস্করণ বেছে নিন");
      go({ kind: "book", b });
      return;
    }
    addToCart({ id: b.id, variantId: null, name: b.name, variant: null, price: b.price, mrp: b.mrp, image: b.image });
    toast(`"${b.name}" কার্টে যোগ হয়েছে`);
  };
  const show = open && q.trim().length >= 2 && (res !== null || busy);

  return (
    <form
      ref={box}
      className="srch ssw"
      action={`${base}/search`}
      method="get"
      role="search"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (at >= 0 && rows[at]) go(rows[at]);
        else submit();
      }}
    >
      <input
        name="q"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setAt((i) => Math.min(rows.length - 1, i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => Math.max(-1, i - 1));
          } else if (e.key === "Escape") setOpen(false);
        }}
        placeholder="বই, লেখক, প্রকাশনী বা বিষয়বস্তু খুঁজুন..."
        aria-label="খুঁজুন"
        role="combobox"
        aria-expanded={show}
        aria-controls="ss-list"
        aria-autocomplete="list"
      />
      {q && (
        <button
          type="button"
          className="ssx"
          aria-label="মুছুন"
          onClick={() => {
            setQ("");
            setRes(null);
          }}
        >
          <i className="bi bi-x-lg" />
        </button>
      )}
      <button type="submit">
        <i className="bi bi-search" /> খুঁজুন
      </button>

      {show && (
        <div className="ssd" id="ss-list" role="listbox">
          {busy && !res && <div className="ssm">খোঁজা হচ্ছে…</div>}
          {res && rows.length === 0 && (
            <div className="ssm">
              &quot;{res.q}&quot; — কিছু পাওয়া যায়নি। অন্য বানানে চেষ্টা করুন।
            </div>
          )}
          {rows.map((r, i) =>
            r.kind === "book" ? (
              <div key={`b${r.b.id}`} className={`ssr ${i === at ? "on" : ""}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => go(r)}>
                {r.b.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.b.image} alt="" loading="lazy" />
                ) : (
                  <span className="ssi">
                    <i className="bi bi-book" />
                  </span>
                )}
                <div className="ssb">
                  <b>{r.b.name}</b>
                  <small>{[r.b.author, r.b.publisher].filter(Boolean).join(" | ")}</small>
                  <span className="ssp">
                    {tk(r.b.price)}
                    {r.b.discount > 0 && <s>{tk(r.b.mrp)}</s>}
                  </span>
                </div>
                {r.b.inStock || r.b.preorder ? (
                  <button
                    type="button"
                    className="ssa"
                    onClick={(e) => {
                      // মেনু বন্ধ না করে কার্টে — এক খোঁজ থেকে কয়েকটা বই নেওয়া যায়
                      e.stopPropagation();
                      add(r.b);
                    }}
                    aria-label={`${r.b.name} কার্টে যোগ করুন`}
                  >
                    <i className="bi bi-cart-plus" /> <span>{r.b.preorder && !r.b.inStock ? "প্রি-অর্ডার" : "যোগ করুন"}</span>
                  </button>
                ) : (
                  <span className="ssa off">{r.b.upcoming ? "প্রকাশিতব্য" : "স্টক নেই"}</span>
                )}
              </div>
            ) : (
              <div key={`${r.kind}${r.p.slug}`} className={`ssr sspp ${i === at ? "on" : ""}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => go(r)}>
                {r.p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.p.image} alt="" loading="lazy" />
                ) : (
                  <span className="ssi">
                    <i className={`bi bi-${r.kind === "author" ? "person" : r.kind === "category" ? "tags" : "building"}`} />
                  </span>
                )}
                <div className="ssb">
                  <b>{r.p.name}</b>
                  <small>
                    {r.kind === "author" ? "লেখক" : r.kind === "category" ? "বিষয়" : "প্রকাশনী"} · {bn(r.p.count)}টি বই
                  </small>
                </div>
                <i className="bi bi-chevron-right sse" />
              </div>
            ),
          )}
          {res && res.total > res.books.length && (
            <button type="button" className="ssall" onClick={submit}>
              &quot;{res.q}&quot; — সব {bn(res.total)}টি ফলাফল দেখুন <i className="bi bi-arrow-right" />
            </button>
          )}
        </div>
      )}
    </form>
  );
}
