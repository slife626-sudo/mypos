import { css, ink, type El, type LpDoc, type Sec, type Theme } from "@/lib/landing-shared";

/** সেকশনের ছোট নকশা — লাইব্রেরি আর টেমপ্লেটের তালিকায় (আসল কাঠামো থেকেই আঁকা, তাই নিজের লেআউটেও হয়) */
const tok = (v: unknown, th: Theme) => {
  const c = css(v) ?? "";
  return c.startsWith("var(--l-") ? String(th[c.slice(8, -1) as "pr"]) : c;
};

function Bit({ e, th, fg }: { e: El; th: Theme; fg: string }) {
  const bar = (w: string, h: number, c = fg, o = 1) => <span style={{ width: w, height: h, background: c, opacity: o, borderRadius: 1, display: "block" }} />;
  const cells = (n: number, h: number, max = 4) => (
    <span style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, Math.min(max, n))}, 1fr)`, gap: 3, width: "100%" }}>
      {Array.from({ length: Math.max(1, Math.min(max, n)) }, (_, i) => (
        <span key={i} style={{ height: h, background: fg, opacity: 0.2, borderRadius: 2 }} />
      ))}
    </span>
  );
  switch (e.t) {
    case "heading":
      return bar(Number(e.p.fs) > 44 ? "82%" : "58%", Number(e.p.fs) > 44 ? 7 : 5, fg, 0.9);
    case "text":
    case "quote":
      return (
        <>
          {bar("92%", 2, fg, 0.4)}
          {bar("70%", 2, fg, 0.4)}
        </>
      );
    case "button":
    case "look":
      return bar("34%", 7, tok(e.p.c, th) || th.ac);
    case "badge":
      return bar("22%", 4, tok(e.p.bg, th) || th.ac);
    case "price":
      return bar("30%", 6, tok(e.p.c, th) || fg);
    case "image":
      return e.p.fx ? (
        <span style={{ width: 30, height: 44, background: fg, opacity: 0.32, borderRadius: 2, margin: "0 auto" }} />
      ) : (
        <span style={{ width: `${Math.min(80, Number(e.p.w) || 60)}%`, height: 38, background: fg, opacity: 0.28, borderRadius: 2 }} />
      );
    case "products":
    case "gallery":
      return cells(Number(e.p.cols) || 4, 20);
    case "product":
      return cells(2, 26, 2);
    case "features":
    case "reviews":
      return cells(Number(e.p.cols) || 3, 16);
    case "stats":
    case "steps":
    case "countdown":
      return cells((e.p.items as unknown[] | undefined)?.length || 4, 9);
    case "order":
      return (
        <span style={{ width: "100%", border: `1px solid ${fg}`, borderTop: `3px solid ${th.ac}`, borderRadius: 2, padding: 4, display: "grid", gap: 3, opacity: 0.8 }}>
          {bar("100%", 4, fg, 0.2)}
          {bar("100%", 4, fg, 0.2)}
          {bar("100%", 6, th.ac)}
        </span>
      );
    case "video":
      return <span style={{ width: "80%", height: 34, background: fg, opacity: 0.5, borderRadius: 2 }} />;
    case "spacer":
      return <span style={{ height: 4 }} />;
    case "faq":
    case "table":
    case "list":
      return (
        <>
          {bar("100%", 4, fg, 0.22)}
          {bar("100%", 4, fg, 0.22)}
          {bar("100%", 4, fg, 0.22)}
        </>
      );
    default:
      return bar("50%", 3, fg, 0.5);
  }
}

export function MiniSec({ s, th }: { s: Sec; th: Theme }) {
  const t = s.s.bgt;
  const bg = t === "color" ? tok(s.s.bg, th) : t === "grad" ? `linear-gradient(${s.s.ang}deg, ${tok(s.s.bg, th)}, ${tok(s.s.bg2, th)})` : t === "img" ? tok(s.s.ov, th) : th.bg;
  const fg = t === "color" && !["sf", "bg"].includes(String(s.s.bg)) ? ink(s.s.bg, th) : t === "grad" || t === "img" ? "#ffffff" : th.tx;
  const pad = Math.max(4, Math.round(Number(s.s.pt) / 8));
  return (
    <span style={{ background: bg || th.sf, padding: `${pad}px ${s.s.w === "narrow" ? 26 : 10}px`, display: "grid", gridTemplateColumns: s.cols.map((c) => `minmax(0,${c.w}fr)`).join(" "), gap: 8, alignItems: "center" }} aria-hidden="true">
      {s.cols.map((c) => (
        <span key={c.id} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: c.s.al === "center" ? "center" : c.s.al === "right" ? "flex-end" : "flex-start", minHeight: 8 }}>
          {c.els.map((e) => (
            <Bit key={e.id} e={e} th={th} fg={fg} />
          ))}
        </span>
      ))}
    </span>
  );
}

export function MiniPage({ doc, max = 7 }: { doc: LpDoc; max?: number }) {
  return (
    <span style={{ display: "block", background: doc.theme.bg }}>
      {doc.secs.slice(0, max).map((s) => (
        <MiniSec key={s.id} s={s} th={doc.theme} />
      ))}
    </span>
  );
}
