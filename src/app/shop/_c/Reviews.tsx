"use client";

import { useState, type FormEvent } from "react";
import type { ReviewSummary } from "@/lib/reviews";

const BN = "০১২৩৪৫৬৭৮৯";
const bn = (v: string | number) => String(v).replace(/\d/g, (d) => BN[Number(d)]);
const MONTHS = ["জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];
const date = (d: string) => `${bn(Number(d.slice(8)))} ${MONTHS[Number(d.slice(5, 7)) - 1]}, ${bn(d.slice(0, 4))}`;
const SHOW = 3;

export function Stars({ v, size = 15 }: { v: number; size?: number }) {
  return (
    <span className="stars" style={{ fontSize: size }} aria-label={`${v} এর মধ্যে ৫`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={`bi bi-star${v >= i ? "-fill" : v >= i - 0.5 ? "-half" : ""}`} />
      ))}
    </span>
  );
}

/** রিভিউ এবং রেটিং — সারাংশ, তালিকা (আরও দেখুন / কম দেখুন), নতুন রিভিউ লেখার ফর্ম */
export function Reviews({ itemId, data }: { itemId: number; data: ReviewSummary }) {
  const [all, setAll] = useState(false);
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", rating: 0, body: "", website: "" });
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const list = all ? data.list : data.list.slice(0, SHOW);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!f.rating) return setMsg({ ok: false, t: "তারকা চেপে রেটিং দিন" });
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/public/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, itemId }) });
      const j = await r.json().catch(() => ({ ok: false, error: "সার্ভার থেকে উত্তর আসেনি" }));
      if (!j.ok) setMsg({ ok: false, t: j.error || "রিভিউ জমা হয়নি" });
      else {
        setMsg({ ok: true, t: "ধন্যবাদ! আপনার রিভিউ জমা হয়েছে — যাচাইয়ের পর এখানে দেখাবে।" });
        setF({ name: "", phone: "", rating: 0, body: "", website: "" });
        setForm(false);
      }
    } catch {
      setMsg({ ok: false, t: "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rvw" id="reviews">
      <h2>রিভিউ এবং রেটিং</h2>
      <div className="rvs">
        <div className="rva">
          <b>{data.count ? bn(data.avg.toFixed(1)) : "০"}</b>
          <Stars v={data.avg} size={18} />
          <small>{bn(data.count)}টি রিভিউ</small>
        </div>
        <div className="rvd">
          {data.dist.map((n, i) => (
            <div key={i}>
              <span>{bn(5 - i)} ★</span>
              <span className="rbar">
                <span style={{ width: `${data.count ? (n / data.count) * 100 : 0}%` }} />
              </span>
              <small>{bn(n)}</small>
            </div>
          ))}
        </div>
        <div className="rvc">
          <p>বইটি পড়েছেন? অন্য পাঠকদের জন্য আপনার মতামত লিখুন।</p>
          <button type="button" className="rvbtn" onClick={() => setForm((x) => !x)}>
            <i className="bi bi-pencil-square" /> আপনার রিভিউটি লিখুন
          </button>
        </div>
      </div>

      {msg && <p className={`rvmsg ${msg.ok ? "ok" : ""}`}>{msg.t}</p>}

      {form && (
        <form className="rvf" onSubmit={submit}>
          <div className="rvr">
            <span>আপনার রেটিং *</span>
            <span className="pick" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((i) => (
                <button type="button" key={i} onMouseEnter={() => setHover(i)} onClick={() => setF({ ...f, rating: i })} aria-label={`${i} তারকা`}>
                  <i className={`bi bi-star${(hover || f.rating) >= i ? "-fill" : ""}`} />
                </button>
              ))}
            </span>
          </div>
          <div className="rvg">
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={100} placeholder="আপনার নাম *" />
            <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" maxLength={20} placeholder="মোবাইল (দেখানো হবে না, ঐচ্ছিক)" />
          </div>
          <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required rows={4} maxLength={2000} placeholder="বইটি কেমন লেগেছে? *" />
          <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden="true" />
          <div className="rvfa">
            <button type="button" className="rvx" onClick={() => setForm(false)}>
              বাতিল
            </button>
            <button className="rvbtn" disabled={busy}>
              {busy ? "জমা হচ্ছে…" : "রিভিউ জমা দিন"}
            </button>
          </div>
        </form>
      )}

      {data.count === 0 ? (
        <p className="rvnone">এখনো কোনো রিভিউ নেই — প্রথম রিভিউটি আপনিই লিখুন!</p>
      ) : (
        <ul className="rvl">
          {list.map((r) => (
            <li key={r.id}>
              <span className="av">{r.name.trim()[0]}</span>
              <div>
                <div className="rh">
                  <b>{r.name}</b>
                  <Stars v={r.rating} size={13} />
                  <small>{date(r.date)}</small>
                </div>
                <p>{r.body}</p>
                {r.reply && (
                  <div className="rrp">
                    <b>
                      <i className="bi bi-reply-fill" /> দোকানের উত্তর:
                    </b>{" "}
                    {r.reply}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.count > SHOW && (
        <button type="button" className="rvmore" onClick={() => setAll((x) => !x)}>
          {all ? (
            <>
              কম দেখুন <i className="bi bi-chevron-up" />
            </>
          ) : (
            <>
              আরও {bn(data.count - SHOW)}টি রিভিউ দেখুন <i className="bi bi-chevron-down" />
            </>
          )}
        </button>
      )}
    </section>
  );
}
