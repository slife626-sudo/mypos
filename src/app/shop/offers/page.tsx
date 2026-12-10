import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { liveCampaigns } from "@/lib/web-home";
import { shopBase } from "@/lib/shop";
import { KIND_ICON, shade } from "../_c/CampSections";
import { Countdown } from "../_c/Countdown";
import { Crumb } from "../_c/Header";

export const metadata: Metadata = { title: "আজকের অফার" };
export const revalidate = 300;

const dhaka = (iso: string) => new Date(new Date(iso).getTime() + 6 * 3600e3);
const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const bnNum = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** "আজকের অফার" — চলতি সব ক্যাম্পেইনের ছবি, ক্লিক করলে ক্যাম্পেইনের পাতা */
export default async function OffersPage() {
  const [base, camps] = await Promise.all([shopBase(), liveCampaigns()]);
  const today = dhaka(new Date().toISOString()).toISOString().slice(0, 10);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["আজকের অফার", null]]} />
      <div className="sc offh">
        <h1>
          <i className="bi bi-fire" /> আজকের অফার
        </h1>
        <p>{camps.length ? `${bnNum(camps.length)}টি অফার চলছে — সময় থাকতে লুফে নিন` : "এই মুহূর্তে কোনো অফার চলছে না — শীঘ্রই আসছে, চোখ রাখুন!"}</p>
      </div>
      <div className="sc offg">
        {camps.map((c) => {
          const end = c.endsAt ? dhaka(c.endsAt) : null;
          const lastDay = end && end.toISOString().slice(0, 10) === today;
          return (
            <Link key={c.id} href={`${base}/offer/${c.slug}`} className="offc" style={{ "--c1": c.color, "--c2": shade(c.color, 0.3) } as CSSProperties}>
              {lastDay && <span className="offt">আজই শেষ</span>}
              {c.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.image} alt={c.title} loading="lazy" />
              ) : (
                <span className="offp">
                  <i className={`bi bi-${KIND_ICON[c.kind] ?? "tag-fill"}`} />
                  <b>{c.title}</b>
                  {c.discount > 0 && <strong>{bnNum(c.discount)}% পর্যন্ত ছাড়</strong>}
                  {c.subtitle && <small>{c.subtitle}</small>}
                </span>
              )}
              <span className="offb">
                <b>{c.title}</b>
                {end ? (
                  lastDay ? (
                    <Countdown endsAt={c.endsAt!} prefix="শেষ হতে বাকি " />
                  ) : (
                    <small>
                      <i className="bi bi-clock" /> চলবে {bnNum(end.getUTCDate())} {MONTHS[end.getUTCMonth()]} পর্যন্ত
                    </small>
                  )
                ) : (
                  <small>{c.badge}</small>
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
