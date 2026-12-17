import Link from "next/link";
import { notFound } from "next/navigation";
import { safeHtml } from "@/lib/safe-html";
import { personProfile, type PersonKind } from "@/lib/web-home";
import { Avatar } from "./BookCard";
import { Crumb } from "./Header";
import { Listing, type SP } from "./Listing";
import { PersonActions } from "./PersonActions";

/** লেখক / প্রকাশনীর পাতা: ছবি, পরিচিতি, বিষয়ের চিপ, তারপর সব বই ফিল্টারসহ */
export async function PersonPage({ kind, slug, sp, base }: { kind: PersonKind; slug: string; sp: SP; base: string }) {
  const p = await personProfile(kind, decodeURIComponent(slug));
  if (!p) notFound();
  const au = kind === "authors";
  // যে যে ভূমিকায় বই আছে: "লেখক, অনুবাদক"
  const role = au ? p.roles.map((r) => ({ author: "লেখক", translator: "অনুবাদক", editor: "সম্পাদক" })[r]).join(", ") || "লেখক" : "প্রকাশনী";
  const path = `/${au ? "author" : "publisher"}/${p.slug}`;
  // প্রায় ৫ লাইনের বেশি লেখা হলে ছোট করে দেখানো
  const bioLong = (p.bio ?? "").replace(/<[^>]+>/g, "").trim().length > 420;
  const sel = new Set((Array.isArray(sp.cat) ? sp.cat : sp.cat ? [sp.cat] : []).map(String));
  const chip = (id: number) => {
    const n = new Set(sel);
    if (n.has(String(id))) n.delete(String(id));
    else n.add(String(id));
    const u = new URLSearchParams();
    // বাকি ফিল্টার (লেখক, দাম…) যেমন আছে থাকে
    for (const [k, v] of Object.entries(sp)) if (k !== "cat" && k !== "page") for (const x of Array.isArray(v) ? v : v ? [v] : []) u.append(k, String(x));
    for (const x of n) u.append("cat", x);
    const qs = u.toString();
    return `${base}${path}${qs ? `?${qs}` : ""}`;
  };
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], [au ? "লেখকসমূহ" : "প্রকাশনীসমূহ", au ? "/authors" : "/publishers"], [p.name, null]]} />
      <div className="sc">
        <div className="pf">
          <div className={`pfm ${au ? "" : "sq"}`}>
            <Avatar name={p.name} image={p.image} square={!au} />
          </div>
          <div className="pfb">
            <h1>{p.name}</h1>
            <div className="role">
              {role} · <b>{p.books}</b>টি বই
            </div>
            <div className="rule" />
            {p.bio && (
              <>
                {/* লম্বা হলে প্রথমে কয়েক লাইন, "আরও পড়ুন" চাপলে পুরোটা (জাভাস্ক্রিপ্ট ছাড়াই) */}
                <input type="checkbox" id="bio-more" className="bmt" />
                <div
                  className={`bio ${bioLong ? "long" : ""}`}
                  dangerouslySetInnerHTML={{ __html: safeHtml(p.bio) }}
                />
                {bioLong && <label htmlFor="bio-more" className="bml" />}
              </>
            )}
            <PersonActions name={p.name} website={p.website ?? null} />
          </div>
        </div>
        {p.subjects.length > 1 && (
          <div className="pfs" aria-label="বিষয় অনুযায়ী">
            {p.subjects.map((s) => (
              <Link key={s.id} href={chip(s.id)} className={sel.has(String(s.id)) ? "on" : ""} scroll={false}>
                {s.name}
                <small>{s.books}</small>
              </Link>
            ))}
          </div>
        )}
      </div>
      <div id="books" className="pfbooks" />
      <Listing
        base={base}
        path={path}
        sp={sp}
        query={au ? { source: "all", authorId: p.id } : { source: "all", publicationId: p.id }}
        facets={{ categories: true }}
      />
    </>
  );
}

/** সব লেখক / সব প্রকাশনী — নাম দিয়ে খোঁজাসহ */
export function PeopleIndex({ kind, list, base, q }: { kind: PersonKind; list: { id: number; name: string; slug: string; image: string | null; books: number }[]; base: string; q: string }) {
  const au = kind === "authors";
  const shown = q ? list.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())) : list;
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], [au ? "লেখকসমূহ" : "প্রকাশনীসমূহ", null]]} />
      <div className="shero">
        <div className="sc">
          <h1>{au ? "লেখকসমূহ" : "প্রকাশনীসমূহ"}</h1>
          <form className="srch big" method="get" role="search">
            <input name="q" defaultValue={q} placeholder={au ? "লেখকের নাম…" : "প্রকাশনীর নাম…"} aria-label="নাম দিয়ে খুঁজুন" />
            <button type="submit">
              <i className="bi bi-search" /> খুঁজুন
            </button>
          </form>
        </div>
      </div>
      <div className="idx">
        {shown.map((x) => (
          <div className="au" key={x.id}>
            <Link href={`${base}/${au ? "author" : "publisher"}/${x.slug}`}>
              <Avatar name={x.name} image={x.image} square={!au} />
              <h6>{x.name}</h6>
            </Link>
            <small className="who" style={{ display: "block" }}>
              {x.books}টি বই
            </small>
          </div>
        ))}
        {shown.length === 0 && <p className="empty">কাউকে পাওয়া যায়নি</p>}
      </div>
    </>
  );
}
