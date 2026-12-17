import { sql } from "drizzle-orm";
import { db } from "@/db";
import { todayDhaka } from "./docs";
import { loadProduction, type ProdFull } from "./production";
import { formas, isFlat } from "./production-calc";
import { CAPS, cleanCaps, paperLeft, papersOf, plan, reprintOf, taskOf, type Caps, type PaperUse, type Reprint, type Task } from "./press-calc";
import { cleanLines, type QLine } from "./quote-calc";
import { rateItems } from "./rate-items";

const N = (v: unknown) => Number(v ?? 0) || 0;

/** sql/production-6.sql চালানো হয়েছে কি না */
export async function pressReady(): Promise<boolean> {
  const r = await db.execute(sql`select count(*)::int as n from information_schema.columns where table_schema = current_schema()
    and ((table_name = 'production_orders' and column_name in ('due_date', 'rush', 'papers')) or (table_name = 'production_rates' and column_name = 'stock_item_id'))`);
  return N((r.rows[0] as { n: number }).n) === 4;
}

export type PressSet = { caps: Caps; /** ছাপতে কত দিন */ lead: number; /** কয় মাসের মতো ছাপবেন */ months: number };
export async function pressSettings(): Promise<PressSet> {
  const t = await db.execute(sql`select to_regclass('site_settings') is not null as ok`);
  const r = (t.rows[0] as { ok: boolean }).ok ? await db.execute(sql`select value from site_settings where key = 'production'`) : { rows: [] };
  const v = ((r.rows[0] as { value?: Partial<PressSet> } | undefined)?.value ?? {}) as Partial<PressSet>;
  const n = (x: unknown, d: number, hi: number) => (Number(x) > 0 ? Math.min(hi, Math.round(Number(x))) : d);
  return { caps: v.caps ? cleanCaps(v.caps) : CAPS, lead: n(v.lead, 20, 365), months: n(v.months, 6, 36) };
}

export type QInfo = { id: number; qty: number; price: number; own: boolean; pages: number; formas: number; lines: QLine[]; opts: unknown; spec: string | null };
export async function quotesFor(ids: (number | null)[]): Promise<Map<number, QInfo>> {
  const l = [...new Set(ids.filter((x): x is number => Boolean(x)))];
  if (!l.length) return new Map();
  const r = await db.execute(sql`select id, qty, price_total::float as price, kind, pages, forma_pages, lines, opts, spec from production_quotes where id in (${sql.join(l.map((x) => sql`${x}`), sql`, `)})`);
  return new Map((r.rows as Record<string, unknown>[]).map((q) => [N(q.id), { id: N(q.id), qty: N(q.qty), price: N(q.price), own: q.kind === "own", pages: N(q.pages), formas: formas(N(q.pages), N(q.forma_pages)), lines: cleanLines(q.lines).lines, opts: q.opts, spec: q.spec ? String(q.spec) : null }]));
}

/** অর্ডারে কোন কাগজ কত রিম: হাতে লেখা থাকলে সেটা, না হলে কোটেশন থেকে; কোনোটাই না থাকলে null */
export function orderPapers(p: ProdFull, q: QInfo | undefined): PaperUse[] | null {
  if (p.order.papers) return p.order.papers;
  if (!q) return null;
  const flat = isFlat(p.steps);
  const use = (lane: "inner" | "cover", qty: number) => (qty > 0 ? papersOf(q.lines, qty, q.formas, flat).filter((u) => u.lane === lane) : []);
  const l = [...use("inner", p.order.innerQty), ...use("cover", p.order.coverQty)];
  return l.length ? l : null;
}

export const taskFor = (p: ProdFull): Task => taskOf(p.order, p.steps, p.calc, formas(p.order.pages, p.order.formaPages));
export const loadRunning = () => loadProduction(sql`o.status = 'running'`, sql`o.id`);

export type PaperRow = {
  id: number; name: string; sheet: string; rate: number;
  item: { id: number; name: string; unit: string } | null;
  /** হাতে কত রিম; স্টকের আইটেম যোগ করা না থাকলে বা একক মেলে না হলে null */
  have: number | null;
  need: number;
  buy: number;
  jobs: { id: number; title: string; reams: number }[];
};
/** কাগজ: হাতে কত, কোন কাজে কত ধরা, কত কিনতে হবে */
export async function paperPlan(run: ProdFull[], quotes: Map<number, QInfo>): Promise<{ rows: PaperRow[]; unknown: ProdFull[] }> {
  const rates = ((await rateItems()) ?? []).filter((r) => r.step === "paper");
  const links = await db.execute(sql`
    select (to_jsonb(t) ->> 'id')::int as rid, i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.unit, coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id), 0)::float as have
    from production_rates t join items i on i.id = (to_jsonb(t) ->> 'stock_item_id')::int where t.step = 'paper'`);
  const link = new Map((links.rows as { rid: number; id: number; name: string; unit: string; have: number }[]).map((x) => [N(x.rid), x]));
  const rows: PaperRow[] = rates.map((r) => {
    const l = link.get(r.id);
    const have = !l ? null : l.unit === "sheet" ? N(l.have) / 500 : l.unit === "kg" || l.unit === "gm" ? null : N(l.have);
    return { id: r.id, name: r.name, sheet: r.sheet, rate: N(r.rate), item: l ? { id: N(l.id), name: l.name, unit: l.unit } : null, have, need: 0, buy: 0, jobs: [] };
  });
  const unknown: ProdFull[] = [];
  let temp = -1;
  for (const p of run) {
    const uses = orderPapers(p, quotes.get(p.order.quoteId ?? 0));
    const t = taskFor(p);
    if (!uses) {
      if (t.press > 0) unknown.push(p);
      continue;
    }
    for (const u of uses) {
      const print = p.steps.find((s) => s.lane === u.lane && s.kind === "print");
      const used = p.costs.filter((c) => c.stepId === print?.id && c.kind === "paper" && c.stockQty).reduce((a, c) => a + (c.stockUnit === "sheet" ? c.stockQty! / 500 : c.stockQty!), 0);
      const left = Math.round(paperLeft(u, p.steps, p.calc, p.order, used) * 100) / 100;
      if (left < 0.05) continue;
      let row = rows.find((r) => r.id === u.rid) ?? rows.find((r) => r.name === u.name);
      // তালিকা থেকে মুছে ফেলা কাগজ হলেও কত লাগবে তা দেখানো
      if (!row) rows.push((row = { id: temp--, name: u.name, sheet: u.sheet ?? "", rate: 0, item: null, have: null, need: 0, buy: 0, jobs: [] }));
      row.need += left;
      const j = row.jobs.find((x) => x.id === p.order.id);
      if (j) j.reams += left;
      else row.jobs.push({ id: p.order.id, title: p.order.title, reams: left });
    }
  }
  // হাতে কত আছে জানা না থাকলে "কিনতে হবে" বলা হয় না, শুধু কত লাগবে
  for (const r of rows) r.buy = r.have === null ? 0 : Math.max(0, Math.ceil(r.need - Math.max(0, r.have) - 0.05));
  return { rows: rows.sort((a, b) => Number(b.need > 0) - Number(a.need > 0)), unknown };
}

/** নিজেদের ছাপা বই: হাতে কত, মাসে কত যায়, কবে ফুরাবে */
export async function reprints(s: PressSet, f: { q?: string; pub?: number } = {}): Promise<Reprint[]> {
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, "\\$&")}%` : "";
  const r = await db.execute(sql`
    with mine as (select distinct o.item_id from production_orders o where o.customer_id is null and o.status <> 'cancelled')
    select i.id, coalesce(nullif(i.name_bn, ''), i.name) as name, i.sku, coalesce(i.page_count, 0) as pages, i.sale_price::float as price, i.purchase_price::float as cost,
      coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id), 0)::float as stock,
      (select least(90, greatest(15, current_date - min(m.doc_date))) from stock_movements m where m.item_id = i.id) as days,
      coalesce(x.qty, 0)::float as sold, coalesce(x.net, 0)::float as net, coalesce(x.gross, 0)::float as gross,
      exists (select 1 from production_steps st join production_orders o on o.id = st.order_id where o.item_id = i.id and o.customer_id is null and o.status <> 'cancelled' and st.lane = 'inner' and st.kind = 'plate' and (st.ready or exists (select 1 from production_costs c where c.step_id = st.id))) as plates
    from items i
    left join lateral (select sum(l.qty) as qty, sum(l.line_total) as net, sum(l.qty * l.unit_price) as gross from sale_lines l join sales sa on sa.id = l.sale_id where l.item_id = i.id and sa.status = 'posted' and sa.doc_date > current_date - 90) x on true
    where i.active and not i.is_package and i.item_type = 'product' and (i.id in (select item_id from mine) ${f.pub ? sql`or i.publication_id = ${f.pub}` : sql``})
      ${like ? sql`and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like})` : sql``}
    order by i.id desc limit 600`);
  const run = (await loadProduction(sql`o.status = 'running' and o.customer_id is null`, sql`o.id`)).map((p) => ({ item: p.order.itemId, left: taskFor(p).bind + taskFor(p).ready }));
  return (r.rows as Record<string, unknown>[])
    .map((x) => {
      const id = N(x.id), month = (N(x.sold) / (N(x.days) || 90)) * 30;
      const coming = run.filter((o) => o.item === id).reduce((a, o) => a + o.left, 0);
      return {
        id, name: String(x.name), sku: String(x.sku), pages: N(x.pages), price: N(x.price), cost: N(x.cost), stock: N(x.stock), coming, month: Math.round(month * 10) / 10,
        disc: N(x.gross) > 0 ? Math.max(0, Math.round((1 - N(x.net) / N(x.gross)) * 1000) / 10) : 0, plates: Boolean(x.plates), ...reprintOf(N(x.stock), coming, month, s.lead, s.months),
      };
    })
    .sort((a, b) => Number(b.need) - Number(a.need) || (a.days ?? 1e9) - (b.days ?? 1e9) || b.month - a.month);
}

export const schedule = (run: ProdFull[], caps: Caps) => plan(run.map(taskFor).filter((t) => t.press > 0 || t.bind > 0 || t.ready > 0), caps, todayDhaka());
