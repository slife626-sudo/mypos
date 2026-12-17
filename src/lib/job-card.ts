import { fmtDate } from "./docs";
import type { ProdFull, ProdJob } from "./production";
import { formas, isFlat, num, poNo, stepTitle } from "./production-calc";
import type { QInfo } from "./press";
import type { PaperUse } from "./press-calc";
import { cleanOpts, qn } from "./quote-calc";

/** কারিগরের জন্য তথ্য। এখানে কখনো টাকা বা লাভের কথা থাকে না */
export function cardRows(p: ProdFull, q: QInfo | undefined, papers: PaperUse[] | null): [string, string][] {
  const o = p.order, flat = isFlat(p.steps), geo = q ? cleanOpts(q.opts).opts.geo : null, fm = formas(o.pages, o.formaPages);
  const sheet = (u: PaperUse) => `${u.name}${u.sheet ? ` (${u.sheet.replace("x", " × ")})` : ""}: ${num(Math.ceil(u.reams * 500 - 0.5))} শিট (${num(Math.round(u.reams * 100) / 100)} রিম)`;
  const works = (l: string) => p.steps.filter((s) => s.lane === l && s.kind === "work").sort((a, b) => a.seq - b.seq).map((s) => s.name).join(", ");
  const of = (l: string) => (papers ?? []).filter((u) => u.lane === l).map(sheet).join("; ");
  const plate = (l: string) => p.steps.find((s) => s.lane === l && s.kind === "plate")?.ready;
  return ([
    ["পরিমাণ", flat ? `${num(o.innerQty)} কপি` : `ভিতর ${num(o.innerQty)}, কভার ${num(o.coverQty)}`],
    ["মাপ", geo && qn(geo.w) > 0 && qn(geo.h) > 0 ? `${geo.w} × ${geo.h} ইঞ্চি` : ""],
    ["পৃষ্ঠা", o.pages ? `${num(o.pages)} পৃষ্ঠা, ${num(fm)} ফর্মা` : ""],
    [flat ? "কাগজ" : "ভিতরের কাগজ", of("inner")],
    ["কভারের কাগজ", of("cover")],
    ["প্লেট", plate("inner") ? (flat || plate("cover") ? "আগের প্লেট ব্যবহার করুন" : "ভিতরের আগের প্লেট, কভারের নতুন") : ""],
    [flat ? "কাজ" : "ভিতরের কাজ", works("inner")],
    ["কভারের কাজ", works("cover")],
    [flat ? "শেষ কাজ" : "বাঁধাই", p.steps.filter((s) => s.kind === "bind").map((s) => q?.lines.find((l) => l.on && l.step === "bind")?.name ?? s.name).join(", ")],
    ["দিতে হবে", o.due ? fmtDate(o.due, "bn") : ""],
    ["নোট", o.note ?? ""],
  ] as [string, string][]).filter((x) => x[1]);
}
export const cardText = (p: ProdFull, rows: [string, string][]) => [`*জব কার্ড ${poNo(p.order.id)}*`, p.order.title, "", ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n");
export const jobName = (p: ProdFull, j: ProdJob) => {
  const s = p.steps.find((x) => x.id === j.stepId);
  return s ? stepTitle(p.steps, s.lane, s.name) : "";
};
