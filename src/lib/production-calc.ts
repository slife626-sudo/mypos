/**
 * বই প্রোডাকশনের হিসাব (শুধু গণনা — ডাটাবেস লাগে না, ব্রাউজারেও চলে)।
 *
 * ভিতর ও কভার দুটো আলাদা লাইন। প্রতিটা ধাপে আগের ধাপের জমা থেকে মাল যায়, ফেরত এলে এই ধাপে জমা হয়।
 * শেষে বাঁধাই: ১টা ভিতর + ১টা কভার = ১টা বই।
 *
 * প্রতি কপির দাম: (আগের ধাপ থেকে আসা মূল্য + এই ধাপের খরচ) ÷ (দেওয়া − নষ্ট)। তাই নষ্ট কপির খরচ ভালোগুলোর উপর পড়ে।
 */
export type Lane = "inner" | "cover" | "final";
export type StepKind = "plate" | "print" | "work" | "bind";
export type PStep = { id: number; lane: Lane; seq: number; kind: StepKind; name: string; ready?: boolean };
export type PJob = { id: number; stepId: number; qty: number; good: number; waste: number };
export type PCost = { stepId: number; kind: "work" | "paper" | "other"; amount: number };
export type PMove = { kind: "carry" | "loss" | "diff" | "open"; dir: "out" | "in"; stepId: number | null; qty: number; value: number };
export type PDelivery = { qty: number; unitCost: number };
export type PData = { steps: PStep[]; jobs: PJob[]; costs: PCost[]; moves: PMove[]; deliveries: PDelivery[] };

/** এক কপির খরচের একটা অংশ */
export type Head = { lane: Lane; name: string; v: number };
export type StepCalc = {
  step: PStep;
  /** মোট দেওয়া, ভালো ফেরত, নষ্ট, এখনো কারিগরের কাছে */
  given: number;
  good: number;
  waste: number;
  out: number;
  /** অন্য অর্ডার থেকে আনা + আগের মজুদ */
  carried: number;
  /** এই ধাপ শেষ হয়ে জমা আছে (পরের ধাপে যায়নি) */
  wait: number;
  cost: number;
  /** এই ধাপ পর্যন্ত এক কপির দাম */
  unit: number;
  heads: Head[];
};
export type Left = { key: string; lane: Lane; stepId: number; name: string; atWorker: boolean; qty: number; value: number };
export type Calc = {
  ok: boolean;
  steps: Map<number, StepCalc>;
  innerEnd: StepCalc | null;
  coverEnd: StepCalc | null;
  bind: StepCalc;
  /** এখনই কয়টা বই বাঁধাই করা যাবে */
  canBind: number;
  sent: number;
  sentValue: number;
  /** গুদামে পাঠালে প্রতি কপির দাম */
  sendUnit: number;
  spend: number;
  carriedIn: number;
  lossValue: number;
  carriedOut: number;
  /** এখনো প্রোডাকশনে থাকা টাকা (হিসাবের খাতার উৎপাদনাধীন মাল) */
  wip: number;
  lefts: Left[];
  /** কোনো কপিতে না বসা খরচ: ছাপার আগে প্লেট, বা মাল চলে যাওয়ার পরে আসা বিল */
  residual: number;
};

/** অবশিষ্টটা কী: দাম দুই দশমিকে বসানোর পয়সার পার্থক্য, নাকি সত্যিকারের না-বসা খরচ */
export const residualLabel = (c: Calc): [string, string] =>
  Math.abs(c.residual) <= 1 + (c.sent + c.carriedIn / 100) * 0.006
    ? ["পয়সার ভগ্নাংশের পার্থক্য", ""]
    : ["কোনো কপিতে না বসা খরচ", "ছাপার আগের প্লেট, বা মাল চলে যাওয়ার পরে আসা বিল"];

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const LANE_BN: Record<Lane, string> = { inner: "ভিতর", cover: "কভার", final: "বাঁধাই" };

/** কভার ছাড়া এক লাইনের কাজ (ক্যালেন্ডার, লিফলেট, ব্যাগ…) */
export const isFlat = (steps: PStep[]) => steps.length > 0 && !steps.some((s) => s.lane === "cover");
/** "ভিতর: ছাপা" — এক লাইনের কাজে শুধু "ছাপা" */
export const stepTitle = (steps: PStep[], lane: Lane, name: string) => (lane === "final" || isFlat(steps) ? name : `${LANE_BN[lane]}: ${name}`);

/** ওই ধাপ শেষ হওয়ার পর মালটার নাম */
export function partName(steps: PStep[], s: PStep): string {
  if (s.lane === "final") return isFlat(steps) ? `${s.name} শেষ` : "বাঁধাই করা বই";
  if (isFlat(steps)) return `${s.name} শেষ`;
  const last = steps.filter((x) => x.lane === s.lane).sort((a, b) => a.seq - b.seq).at(-1)?.id === s.id;
  if (last) return s.lane === "inner" ? `তৈরি ভিতর (${s.name} শেষ)` : s.kind === "print" ? "ছাপা কভার" : `তৈরি কভার (${s.name} শেষ)`;
  if (s.kind === "print") return s.lane === "inner" ? "ছাপা ফর্মার সেট" : "ছাপা কভার";
  return `${LANE_BN[s.lane]}: ${s.name} শেষ`;
}

export function calcProduction(d: PData): Calc {
  const out: Calc = {
    ok: true, steps: new Map(), innerEnd: null, coverEnd: null, bind: null as never, canBind: 0, sent: 0, sentValue: 0, sendUnit: 0,
    spend: 0, carriedIn: 0, lossValue: 0, carriedOut: 0, wip: 0, lefts: [], residual: 0,
  };
  const sumBy = <T,>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);

  const run = (step: PStep, incoming: Head[], pending: { name: string; v: number }[]): StepCalc => {
    const jobs = d.jobs.filter((j) => j.stepId === step.id);
    const costs = d.costs.filter((c) => c.stepId === step.id);
    const given = sumBy(jobs, (j) => j.qty);
    const good = sumBy(jobs, (j) => j.good);
    const waste = sumBy(jobs, (j) => j.waste);
    const ins = d.moves.filter((m) => m.dir === "in" && m.stepId === step.id);
    const outs = d.moves.filter((m) => m.dir === "out" && m.stepId === step.id);
    const carried = sumBy(ins, (m) => m.qty);
    const own = given - waste;
    const den = own + carried;
    const heads: Head[] = [];
    const add = (lane: Lane, name: string, v: number) => {
      if (!v) return;
      const h = heads.find((x) => x.lane === lane && x.name === name);
      if (h) h.v += v;
      else heads.push({ lane, name, v });
    };
    if (den > 0) {
      if (own > 0) {
        for (const h of incoming) add(h.lane, h.name, (h.v * given) / den);
        for (const p of pending) add(step.lane, p.name, p.v / den);
        for (const c of costs) add(step.lane, c.kind === "paper" ? "কাগজ" : c.kind === "other" ? "অন্যান্য" : step.name, c.amount / den);
      }
      for (const m of ins) add(step.lane, m.kind === "open" ? "আগের মজুদ" : "আগের অর্ডারের মাল", m.value / den);
    }
    if (jobs.some((j) => j.good + j.waste > j.qty)) out.ok = false;
    return { step, given, good, waste, out: own - good, carried, wait: good + carried - sumBy(outs, (m) => m.qty), cost: sumBy(costs, (c) => c.amount), unit: sumBy(heads, (h) => h.v), heads };
  };

  const lane = (l: "inner" | "cover"): StepCalc | null => {
    let prev: StepCalc | null = null;
    let pending: { name: string; v: number }[] = [];
    for (const s of d.steps.filter((x) => x.lane === l).sort((a, b) => a.seq - b.seq)) {
      if (s.kind === "plate") {
        const cost = sumBy(d.costs.filter((c) => c.stepId === s.id), (c) => c.amount);
        pending = [...pending, { name: s.name, v: cost }];
        out.steps.set(s.id, { step: s, given: 0, good: 0, waste: 0, out: 0, carried: 0, wait: 0, cost, unit: 0, heads: [] });
        continue;
      }
      const r: StepCalc = run(s, prev?.heads ?? [], pending);
      pending = [];
      if (prev) prev.wait -= r.given;
      out.steps.set(s.id, r);
      prev = r;
    }
    return prev;
  };

  out.innerEnd = lane("inner");
  out.coverEnd = lane("cover");
  const bindStep = d.steps.find((s) => s.lane === "final") ?? { id: 0, lane: "final", seq: 1, kind: "bind", name: "বাঁধাই" };
  const bind = run(bindStep as PStep, [...(out.innerEnd?.heads ?? []), ...(out.coverEnd?.heads ?? [])], []);
  for (const e of [out.innerEnd, out.coverEnd]) if (e) e.wait -= bind.given;
  out.bind = bind;
  out.steps.set(bindStep.id, bind);

  out.sent = sumBy(d.deliveries, (x) => x.qty);
  out.sentValue = r2(sumBy(d.deliveries, (x) => r2(x.qty * x.unitCost)));
  bind.wait -= out.sent;
  for (const s of out.steps.values()) if (s.wait < 0 || s.out < 0) out.ok = false;
  const ends = [out.innerEnd, out.coverEnd].filter((e): e is StepCalc => e !== null);
  out.canBind = ends.length ? Math.max(0, Math.min(...ends.map((e) => e.wait))) : 0;

  out.spend = r2(sumBy(d.costs, (c) => c.amount));
  out.carriedIn = r2(sumBy(d.moves.filter((m) => m.dir === "in"), (m) => m.value));
  out.carriedOut = r2(sumBy(d.moves.filter((m) => m.dir === "out" && m.kind === "carry"), (m) => m.value));
  out.lossValue = r2(sumBy(d.moves.filter((m) => m.dir === "out" && m.kind !== "carry"), (m) => m.value));
  out.wip = r2(out.spend + out.carriedIn - out.carriedOut - out.lossValue - out.sentValue);

  for (const s of out.steps.values()) {
    if (s.step.kind === "plate") continue;
    const name = partName(d.steps, s.step);
    if (s.wait) out.lefts.push({ key: `w${s.step.id}`, lane: s.step.lane, stepId: s.step.id, name, atWorker: false, qty: s.wait, value: s.wait * s.unit });
    if (s.out) out.lefts.push({ key: `o${s.step.id}`, lane: s.step.lane, stepId: s.step.id, name: `${stepTitle(d.steps, s.step.lane, s.step.name)} চলছে`, atWorker: true, qty: s.out, value: s.out * s.unit });
  }
  out.residual = r2(out.wip - sumBy(out.lefts, (l) => l.value));
  if (Math.abs(out.residual) < 0.5) out.residual = 0;

  /*
   * পাঠানোর দাম: আগে পাঠানো কপিগুলো যে দামে গেছে তা বাদ দিয়ে বাকি কপির আসল দাম (দফায় দফায় বিল আলাদা হলে মেলে)।
   * কিন্তু পরে আসা বড় বিল অল্প কয়েক কপির উপর চেপে বসলে (১০%-এর বেশি ফারাক) গড় দামই নেওয়া হয়, বাকিটা "অবশিষ্ট" থাকে।
   */
  const bindOuts = d.moves.filter((m) => m.dir === "out" && m.stepId === bindStep.id);
  const q = bind.good - out.sent - sumBy(bindOuts, (m) => m.qty);
  let unit = bind.unit;
  if (q > 0 && q < bind.good) {
    const pool = (bind.good * bind.unit - out.sentValue - sumBy(bindOuts, (m) => m.value)) / q;
    if (pool > 0 && Math.abs(pool - bind.unit) <= bind.unit * 0.1) unit = pool;
  }
  out.sendUnit = r2(unit);
  return out;
}

/** কত ফর্মা */
export const formas = (pages: number, per: number) => (pages > 0 && per > 0 ? Math.ceil(pages / per) : 0);
export const poNo = (id: number) => `PO-${String(id).padStart(6, "0")}`;
export const money = (n: number, d = 0) => `৳ ${(Math.abs(n) < 0.005 ? 0 : n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const num = (n: number) => n.toLocaleString("en-IN");
/** যে ধাপগুলো সব অর্ডারে নিজে থেকেই থাকে, তাই আলাদা করে যোগ করা যায় না */
export const isFixedStep = (name: string) => /^(ছাপা|ছাপানো|প্রিন্ট|প্রিন্টিং|প্লেট|প্লেট\s*\(?ctp\)?|ctp|বাঁধাই)$/i.test(name.trim());

/**
 * ক্লায়েন্টের বিল ধাপ ভেঙে: এক কপির খরচের ভাগ (কাগজ, ছাপা, ভাঁজ, সেলাই, বাঁধাই…) অনুযায়ী মোট টাকা ভাগ।
 * ফল পয়সায়, যোগফল ঠিক মোট টাকার সমান। খরচ না থাকলে খালি (তখন এক লাইনেই বিল)।
 */
export function billParts(heads: Head[], steps: PStep[], totalPaisa: number): { name: string; share: number; w: number }[] {
  const g = new Map<string, number>();
  for (const h of heads) if (h.v > 0) g.set(stepTitle(steps, h.lane, h.name), (g.get(stepTitle(steps, h.lane, h.name)) ?? 0) + h.v);
  const W = [...g.values()].reduce((a, v) => a + v, 0);
  if (!W || totalPaisa <= 0) return [];
  // প্রতিটা ভাগ পূর্ণ টাকায় (বিল পরিষ্কার দেখায়); পয়সার বাকিটুকু সবচেয়ে বড় ভাগে
  const parts = [...g].map(([name, v]) => ({ name, w: v / W, share: Math.floor((totalPaisa * v) / W / 100) * 100 }));
  const order = parts.map((_, i) => i).sort((a, b) => parts[b].w - parts[a].w);
  let left = totalPaisa - parts.reduce((a, p) => a + p.share, 0);
  for (let k = 0; left >= 100; k++, left -= 100) parts[order[k % order.length]].share += 100;
  parts[order[0]].share += left;
  return parts;
}

/** ধাপ ভাঙা বিলের লাইন: প্রতি কপির দর পয়সায় নিচে, বাকি পয়সা সবচেয়ে বড় লাইনে — যোগফল ঠিক মোট টাকা */
export function billLines(heads: Head[], steps: PStep[], totalPaisa: number, qty: number): { name: string; w: number; line: number }[] {
  const parts = billParts(heads, steps, totalPaisa);
  if (parts.length < 2 || qty <= 0) return [];
  const lines = parts.map((x) => ({ name: x.name, w: x.w, line: Math.floor(x.share / qty) * qty }));
  const big = parts.reduce((b, x, i) => (x.share > parts[b].share ? i : b), 0);
  lines[big].line += totalPaisa - lines.reduce((a, l) => a + l.line, 0);
  return lines;
}
