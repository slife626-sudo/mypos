import { Fragment, type CSSProperties, type ReactNode } from "react";
import { cleanRich, css, hexOf, ink, tk, type Col, type El, type LpData, type LpDoc, type LpItem, type Props, type Sec, type Theme } from "@/lib/landing-shared";
import { youtubeId } from "@/lib/look-inside";
import { coverStyle } from "../_c/cover";
import { OrderForm } from "./OrderForm";
import { LpBuy, LpCountdown, LpLook, LpSlide, LpSticky } from "./widgets";

/**
 * ল্যান্ডিং পেইজের চেহারা। ওয়েবসাইট (সার্ভারে) আর বিল্ডারের ক্যানভাস (ব্রাউজারে) দুই জায়গাতেই এটাই,
 * তাই বিল্ডারে যা দেখা যায় ওয়েবসাইটেও হুবহু তাই। এখানে সার্ভারের কিছু (db) ইমপোর্ট করা যাবে না।
 */
type Ctx = { th: Theme; data: LpData; base: string; slug: string; edit: boolean; orderId: string | null };
type V = CSSProperties & Record<`--${string}`, string | number>;

const S = (v: unknown) => String(v ?? "");
const n = (v: unknown) => Number(v) || 0;
const rows = (v: unknown) => (Array.isArray(v) ? (v as Props[]) : []);
const bi = (icon: unknown) => (S(icon) ? <i className={`bi bi-${S(icon)}`} aria-hidden="true" /> : null);

export function LandingView({ doc, data, base, slug, edit = false }: { doc: LpDoc; data: LpData; base: string; slug: string; edit?: boolean }) {
  const th = doc.theme;
  let orderId: string | null = null;
  for (const s of doc.secs) for (const c of s.cols) for (const e of c.els) if (e.t === "order" && !orderId) orderId = e.id;
  const ctx: Ctx = { th, data, base, slug, edit, orderId };
  const o = doc.opts;
  const dark = ink(th.bg, th) === "#ffffff";
  const style: V = {
    "--l-pr": th.pr,
    "--l-ac": th.ac,
    "--l-bg": th.bg,
    "--l-sf": th.sf,
    "--l-tx": th.tx,
    "--l-mu": th.mu,
    "--l-card": dark ? th.sf : "#ffffff",
    "--l-acink": ink(th.ac, th),
    "--l-rad": `${th.rad}px`,
    "--l-brad": th.btn === "pill" ? "99px" : th.btn === "square" ? "3px" : `${Math.max(6, Math.min(16, th.rad))}px`,
    "--l-w": `${th.w}px`,
    "--l-fs": `${th.fs}px`,
    "--l-fh": `var(--lf-${th.fh})`,
    "--l-fb": `var(--lf-${th.fb})`,
    "--pr": th.pr,
    "--ac": th.ac,
  };
  const cls = ["lp", o.head ? "" : "lp-nohead", o.foot ? "" : "lp-nofoot", o.nav ? "" : "lp-nonav", o.wa ? "" : "lp-nowa", o.bar ? "lp-hasbar" : "", edit ? "lp-edit" : "", dark ? "lp-dark" : ""];
  return (
    <div className={cls.filter(Boolean).join(" ")} style={style}>
      {doc.secs.map((s) => (
        <Section key={s.id} s={s} x={ctx} />
      ))}
      {Boolean(o.bar) && (
        <LpSticky edit={edit}>
          {S(o.barNote) && <span>{S(o.barNote)}</span>}
          <Act p={o} pre="bar_" x={ctx} className="lp-btn v-solid z-m" style={{ "--c": "var(--l-ac)", "--ci": "var(--l-acink)" } as V}>
            {S(o.barText) || "অর্ডার করুন"}
          </Act>
        </LpSticky>
      )}
    </div>
  );
}

// ───────────────────────── সেকশন ─────────────────────────
const mixHex = (a: string, b: string) => {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16) || 0;
  return `#${[1, 3, 5].map((i) => Math.round((p(a, i) + p(b, i)) / 2).toString(16).padStart(2, "0")).join("")}`;
};
/** পটভূমি অনুযায়ী পড়ার মতো লেখার রং */
const textOn = (v: unknown, th: Theme): string => (["bg", "sf"].includes(S(v)) ? "var(--l-tx)" : ink(v, th));

const SHAPE: Record<string, string> = {
  wave: "M0,60 C200,110 400,0 620,36 C840,72 1000,110 1200,48 L1200,0 L0,0 Z",
  curve: "M0,0 L1200,0 L1200,20 Q600,130 0,20 Z",
  slant: "M0,0 L1200,0 L1200,6 L0,100 Z",
};
function Edge({ kind, color, at }: { kind: string; color: unknown; at: "t" | "b" }) {
  if (!kind) return null;
  if (kind === "teeth") return <span className={`lp-edge teeth ${at}`} style={{ "--ec": css(color) ?? "var(--l-bg)" } as V} aria-hidden="true" />;
  return (
    <svg className={`lp-edge ${at}`} viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={SHAPE[kind] ?? ""} fill={css(color) ?? "var(--l-bg)"} />
    </svg>
  );
}

function Section({ s, x }: { s: Sec; x: Ctx }) {
  const p = s.s;
  const st: V = { "--pt": `${n(p.pt)}px`, "--pb": `${n(p.pb)}px` };
  if (p.bgt === "color") {
    st.background = css(p.bg);
    if (p.bg) st.color = textOn(p.bg, x.th);
  } else if (p.bgt === "grad") {
    st.background = `linear-gradient(${n(p.ang)}deg, ${css(p.bg) ?? "var(--l-sf)"}, ${css(p.bg2) ?? "var(--l-pr)"})`;
    st.color = ink(mixHex(hexOf(p.bg || "sf", x.th), hexOf(p.bg2 || "pr", x.th)), x.th);
  } else if (p.bgt === "img") {
    if (p.img) st.backgroundImage = `url("${S(p.img)}")`;
    st.backgroundColor = css(p.ov);
    if (n(p.ovo) >= 30) st.color = ink(p.ov || "#000000", x.th);
  }
  if (p.tx) st.color = css(p.tx);
  if (p.mh) st.minHeight = `${n(p.mh)}vh`;
  const grid: V = {
    "--cols": s.cols.map((c) => `minmax(0, ${c.w}fr)`).join(" "),
    "--gap": `${n(p.gap)}px`,
    alignItems: S(p.va) || "center",
  };
  return (
    <section id={`s-${s.id}`} data-s={s.id} className={`lp-sec ${p.bgt === "img" ? "img" : ""} ${p.hide ? `hide-${S(p.hide)}` : ""} ${p.top ? "et" : ""} ${p.bot ? "eb" : ""}`} style={st}>
      {p.bgt === "img" && n(p.ovo) > 0 && <span className="lp-ov" style={{ background: css(p.ov), opacity: n(p.ovo) / 100 }} />}
      {S(p.pat) && <span className={`lp-pat ${S(p.pat)}`} />}
      <Edge kind={S(p.top)} color={p.topc} at="t" />
      <div className={`lp-in iw-${S(p.w) || "norm"}`}>
        <div className={`lp-cols mob-${S(p.mob) || "1"} c${s.cols.length}`} style={grid}>
          {s.cols.map((c) => (
            <Column key={c.id} c={c} x={x} />
          ))}
        </div>
      </div>
      <Edge kind={S(p.bot)} color={p.botc} at="b" />
    </section>
  );
}

function Column({ c, x }: { c: Col; x: Ctx }) {
  const p = c.s;
  const st: V = { "--pad": `${n(p.pad)}px`, "--eg": `${n(p.gap)}px` };
  if (p.bg) {
    st.background = css(p.bg);
    st.color = textOn(p.bg, x.th);
  }
  if (p.tx) st.color = css(p.tx);
  if (n(p.rad)) st.borderRadius = n(p.rad);
  if (n(p.bw)) st.border = `${n(p.bw)}px solid ${css(p.bc) ?? "currentColor"}`;
  if (p.al) st.textAlign = S(p.al) as CSSProperties["textAlign"];
  if (p.va && p.va !== "start") st.justifyContent = S(p.va) === "center" ? "center" : "flex-end";
  return (
    <div data-c={c.id} className={`lp-col ${p.sh ? `sh-${S(p.sh)}` : ""}`} style={st}>
      {c.els.map((e) => (
        <Element key={e.id} e={e} x={x} colAlign={S(p.al)} />
      ))}
      {x.edit && !c.els.length && <div className="lp-empty">＋ এখানে এলিমেন্ট দিন</div>}
    </div>
  );
}

// ───────────────────────── এলিমেন্ট ─────────────────────────
function Element({ e, x, colAlign }: { e: El; x: Ctx; colAlign: string }) {
  const s = e.s;
  const body = BODY[e.t]?.(e.p, x, e);
  if (!body && !x.edit) return null;
  const al = S(s.al) || colAlign;
  const st: V = {};
  if (s.al) st.textAlign = S(s.al) as CSSProperties["textAlign"];
  if (n(s.mt)) st.marginTop = n(s.mt);
  if (n(s.mb)) st.marginBottom = n(s.mb);
  if (n(s.mw) && n(s.mw) < 100) {
    st["--mw"] = `${n(s.mw)}%`;
    if (al === "center") st.marginInline = "auto";
    if (al === "right") st.marginLeft = "auto";
  }
  if (s.bg) {
    st.background = css(s.bg);
    st.color = textOn(s.bg, x.th);
  }
  if (n(s.pad)) st.padding = n(s.pad);
  if (n(s.rad)) st.borderRadius = n(s.rad);
  const order = e.id === x.orderId;
  return (
    <div
      data-e={e.id}
      data-t={e.t}
      id={order ? "lp-order" : undefined}
      className={`lp-el al-${al || "left"} ${s.hide ? `hide-${S(s.hide)}` : ""} ${s.an ? `lp-an an-${S(s.an)}` : ""}`}
      style={st}
    >
      {body || <div className="lp-hole">{EMPTY[e.t] ?? "ডান পাশ থেকে তথ্য দিন"}</div>}
    </div>
  );
}
const EMPTY: Record<string, string> = {
  image: "🖼 ছবি দিন",
  video: "▶ ইউটিউবের লিংক দিন",
  gallery: "🖼 গ্যালারিতে ছবি যোগ করুন",
  product: "📖 বই বাছুন",
  products: "📚 এখনো কোনো বই নেই — ডান পাশ থেকে বাছুন",
  order: "🛒 অর্ডার ফর্মে কোন বই থাকবে বাছুন",
  look: "👓 Look inside আছে এমন বই বাছুন",
  price: "৳ বই বাছুন বা দাম লিখুন",
  countdown: "⏱ শেষের তারিখ দিন",
  reviews: "💬 এখনো কোনো মতামত নেই",
};

/** "*তারা*" দেওয়া অংশ আলাদা রঙে; লাইন ভাঙা ঠিক থাকে */
function Marked({ t, cls }: { t: string; cls: string }) {
  return (
    <>
      {t.split("\n").map((ln, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {ln.split(/(\*[^*]+\*)/).map((q, k) => (q.length > 2 && q.startsWith("*") && q.endsWith("*") ? <em key={k} className={cls}>{q.slice(1, -1)}</em> : q))}
        </Fragment>
      ))}
    </>
  );
}
const mobileFs = (fs: number, m: number) => m || (fs > 24 ? Math.round(24 + (fs - 24) * 0.36) : fs);

/** বোতাম/ছবির কাজ → লিংক। "কার্টে দিয়ে চেকআউট" হলে ব্রাউজারের বোতাম */
function Act({ p, x, pre = "", className, style, children, selfItem }: { p: Props; x: Ctx; pre?: string; className?: string; style?: CSSProperties; children: ReactNode; selfItem?: number }) {
  const g = (k: string) => p[pre + k];
  const act = S(g("act"));
  if (act === "buy") {
    const it = x.data.products[n(g("item")) || selfItem || 0];
    return (
      <LpBuy b={it ?? null} base={x.base} className={className} style={style}>
        {children}
      </LpBuy>
    );
  }
  let href = "#lp-order";
  if (act === "sec") href = g("sec") ? `#s-${S(g("sec"))}` : "#";
  else if (act === "url") href = local(S(g("url")), x.base) || "#";
  else if (act === "call") href = `tel:${(S(g("tel")) || x.data.site.hotline).replace(/[^\d+]/g, "")}`;
  else if (act === "wa") href = `https://wa.me/${waNo(S(g("tel")) || x.data.site.whatsapp)}${g("msg") ? `?text=${encodeURIComponent(S(g("msg")))}` : ""}`;
  const ext = /^https?:/i.test(href);
  return (
    <a href={href} className={className} style={style} {...(ext ? { target: "_blank", rel: "noopener" } : {})}>
      {children}
    </a>
  );
}
const local = (u: string, base: string) => (u.startsWith("/") ? base + u : u);
/** 01… → 8801… */
const waNo = (v: string) => v.replace(/\D/g, "").replace(/^(?=01\d{9}$)/, "88");

function Cover({ b, className = "" }: { b: { id: number; name: string; image: string | null }; className?: string }) {
  return b.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={b.image} alt={b.name} className={`lp-cv ${className}`} loading="lazy" />
  ) : (
    <span className={`lp-cv txt ${className}`} style={coverStyle(b.id)}>
      {b.name}
    </span>
  );
}

function Card({ b, p, x }: { b: LpItem; p: Props; x: Ctx }) {
  const href = `${x.base}/product/${b.id}`;
  const can = b.inStock || b.preorder;
  return (
    <div className={`lp-bk k-${S(p.card)}`}>
      {b.discount > 0 && <span className="off">{b.discount}% ছাড়</span>}
      <a href={href} className="pic">
        <Cover b={b} />
      </a>
      <div className="inf">
        <a href={href} className="nm">
          {b.name}
        </a>
        {Boolean(p.who) && b.who && <small>{b.who}</small>}
        <div className="pr">
          <b>{tk(b.price)}</b>
          {b.discount > 0 && <s>{tk(b.mrp)}</s>}
        </div>
        {Boolean(p.btn) &&
          (can ? (
            <LpBuy b={b} base={x.base} className="lp-btn v-solid z-s full" style={{ "--c": "var(--l-ac)", "--ci": "var(--l-acink)" } as V}>
              {b.inStock ? "কিনুন" : "প্রি-অর্ডার"}
            </LpBuy>
          ) : (
            <span className="na">{b.upcoming ? "শীঘ্রই আসছে" : "স্টক নেই"}</span>
          ))}
      </div>
    </div>
  );
}

const grid = (p: Props, d = 1): V => ({ "--gc": Math.max(1, n(p.cols) || d), "--gm": Math.max(1, n(p.mcols) || 1) });
const Stars = ({ v }: { v: number }) => (
  <span className="lp-stars" role="img" aria-label={`৫-এ ${v}`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <i key={i} className={`bi bi-star${i <= v ? "-fill" : ""}`} />
    ))}
  </span>
);

const BODY: Record<string, (p: Props, x: Ctx, e: El) => ReactNode> = {
  heading: (p) => {
    const Tag = (["h1", "h2", "h3"].includes(S(p.tag)) ? S(p.tag) : "h2") as "h1" | "h2" | "h3";
    if (!S(p.text).trim()) return null;
    const st: V = { "--fs": `${n(p.fs)}px`, "--mfs": `${mobileFs(n(p.fs), n(p.mfs))}px`, fontWeight: n(p.fw) || 700, lineHeight: n(p.lh) / 100 || 1.3, color: css(p.c), "--hc": css(p.hc) ?? "var(--l-ac)" };
    return (
      <Tag className="lp-h" style={st}>
        <Marked t={S(p.text)} cls={`hs-${S(p.hs) || "c"}`} />
      </Tag>
    );
  },
  text: (p) => {
    const html = cleanRich(p.html);
    if (!html.replace(/<[^>]*>|&nbsp;|\s/g, "")) return null;
    return <div className="lp-tx" style={{ fontSize: n(p.fs) || undefined, lineHeight: n(p.lh) / 100 || undefined, color: css(p.c) }} dangerouslySetInnerHTML={{ __html: html }} />;
  },
  image: (p, x) => {
    if (!p.src) return null;
    const ar = S(p.ar);
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={S(p.src)} alt={S(p.alt)} className={p.sh ? `sh-${S(p.sh)}` : ""} style={{ borderRadius: n(p.r), ...(ar ? { aspectRatio: ar, objectFit: "cover" } : {}) }} loading="lazy" />
    );
    const url = local(S(p.url), x.base);
    return (
      <div className={`lp-img ${p.fx ? `fx-${S(p.fx)}` : ""}`} style={{ width: `${n(p.w) || 100}%` }}>
        {url ? (
          <a href={url} {...(/^https?:/i.test(url) ? { target: "_blank", rel: "noopener" } : {})}>
            {img}
          </a>
        ) : (
          img
        )}
      </div>
    );
  },
  button: (p, x) => {
    const c = S(p.c) || "ac";
    const st: V = { "--c": css(c)!, "--ci": css(p.tc) ?? ink(c, x.th) };
    if (p.tc && p.v !== "solid") st.color = css(p.tc);
    return (
      <>
        <Act p={p} x={x} className={`lp-btn v-${S(p.v)} z-${S(p.sz)} ${p.full ? "full" : ""} ${p.fx ? `fx-${S(p.fx)}` : ""}`} style={st}>
          {bi(p.icon)} {S(p.text)}
        </Act>
        {S(p.note) && <small className="lp-bnote">{S(p.note)}</small>}
      </>
    );
  },
  list: (p) => {
    const l = rows(p.items).filter((i) => S(i.text));
    if (!l.length) return null;
    return (
      <ul className="lp-ul" style={{ ...grid(p), color: css(p.c), fontSize: n(p.fs) || undefined, "--ic": css(p.ic) ?? "currentColor" } as V}>
        {l.map((i, k) => (
          <li key={k}>
            {bi(i.icon || p.icon)}
            <span>{S(i.text)}</span>
          </li>
        ))}
      </ul>
    );
  },
  badge: (p, x) =>
    S(p.text) ? (
      <span className={`lp-badge b-${S(p.shp)}`} style={{ background: css(p.bg) ?? "transparent", color: css(p.c) ?? (p.bg ? textOn(p.bg, x.th) : undefined), fontSize: n(p.fs) }}>
        {bi(p.icon)} {S(p.text)}
      </span>
    ) : null,
  divider: (p) => (
    <div className={`lp-hr d-${S(p.v)}`} style={{ width: `${n(p.w)}%`, "--c": css(p.c) ?? "currentColor", "--h": `${n(p.h)}px` } as V}>
      {p.v === "star" && <i className="bi bi-star-fill" />}
    </div>
  ),
  spacer: (p) => <div style={{ height: n(p.h) }} />,
  video: (p) => {
    const id = youtubeId(S(p.url));
    return id ? (
      <div className="lp-vid" style={{ borderRadius: n(p.r) }}>
        <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={S(p.title) || "ভিডিও"} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
      </div>
    ) : null;
  },
  gallery: (p) => {
    const l = rows(p.items).filter((i) => i.src);
    if (!l.length) return null;
    const figs = l.map((i, k) => (
      <figure key={k} className="lp-fig">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={S(i.src)} alt={S(i.cap)} loading="lazy" style={S(p.ar) ? { aspectRatio: S(p.ar), objectFit: "cover" } : undefined} />
        {S(i.cap) && <figcaption>{S(i.cap)}</figcaption>}
      </figure>
    ));
    return <Multi p={p}>{figs}</Multi>;
  },
  table: (p, x) => {
    // মান না লেখা সারি ওয়েবসাইটে দেখায় না
    const l = rows(p.items).filter((i) => S(i.b) || (x.edit && S(i.a)));
    if (!l.length) return null;
    return (
      <table className={`lp-tb ${p.z ? "z" : ""}`}>
        <tbody>
          {l.map((i, k) => (
            <tr key={k}>
              <th scope="row">{S(i.a)}</th>
              <td>{S(i.b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  },
  quote: (p) =>
    S(p.text) || S(p.ar) ? (
      <blockquote className={`lp-q q-${S(p.v)}`} style={{ "--c": css(p.c) ?? "currentColor" } as V}>
        {S(p.ar) && (
          <p className="ar" dir="rtl" lang="ar">
            {S(p.ar)}
          </p>
        )}
        {S(p.text) && <p>{S(p.text)}</p>}
        {S(p.by) && <cite>{S(p.by)}</cite>}
      </blockquote>
    ) : null,
  logo: (p, x) => {
    const s = x.data.site;
    const inner = (
      <>
        {s.logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.logo} alt={s.name} style={{ height: n(p.h) }} />
        )}
        {(Boolean(p.name) || !s.logo) && <b style={{ fontSize: Math.max(15, n(p.h) * 0.45) }}>{s.name}</b>}
      </>
    );
    return p.go ? (
      <a className="lp-logo" href={x.base || "/"}>
        {inner}
      </a>
    ) : (
      <span className="lp-logo">{inner}</span>
    );
  },
  product: (p, x) => {
    const b = x.data.products[n(p.item)];
    if (!b) return null;
    return (
      <div className={`lp-one o-${S(p.v)}`} style={{ "--iw": `${n(p.iw)}px` } as V}>
        <div className="pic">
          <Cover b={b} />
        </div>
        <div className="inf">
          <h3>{S(p.title) || b.name}</h3>
          {Boolean(p.by) && (b.who || b.by) && <small>{[b.who, b.by].filter(Boolean).join(" · ")}</small>}
          {S(p.note) && <p>{S(p.note)}</p>}
          <div className="pr">
            <b>{tk(b.price)}</b>
            {b.discount > 0 && (
              <>
                <s>{tk(b.mrp)}</s>
                <span className="off">{b.discount}% ছাড়</span>
              </>
            )}
          </div>
          {b.ok ? (
            <Act p={p} x={x} selfItem={b.id} className="lp-btn v-solid z-m" style={{ "--c": "var(--l-ac)", "--ci": "var(--l-acink)" } as V}>
              {S(p.btn) || "এখনই কিনুন"}
            </Act>
          ) : (
            <span className="na">{b.upcoming ? "শীঘ্রই আসছে" : "এখন স্টকে নেই"}</span>
          )}
        </div>
      </div>
    );
  },
  products: (p, x, e) => {
    const l = x.data.lists[e.id] ?? [];
    if (!l.length) return null;
    if (p.v === "row")
      return (
        <div className="lp-rows">
          {l.map((b) => (
            <Card key={b.id} b={b} p={p} x={x} />
          ))}
        </div>
      );
    return (
      <Multi p={p}>
        {l.map((b) => (
          <Card key={b.id} b={b} p={p} x={x} />
        ))}
      </Multi>
    );
  },
  price: (p, x) => {
    const b = x.data.products[n(p.item)];
    const now = n(p.item) ? (b?.price ?? 0) : n(p.now);
    const old = n(p.item) ? (b?.mrp ?? 0) : n(p.old);
    if (!now) return null;
    return (
      <div className="lp-price" style={{ "--c": css(p.c) ?? "currentColor", "--fs": `${n(p.fs)}px`, "--mfs": `${mobileFs(n(p.fs), 0)}px` } as V}>
        {S(p.label) && <span>{S(p.label)}</span>}
        <b>{tk(now)}</b>
        {old > now && <s>{tk(old)}</s>}
        {Boolean(p.save) && old > now && <em>{tk(old - now)} সাশ্রয়</em>}
      </div>
    );
  },
  order: (p, x) => {
    const items = ((p.items as number[]) ?? []).map((i) => x.data.products[i]).filter(Boolean);
    if (!items.length) return null;
    return (
      <OrderForm
        key={`${items.map((i) => i.id).join()}|${S(p.mode)}|${Boolean(p.all)}`}
        items={items}
        shop={x.data.shop}
        hotline={x.data.site.hotline}
        slug={x.slug}
        preview={x.edit}
        o={{ one: p.mode === "one", all: Boolean(p.all), title: S(p.title), btn: S(p.btn), note: Boolean(p.note), done: S(p.done), card: S(p.card), two: p.v === "two" }}
        color={{ "--c": css(p.c) ?? "var(--l-ac)", "--ci": ink(p.c || "ac", x.th) } as V}
      />
    );
  },
  look: (p, x) => {
    const b = x.data.products[n(p.item)];
    if (!b?.look) return null;
    return (
      <LpLook look={b.look} title={b.name} image={b.image} className="lp-btn v-line z-m" style={{ "--c": css(p.c) ?? "var(--l-pr)", "--ci": ink(p.c || "pr", x.th) } as V}>
        <i className="bi bi-eyeglasses" /> {S(p.text)}
      </LpLook>
    );
  },
  countdown: (p, x) => {
    const end = p.by === "camp" ? (x.data.camps[n(p.camp)]?.endsAt ?? null) : S(p.end) ? `${S(p.end)}:00+06:00` : null;
    if (!end) return null;
    return <LpCountdown end={end} label={S(p.label)} over={S(p.over)} v={S(p.v)} style={{ "--c": css(p.c) ?? "var(--l-pr)", "--ci": ink(p.c || "pr", x.th), "--fs": `${n(p.fs)}px` } as V} />;
  },
  features: (p) => {
    const l = rows(p.items).filter((i) => S(i.title) || S(i.text) || S(i.img));
    if (!l.length) return null;
    return (
      <div className="lp-grid" style={grid(p, 3)}>
        {l.map((i, k) => (
          <div key={k} className={`lp-ft k-${S(p.card)} i-${S(p.v)}`} style={{ "--ic": css(p.ic) ?? "currentColor", "--is": `${n(p.is)}px` } as V}>
            {i.img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={S(i.img)} alt="" loading="lazy" />
            ) : (
              bi(i.icon)
            )}
            <div>
              {S(i.title) && <h3>{S(i.title)}</h3>}
              {S(i.text) && <p>{S(i.text)}</p>}
            </div>
          </div>
        ))}
      </div>
    );
  },
  stats: (p) => {
    const l = rows(p.items).filter((i) => S(i.n));
    if (!l.length) return null;
    return (
      <div className="lp-st" style={{ "--gc": l.length, "--gm": Math.min(l.length, n(p.mcols) || 2), "--c": css(p.c) ?? "currentColor", "--fs": `${n(p.fs)}px`, "--mfs": `${mobileFs(n(p.fs), 0)}px` } as V}>
        {l.map((i, k) => (
          <div key={k}>
            <b>{S(i.n)}</b>
            <span>{S(i.l)}</span>
          </div>
        ))}
      </div>
    );
  },
  steps: (p, x) => {
    const l = rows(p.items).filter((i) => S(i.title) || S(i.text));
    if (!l.length) return null;
    return (
      <ol className={`lp-sp s-${S(p.v)}`} style={{ "--gc": Math.min(5, l.length), "--c": css(p.c) ?? "var(--l-pr)", "--ci": ink(p.c || "pr", x.th) } as V}>
        {l.map((i, k) => (
          <li key={k}>
            <span>{(k + 1).toLocaleString("bn-BD")}</span>
            <div>
              {S(i.title) && <h3>{S(i.title)}</h3>}
              {S(i.text) && <p>{S(i.text)}</p>}
            </div>
          </li>
        ))}
      </ol>
    );
  },
  reviews: (p, x) => {
    type R = { name: string; sub: string; text: string; star: number; img: string };
    const l: R[] =
      p.by === "item"
        ? (x.data.reviews[n(p.item)] ?? []).slice(0, n(p.n) || 6).map((r) => ({ name: r.name, sub: "", text: r.body, star: r.rating, img: "" }))
        : rows(p.items)
            .filter((i) => S(i.text) || S(i.img))
            .map((i) => ({ name: S(i.name), sub: S(i.sub), text: S(i.text), star: n(i.star), img: S(i.img) }));
    if (!l.length) return null;
    return (
      <Multi p={{ ...p, mcols: 1 }}>
        {l.map((r, k) => (
          <div key={k} className={`lp-rv k-${S(p.card)}`}>
            {r.star > 0 && <Stars v={r.star} />}
            {r.text && <p>{r.text}</p>}
            {r.img && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.img} alt={r.name ? `${r.name}-এর মতামত` : "পাঠকের মতামত"} loading="lazy" />
            )}
            {(r.name || r.sub) && (
              <div className="by">
                <b>{r.name}</b>
                {r.sub && <small>{r.sub}</small>}
              </div>
            )}
          </div>
        ))}
      </Multi>
    );
  },
  faq: (p) => {
    const l = rows(p.items).filter((i) => S(i.q));
    if (!l.length) return null;
    return (
      <div className={`lp-faq k-${S(p.card)}`} style={{ "--c": css(p.c) ?? "currentColor" } as V}>
        {l.map((i, k) => (
          <details key={k} open={Boolean(p.open) && k === 0}>
            <summary>
              {S(i.q)} <i className="bi bi-plus-lg" />
            </summary>
            <p>{S(i.a)}</p>
          </details>
        ))}
      </div>
    );
  },
  marquee: (p) =>
    S(p.text) ? (
      <div className="lp-mq" style={{ fontSize: n(p.fs), color: css(p.c), "--sec": `${n(p.sec)}s` } as V}>
        <div>
          {[0, 1].map((h) => (
            <span key={h} aria-hidden={h > 0}>
              {Array.from({ length: 6 }, (_, i) => (
                <Fragment key={i}>
                  <span aria-hidden={i > 0}>{S(p.text)}</span>
                  <i className="bi bi-asterisk" />
                </Fragment>
              ))}
            </span>
          ))}
        </div>
      </div>
    ) : null,
};

/** গ্রিড অথবা পাশে সরে এমন সারি */
function Multi({ p, children }: { p: Props; children: ReactNode[] }) {
  return p.v === "slide" ? (
    <LpSlide style={grid(p, 3)}>{children}</LpSlide>
  ) : (
    <div className="lp-grid" style={grid(p, 3)}>
      {children}
    </div>
  );
}
