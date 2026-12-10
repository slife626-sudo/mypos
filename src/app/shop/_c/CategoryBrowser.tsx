"use client";

import Link from "next/link";
import { type CSSProperties, useMemo, useState } from "react";

type N = { id: number; name: string; slug: string; image: string | null; count: number };
export type CbGroup = N & { description: string | null; cards: (N & { subs: (N & { more: number })[] })[] };

const ICON: [RegExp, string][] = [
  [/কুরআন|তাফসীর/, "book-half"],
  [/হাদীস|হাদিস/, "journal-text"],
  [/ইসলাম/, "moon-stars"],
  [/একাডেমি|মাদ্রাসা|স্কুল|কলেজ/, "mortarboard"],
  [/চাকরি|চাকুরী|বিসিএস/, "briefcase"],
  [/বিদেশ|আরবি|আরবী|ইংরেজি/, "globe2"],
  [/শিশু|কিশোর/, "balloon"],
  [/প্যাকেজ|সেট/, "box-seam"],
  [/ডায়েরী|ডায়েরি|নোটবুক|খাতা|কাগজ/, "journal-bookmark"],
  [/ক্যালেন্ডার|ক্যালেণ্ডার/, "calendar3"],
  [/স্টিকার|কার্ড/, "postcard"],
  [/উপহার|গিফট/, "gift"],
  [/রেহাল/, "book"],
  [/প্রেস|ছাপা/, "printer"],
  [/স্টেশনারী/, "pencil"],
];
const iconOf = (name: string) => ICON.find(([r]) => r.test(name))?.[1] ?? "bookmark";
const TINT = ["#e8f3ec", "#fdf0e8", "#e9effb", "#f3ecfb", "#e7f6f4", "#fbecf1", "#f8f3e3"];
const INK = ["#134621", "#b4501f", "#1e40af", "#6d28d9", "#0f766e", "#be185d", "#92400e"];
const n = (x: number) => x.toLocaleString("en-US");

/** সব বিষয়ের পাতা — উপরে খোঁজ ও ভাগের ট্যাব, নিচে প্রতিটা ভাগের ক্যাটাগরি কার্ডে */
export function CategoryBrowser({ base, groups, allBooks, allCats }: { base: string; groups: CbGroup[]; allBooks: number; allCats: number }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const t = q.trim();

  // খুঁজলে: যে কার্ডের নাম বা কোনো সাবের নাম মেলে, শুধু সেগুলো (মেলা সাবগুলো আগে)
  const shown = useMemo(() => {
    if (!t) return groups;
    return groups
      .map((g) => {
        const gHit = g.name.includes(t);
        const cards = g.cards
          .map((c) => {
            const subs = c.subs.filter((s) => s.name.includes(t));
            return c.name.includes(t) || gHit ? c : subs.length ? { ...c, subs } : null;
          })
          .filter((c): c is CbGroup["cards"][number] => c !== null);
        return gHit || cards.length ? { ...g, cards } : null;
      })
      .filter((g): g is CbGroup => g !== null);
  }, [groups, t]);
  const hits = shown.reduce((a, g) => a + g.cards.length + g.cards.reduce((b, c) => b + c.subs.length, 0), 0);

  return (
    <div className="cb">
      <section className="cbhero">
        <div className="sc">
          <h1>সব বিষয়</h1>
          <p>
            <b>{n(allCats)}</b>টি বিষয়ে <b>{n(allBooks)}</b>টি বই ও পণ্য — বিষয় বেছে নিন, অথবা নাম লিখে খুঁজুন
          </p>
          <label className="cbsearch">
            <i className="bi bi-search" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="বিষয়ের নাম লিখুন… যেমন: সালাত, তাফসীর, ডায়েরী" aria-label="বিষয় খুঁজুন" />
            {q && (
              <button onClick={() => setQ("")} aria-label="মুছুন">
                <i className="bi bi-x-lg" />
              </button>
            )}
          </label>
          {groups.length > 1 && !t && (
            <nav className="cbjump" aria-label="ভাগ">
              {groups.map((g, i) => (
                <a key={g.id} href={`#g-${g.id}`} style={{ ["--ink" as string]: INK[i % INK.length] } as CSSProperties}>
                  <i className={`bi bi-${iconOf(g.name)}`} /> {g.name} <small>{n(g.count)}</small>
                </a>
              ))}
            </nav>
          )}
        </div>
      </section>

      <div className="sc cbbody">
        {t && <p className="cbres">{hits ? `"${t}" — ${hits}টি মিল` : `"${t}" নামে কোনো বিষয় পাওয়া যায়নি`}</p>}
        {shown.map((g, gi) => {
          const ink = INK[gi % INK.length];
          const tint = TINT[gi % TINT.length];
          return (
            <section key={g.id} id={`g-${g.id}`} className="cbg" style={{ ["--ink" as string]: ink, ["--tint" as string]: tint } as CSSProperties}>
              <header className="cbgh">
                <span className="cbgi">
                  {g.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.image} alt="" />
                  ) : (
                    <i className={`bi bi-${iconOf(g.name)}`} />
                  )}
                </span>
                <div>
                  <h2>{g.name}</h2>
                  <small>
                    {g.cards.length > 0 && `${g.cards.length}টি ভাগ · `}
                    {n(g.count)}টি বই/পণ্য
                  </small>
                </div>
                <Link className="cball" href={`${base}/category/${g.slug}`}>
                  সব দেখুন <i className="bi bi-arrow-right" />
                </Link>
              </header>
              {g.description && <p className="cbgd">{g.description}</p>}
              {g.cards.length > 0 ? (
                <div className="cbgrid">
                  {g.cards.map((c) => {
                    const lim = 6;
                    const isOpen = open[c.id] || Boolean(t);
                    const subs = isOpen ? c.subs : c.subs.slice(0, lim);
                    return (
                      <article key={c.id} className={`cbc ${c.count ? "" : "empty"}`}>
                        <Link href={`${base}/category/${c.slug}`} className="cbch">
                          <span className="cbci">
                            {c.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={c.image} alt="" />
                            ) : (
                              <i className={`bi bi-${iconOf(c.name)}`} />
                            )}
                          </span>
                          <span className="cbct">
                            <b>{c.name}</b>
                            <small>{c.count ? `${n(c.count)}টি বই` : "শীঘ্রই আসছে"}</small>
                          </span>
                          <i className="bi bi-chevron-right cbarr" />
                        </Link>
                        {subs.length > 0 && (
                          <ul className="cbsubs">
                            {subs.map((s) => (
                              <li key={s.id}>
                                <Link href={`${base}/category/${s.slug}`} className={s.count ? "" : "zero"}>
                                  <span>{s.name}</span>
                                  {s.count > 0 && <em>{n(s.count)}</em>}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                        {!t && c.subs.length > lim && (
                          <button className="cbmore" onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))}>
                            {open[c.id] ? "কম দেখুন" : `আরও ${c.subs.length - lim}টি`} <i className={`bi bi-chevron-${open[c.id] ? "up" : "down"}`} />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <Link href={`${base}/category/${g.slug}`} className="cbsolo">
                  {g.name}-এর সব {g.count ? `${n(g.count)}টি` : ""} পণ্য দেখুন <i className="bi bi-arrow-right" />
                </Link>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
