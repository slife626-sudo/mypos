import { cloneCol, cloneEl, cloneSec, eachEl, elDef, LIMITS, newCol, newEl, newSec, type Col, type El, type LpData, type LpDoc, type Sec } from "@/lib/landing-shared";
import type { DropTo, Sel } from "@/app/lp-frame/protocol";

/** পেইজ বদলানোর সব কাজ — কপি নিয়ে বদলায়, আসলটা ছোঁয় না (তাই Undo হয়) */
export type At = { sec: Sec; si: number; col?: Col; ci?: number; el?: El; ei?: number };
export function find(d: LpDoc, sel: Sel): At | null {
  if (!sel) return null;
  for (const [si, sec] of d.secs.entries()) {
    if (sel.k === "s" && sec.id === sel.id) return { sec, si };
    for (const [ci, col] of sec.cols.entries()) {
      if (sel.k === "c" && col.id === sel.id) return { sec, si, col, ci };
      if (sel.k === "e")
        for (const [ei, el] of col.els.entries()) if (el.id === sel.id) return { sec, si, col, ci, el, ei };
    }
  }
  return null;
}
export const edit = (d: LpDoc, f: (c: LpDoc) => void): LpDoc => {
  const c = structuredClone(d);
  f(c);
  return c;
};

type R = { doc: LpDoc; sel: Sel };
const swap = <T,>(l: T[], i: number, j: number) => {
  if (j < 0 || j >= l.length) return false;
  [l[i], l[j]] = [l[j], l[i]];
  return true;
};
/** এলিমেন্ট কলামের শেষে পৌঁছে গেলে পরের/আগের কলাম বা সেকশনে যায় */
export function move(d: LpDoc, sel: Sel, dir: 1 | -1): R {
  const doc = edit(d, (c) => {
    const a = find(c, sel);
    if (!a) return;
    if (a.el) {
      if (swap(a.col!.els, a.ei!, a.ei! + dir)) return;
      const cols = c.secs.flatMap((s) => s.cols);
      const t = cols[cols.indexOf(a.col!) + dir];
      if (!t || t.els.length >= LIMITS.els) return;
      a.col!.els.splice(a.ei!, 1);
      if (dir > 0) t.els.unshift(a.el);
      else t.els.push(a.el);
    } else if (a.col) swap(a.sec.cols, a.ci!, a.ci! + dir);
    else swap(c.secs, a.si, a.si + dir);
  });
  return { doc, sel };
}
export function dup(d: LpDoc, sel: Sel): R {
  let next = sel;
  const doc = edit(d, (c) => {
    const a = find(c, sel);
    if (!a) return;
    if (a.el && a.col!.els.length < LIMITS.els) {
      const n = cloneEl(a.el);
      a.col!.els.splice(a.ei! + 1, 0, n);
      next = { k: "e", id: n.id };
    } else if (!a.el && a.col && a.sec.cols.length < LIMITS.cols) {
      const n = cloneCol(a.col);
      a.sec.cols.splice(a.ci! + 1, 0, n);
      next = { k: "c", id: n.id };
    } else if (!a.col && c.secs.length < LIMITS.secs) {
      const n = cloneSec(a.sec);
      c.secs.splice(a.si + 1, 0, n);
      next = { k: "s", id: n.id };
    }
  });
  return { doc, sel: next };
}
export function del(d: LpDoc, sel: Sel): R {
  let next: Sel = null;
  const doc = edit(d, (c) => {
    const a = find(c, sel);
    if (!a) return;
    if (a.el) {
      a.col!.els.splice(a.ei!, 1);
      const n = a.col!.els[a.ei!] ?? a.col!.els[a.ei! - 1];
      next = n ? { k: "e", id: n.id } : { k: "c", id: a.col!.id };
    } else if (a.col && a.sec.cols.length > 1) {
      a.sec.cols.splice(a.ci!, 1);
      next = { k: "s", id: a.sec.id };
    } else c.secs.splice(a.si, 1);
  });
  return { doc, sel: next };
}

/** নতুন এলিমেন্ট: জায়গা বলা থাকলে সেখানে, না হলে বাছাই করা জিনিসের পরে */
export function addEl(d: LpDoc, t: string, sel: Sel, to?: DropTo | null, itemId = 0): R {
  const def = elDef(t);
  if (!def) return { doc: d, sel };
  const n = newEl(t);
  // পেইজের মূল বইটা নতুন বই-এলিমেন্টে নিজে বসে
  if (itemId && def.f.some((f) => f.k === "item" && f.t === "item") && !["button"].includes(t)) n.p.item = itemId;
  if (itemId && t === "order") n.p.items = [itemId];
  const doc = edit(d, (c) => {
    let col: Col | undefined;
    let at = 0;
    if (to && "col" in to) {
      col = find(c, { k: "c", id: to.col })?.col;
      at = to.at;
    } else {
      const a = find(c, sel);
      if (a) {
        col = a.col ?? a.sec.cols[0];
        at = a.ei === undefined ? col.els.length : a.ei + 1;
      }
    }
    if (col && col.els.length < LIMITS.els) col.els.splice(at, 0, n);
    else if (c.secs.length < LIMITS.secs) c.secs.push(newSec([newCol([n])]));
  });
  return { doc, sel: { k: "e", id: n.id } };
}
export function addSecs(d: LpDoc, secs: Sec[], sel: Sel, at?: number): R {
  if (!secs.length || d.secs.length + secs.length > LIMITS.secs) return { doc: d, sel };
  const i = at ?? (find(d, sel)?.si ?? d.secs.length - 1) + 1;
  return { doc: edit(d, (c) => void c.secs.splice(i, 0, ...secs)), sel: { k: "s", id: secs[0].id } };
}
export function dropMove(d: LpDoc, id: string, to: DropTo | null): R {
  if (!to) return { doc: d, sel: null };
  if ("sec" in to) {
    const doc = edit(d, (c) => {
      const i = c.secs.findIndex((s) => s.id === id);
      if (i < 0) return;
      const [s] = c.secs.splice(i, 1);
      c.secs.splice(to.sec > i ? to.sec - 1 : to.sec, 0, s);
    });
    return { doc, sel: { k: "s", id } };
  }
  const doc = edit(d, (c) => {
    const a = find(c, { k: "e", id });
    const t = find(c, { k: "c", id: to.col })?.col;
    if (!a?.el || !t || (t !== a.col && t.els.length >= LIMITS.els)) return;
    a.col!.els.splice(a.ei!, 1);
    t.els.splice(t === a.col && to.at > a.ei! ? to.at - 1 : to.at, 0, a.el);
  });
  return { doc, sel: { k: "e", id } };
}
/** কলামের ভাগ বদল: কলাম কমলে বাড়তি কলামের জিনিস শেষ কলামে চলে যায়, হারায় না */
export const setRatio = (d: LpDoc, secId: string, w: number[]): LpDoc =>
  edit(d, (c) => {
    const s = c.secs.find((x) => x.id === secId);
    if (!s) return;
    const extra = s.cols.slice(w.length).flatMap((x) => x.els);
    s.cols = w.map((x, i) => (s.cols[i] ? { ...s.cols[i], w: x } : newCol([], x)));
    s.cols[w.length - 1].els.push(...extra);
  });

const plain = (v: unknown) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|\*/g, " ").replace(/\s+/g, " ").trim();
export const elName = (e: El) => {
  const t = plain(e.p.text ?? e.p.html ?? e.p.title);
  return `${elDef(e.t)?.bn ?? e.t}${t ? `: ${t.slice(0, 28)}${t.length > 28 ? "…" : ""}` : ""}`;
};
export const secName = (s: Sec, i: number) => {
  if (s.name) return s.name;
  const h = s.cols.flatMap((c) => c.els).find((e) => e.t === "heading");
  return plain(h?.p.text).slice(0, 30) || `সেকশন ${(i + 1).toLocaleString("bn-BD")}`;
};
export type Issue = { id: string; text: string };
/** যা অসম্পূর্ণ — ওয়েবসাইটে এগুলো দেখায় না বা কাজ করে না */
export function issues(d: LpDoc, data: LpData): Issue[] {
  const out: Issue[] = [];
  const secs = new Set(d.secs.map((s) => s.id));
  let hasOrder = false;
  eachEl(d, (e) => void (hasOrder ||= e.t === "order"));
  const act = (id: string, p: Record<string, unknown>, pre: string, nm: string, self = 0) => {
    const a = p[`${pre}act`];
    if (a === "order" && !hasOrder) out.push({ id, text: `${nm}: পেইজে অর্ডার ফর্ম নেই` });
    if (a === "sec" && !secs.has(String(p[`${pre}sec`]))) out.push({ id, text: `${nm}: কোন সেকশনে যাবে বাছা হয়নি` });
    if (a === "url" && !p[`${pre}url`]) out.push({ id, text: `${nm}: লিংক দেওয়া হয়নি` });
    if (a === "buy" && !data.products[Number(p[`${pre}item`]) || self]) out.push({ id, text: `${nm}: কোন বই বাছা হয়নি` });
    if (a === "call" && !p[`${pre}tel`] && !data.site.hotline) out.push({ id, text: `${nm}: ফোন নম্বর নেই` });
    if (a === "wa" && !p[`${pre}tel`] && !data.site.whatsapp) out.push({ id, text: `${nm}: WhatsApp নম্বর নেই` });
  };
  eachEl(d, (e) => {
    const p = e.p;
    const n = elName(e);
    if (e.t === "button") act(e.id, p, "", n);
    if (e.t === "product" && data.products[Number(p.item)]) act(e.id, p, "", n, Number(p.item));
    if (e.t === "image" && !p.src) out.push({ id: e.id, text: "ছবি দেওয়া হয়নি" });
    if (e.t === "video" && !p.url) out.push({ id: e.id, text: "ভিডিওর লিংক দেওয়া হয়নি" });
    if (e.t === "gallery" && !(p.items as { src: string }[]).some((x) => x.src)) out.push({ id: e.id, text: "গ্যালারিতে ছবি নেই" });
    if (e.t === "product" && !data.products[Number(p.item)]) out.push({ id: e.id, text: "একটা বই: বই বাছা হয়নি বা বইটা ওয়েবসাইটে নেই" });
    if (e.t === "price" && !(Number(p.item) ? data.products[Number(p.item)] : Number(p.now))) out.push({ id: e.id, text: "দাম: বই বা দাম দেওয়া হয়নি" });
    if (e.t === "products" && !data.lists[e.id]?.length) out.push({ id: e.id, text: "অনেক বই: দেখানোর মতো কোনো বই নেই" });
    if (e.t === "order" && !((p.items as number[]) ?? []).some((i) => data.products[i])) out.push({ id: e.id, text: "অর্ডার ফর্ম: কোনো বই বাছা হয়নি" });
    if (e.t === "look" && !data.products[Number(p.item)]?.look) out.push({ id: e.id, text: "একটু পড়ে দেখুন: বইটার Look inside নেই" });
    if (e.t === "countdown") {
      const end = p.by === "camp" ? data.camps[Number(p.camp)]?.endsAt : p.end ? `${String(p.end)}:00+06:00` : null;
      if (!end) out.push({ id: e.id, text: "কাউন্টডাউন: শেষের সময় নেই" });
      else if (new Date(end) < new Date()) out.push({ id: e.id, text: "কাউন্টডাউন: সময় পেরিয়ে গেছে" });
    }
    if (e.t === "reviews" && !(p.by === "item" ? data.reviews[Number(p.item)]?.length : (p.items as unknown[]).length)) out.push({ id: e.id, text: "মতামত: দেখানোর মতো কিছু নেই" });
  });
  if (d.opts.bar) act("", d.opts, "bar_", "নিচের বোতাম");
  return out;
}
