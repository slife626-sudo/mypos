import { payMethods } from "./pay-methods";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { partyDues } from "./reports";

/** বিক্রির টাকা মাধ্যম ধরে: একাধিক মাধ্যম (pay_split) থাকলে প্রতিটা ভাগ, না হলে পুরো পরিশোধ এক মাধ্যমে। SQL না চালানো থাকলেও চলে */
const PARTS = sql`(select e->>'m' as m, (e->>'a')::numeric as a from jsonb_array_elements(
    case when jsonb_typeof(to_jsonb(s)->'pay_split') = 'array' and jsonb_array_length(to_jsonb(s)->'pay_split') >= 2 then to_jsonb(s)->'pay_split'
         else jsonb_build_array(jsonb_build_object('m', s.payment_method, 'a', s.paid)) end) e) x`;

export type Range = "today" | "7d" | "30d" | "month";
export const RANGES: Range[] = ["today", "7d", "30d", "month"];

const BN_DIG = "০১২৩৪৫৬৭৮৯";
export const bnNum = (x: string | number) => String(x).replace(/\d/g, (d) => BN_DIG[Number(d)]);
const MONTHS = ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];
const MONTHS_FULL = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const dow = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
const dmy = (d: string) => `${bnNum(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const dmyFull = (d: string) => `${bnNum(d.slice(8, 10))} ${MONTHS_FULL[Number(d.slice(5, 7)) - 1]} ${bnNum(d.slice(0, 4))}`;

/** ঢাকার এখনকার তারিখ ও সময় */
export function nowDhaka() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = Number(g("hour")) % 24;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${String(hour).padStart(2, "0")}:${g("minute")}:${g("second")}`, hour, minute: Number(g("minute")) };
}

export type Period = {
  from: string;
  to: string;
  pFrom: string;
  pTo: string;
  /** আজকের তুলনা: আগের দিনের একই সময় পর্যন্ত */
  timeCap: string | null;
  label: string;
  curLbl: string;
  prevLbl: string;
  vs: string;
};

export function period(range: Range, today: string, nowTime: string): Period {
  if (range === "today") {
    const p = addDays(today, -7);
    const wd = WEEKDAYS[dow(today)];
    return {
      from: today,
      to: today,
      pFrom: p,
      pTo: p,
      timeCap: nowTime,
      label: `আজ · ${wd}, ${dmyFull(today)} · তুলনা: গত ${wd} (একই সময় পর্যন্ত)`,
      curLbl: "আজ",
      prevLbl: `গত ${wd}`,
      vs: `গত ${wd.replace("বার", "")}. এই সময়`,
    };
  }
  if (range === "month") {
    const from = today.slice(0, 8) + "01";
    const day = Number(today.slice(8, 10));
    const pFrom = addDays(from, -1).slice(0, 8) + "01";
    const pLast = addDays(from, -1);
    const pTo = Number(pLast.slice(8, 10)) < day ? pLast : pFrom.slice(0, 8) + String(day).padStart(2, "0");
    const m = MONTHS_FULL[Number(today.slice(5, 7)) - 1];
    const pm = MONTHS_FULL[Number(pFrom.slice(5, 7)) - 1];
    return {
      from,
      to: today,
      pFrom,
      pTo,
      timeCap: null,
      label: `${m} ${bnNum(today.slice(0, 4))} (${bnNum("01")} – ${bnNum(today.slice(8, 10))}) · তুলনা: ${pm}ের একই দিনগুলো`,
      curLbl: m,
      prevLbl: `${pm}ের একই দিনগুলো`,
      vs: "আগের তুলনায়",
    };
  }
  const n = range === "7d" ? 7 : 30;
  const from = addDays(today, -(n - 1));
  return {
    from,
    to: today,
    pFrom: addDays(from, -n),
    pTo: addDays(from, -1),
    timeCap: null,
    label: `${dmyFull(from)} – ${dmyFull(today)} · তুলনা: আগের ${bnNum(n)} দিন`,
    curLbl: `শেষ ${bnNum(n)} দিন`,
    prevLbl: `আগের ${bnNum(n)} দিন`,
    vs: "আগের তুলনায়",
  };
}

const inList = (ids: number[]) => sql.join(ids.length ? ids.map((i) => sql`${i}`) : [sql`-1`], sql`, `);

function salesWhere(from: string, to: string, wh: number[], cap: string | null, createdBy?: number): SQL {
  return sql`s.status = 'posted' and s.doc_date between ${from} and ${to} and s.warehouse_id in (${inList(wh)})
    ${cap ? sql`and (s.created_at at time zone 'Asia/Dhaka')::time <= ${cap}::time` : sql``}
    ${createdBy ? sql`and s.created_by = ${createdBy}` : sql``}`;
}

type Kpi = { n: number; sales: number; credit: number; cost: number; returns: number };

async function kpi(from: string, to: string, wh: number[], cap: string | null, createdBy?: number): Promise<Kpi> {
  const [a, r] = await Promise.all([
    db.execute(sql`
      select count(*)::int as n, coalesce(sum(s.total), 0)::float as sales, coalesce(sum(s.total - s.paid), 0)::float as credit,
             coalesce(sum((select sum(sl.qty * sl.unit_cost) from sale_lines sl where sl.sale_id = s.id)), 0)::float as cost
      from sales s where ${salesWhere(from, to, wh, cap, createdBy)}`),
    db.execute(sql`
      select coalesce(sum(r.total), 0)::float as v,
             coalesce(sum((select sum(rl.qty * sl.unit_cost) from sale_return_lines rl join sale_lines sl on sl.id = rl.sale_line_id where rl.return_id = r.id)), 0)::float as cost
      from sale_returns r join sales s on s.id = r.sale_id
      where r.doc_date between ${from} and ${to} and r.warehouse_id in (${inList(wh)})
        ${cap ? sql`and (r.created_at at time zone 'Asia/Dhaka')::time <= ${cap}::time` : sql``}
        ${createdBy ? sql`and r.created_by = ${createdBy}` : sql``}`),
  ]);
  const x = a.rows[0] as { n: number; sales: number; credit: number; cost: number };
  // ফেরত আসা বইয়ের ক্রয়মূল্য খরচ থেকে বাদ (টাকা ফেরত গেছে, বইও ফিরেছে)
  const y = r.rows[0] as { v: number; cost: number };
  return { n: Number(x.n), sales: Number(x.sales), credit: Number(x.credit), cost: Number(x.cost) - Number(y.cost), returns: Number(y.v) };
}

export const HOURS = Array.from({ length: 14 }, (_, i) => i + 9); // সকাল ৯টা – রাত ১০টা
const hourLbl = (h: number) => `${h > 12 ? h - 12 : h}${h < 12 ? "am" : "pm"}`;

export type DashData = Awaited<ReturnType<typeof loadDashboard>>;

export async function loadDashboard(opts: { range: Range; wh: number[]; /** বন্ধ মেলা/শাখা: বিক্রির হিসাবে ধরা হয়, স্টক সতর্কতায় নয় */ closed: number[]; allWh: { id: number; name: string }[]; userId: number; finance: boolean }) {
  const { range, finance } = opts;
  const open = opts.wh;
  const wh = [...open, ...opts.closed];
  const now = nowDhaka();
  const P = period(range, now.date, now.time);

  /* ── KPI ── */
  const [cur, prev, mine, mineP] = await Promise.all([
    kpi(P.from, P.to, wh, null),
    kpi(P.pFrom, P.pTo, wh, P.timeCap),
    kpi(P.from, P.to, wh, null, opts.userId),
    kpi(P.pFrom, P.pTo, wh, P.timeCap, opts.userId),
  ]);

  /* ── বিক্রির ধারা ── */
  let labels: string[];
  let curSeries: (number | null)[];
  let prevSeries: number[];
  if (range === "today") {
    const q = (d: string) =>
      db.execute(sql`
        select least(greatest(extract(hour from s.created_at at time zone 'Asia/Dhaka')::int, 9), 22) as h, sum(s.total)::float as v
        from sales s where ${salesWhere(d, d, wh, null)} group by 1`);
    const [a, b] = await Promise.all([q(P.from), q(P.pFrom)]);
    const ma = new Map((a.rows as { h: number; v: number }[]).map((r) => [Number(r.h), Number(r.v)]));
    const mb = new Map((b.rows as { h: number; v: number }[]).map((r) => [Number(r.h), Number(r.v)]));
    labels = HOURS.map(hourLbl);
    curSeries = HOURS.map((h) => (h <= Math.max(now.hour, 9) ? (ma.get(h) ?? 0) : null));
    prevSeries = HOURS.map((h) => mb.get(h) ?? 0);
  } else {
    const q = (f: string, t: string) =>
      db.execute(sql`select s.doc_date::text as d, sum(s.total)::float as v from sales s where ${salesWhere(f, t, wh, null)} group by 1`);
    const [a, b] = await Promise.all([q(P.from, P.to), q(P.pFrom, P.pTo)]);
    const ma = new Map((a.rows as { d: string; v: number }[]).map((r) => [r.d, Number(r.v)]));
    const mb = new Map((b.rows as { d: string; v: number }[]).map((r) => [r.d, Number(r.v)]));
    labels = [];
    curSeries = [];
    prevSeries = [];
    for (let d = P.from, i = 0; d <= P.to; d = addDays(d, 1), i++) {
      labels.push(dmy(d));
      curSeries.push(ma.get(d) ?? 0);
      prevSeries.push(mb.get(addDays(P.pFrom, i)) ?? 0);
    }
  }

  /* ── পেমেন্ট মাধ্যম ── */
  const payRes = await db.execute(sql`
    select x.m, coalesce(sum(x.a), 0)::float as paid, 0::float as due
    from sales s cross join lateral ${PARTS} where ${salesWhere(P.from, P.to, wh, null)} group by 1
    union all
    select '', 0, coalesce(sum(s.total - s.paid), 0)::float from sales s where ${salesWhere(P.from, P.to, wh, null)}`);
  // মাধ্যমের নাম Account list থেকে (নতুন খাত যোগ করলে এখানেও আসে)
  const methods = await payMethods("bn");
  const PAY: Record<string, string> = Object.fromEntries(methods.map((m) => [m.v, m.label]));
  const payRows = payRes.rows as { m: string; paid: number; due: number }[];
  const pays: [string, number][] = payRows
    .map((r) => [PAY[r.m] ?? r.m, Number(r.paid)] as [string, number])
    .filter((p) => p[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  const totalDue = payRows.reduce((a, r) => a + Number(r.due), 0);
  if (totalDue > 0.004) pays.push(["বাকি", totalDue]);

  // আজকের নগদ: নগদ বিক্রি − নগদ ফেরত
  let cashToday: number | null = null;
  if (range === "today") {
    const c = await db.execute(sql`
      select coalesce((select sum(x.a) from sales s cross join lateral ${PARTS} where ${salesWhere(P.from, P.to, wh, null)} and x.m = 'cash'), 0)::float
           - coalesce((select sum(r.refunded) from sale_returns r join sales s on s.id = r.sale_id
                       where r.doc_date = ${P.from} and r.warehouse_id in (${inList(wh)}) and s.payment_method = 'cash'), 0)::float as v`);
    cashToday = Number((c.rows[0] as { v: number }).v);
  }

  /* ── ব্যস্ত সময় (গত ৪ সপ্তাহ, শনি থেকে শুক্র × ঘণ্টা, গড়) ── */
  const heatRes = await db.execute(sql`
    select ((extract(dow from s.created_at at time zone 'Asia/Dhaka')::int + 1) % 7) as d,
           least(greatest(extract(hour from s.created_at at time zone 'Asia/Dhaka')::int, 9), 22) as h,
           sum(s.total)::float / 4 as v
    from sales s
    where s.status = 'posted' and s.warehouse_id in (${inList(wh)}) and s.doc_date > ${addDays(now.date, -28)} and s.doc_date <= ${now.date}
    group by 1, 2`);
  const heat = Array.from({ length: 7 }, () => HOURS.map(() => 0));
  for (const r of heatRes.rows as { d: number; h: number; v: number }[]) heat[Number(r.d)][HOURS.indexOf(Number(r.h))] = Number(r.v);

  /* ── সেরা বই, প্রকাশনী, শাখা ── */
  const lineBase = sql`from sale_lines sl join sales s on s.id = sl.sale_id join items i on i.id = sl.item_id
    left join publications p on p.id = i.publication_id where i.sku <> 'PRINT-JOB' and ${salesWhere(P.from, P.to, wh, null)}`;
  const [topRes, pubRes, brRes] = await Promise.all([
    db.execute(sql`select i.id, i.name, coalesce(p.name, '') as pub, sum(sl.qty)::float as q, sum(sl.line_total)::float as amt ${lineBase}
      group by i.id, i.name, p.name order by amt desc limit 8`),
    finance ? db.execute(sql`select coalesce(p.name, '—') as name, sum(sl.line_total)::float as v ${lineBase} group by p.name order by v desc limit 6`) : null,
    finance
      ? db.execute(sql`select w.name, sum(s.total)::float as v from sales s join warehouses w on w.id = s.warehouse_id
          where ${salesWhere(P.from, P.to, wh, null)} group by w.name order by v desc`)
      : null,
  ]);
  const top = (topRes.rows as { id: number; name: string; pub: string; q: number; amt: number }[]).map((r) => ({ ...r, q: Number(r.q), amt: Number(r.amt) }));
  const pubs = pubRes ? (pubRes.rows as { name: string; v: number }[]).map((r) => [r.name, Number(r.v)] as [string, number]) : [];
  const branches = brRes ? (brRes.rows as { name: string; v: number }[]).map((r) => [r.name, Number(r.v)] as [string, number]) : [];

  /* ── স্টক সতর্কতা ── */
  const oneWh = open.length === 1 ? open[0] : null;
  const lowRes = await db.execute(sql`
    select i.id, i.name, coalesce(s.qty, 0)::float as qty, coalesce(r.level, i.reorder_level) as lvl
    from items i
    left join (select item_id, sum(qty) as qty from stock_movements where warehouse_id in (${inList(open)}) group by item_id) s on s.item_id = i.id
    left join item_reorder_levels r on r.item_id = i.id and r.warehouse_id = ${oneWh}
    where i.active and not i.is_package and i.item_type = 'product'
      and coalesce(r.level, i.reorder_level) > 0 and coalesce(s.qty, 0) <= coalesce(r.level, i.reorder_level)
    order by coalesce(s.qty, 0), i.name limit 8`);
  const low = (lowRes.rows as { id: number; name: string; qty: number; lvl: number }[]).map((r) => ({ ...r, qty: Number(r.qty), lvl: Number(r.lvl) }));

  /* ── সাম্প্রতিক ইনভয়েস ── */
  const recRes = await db.execute(sql`
    select s.id, s.legacy_no, to_char(s.created_at at time zone 'Asia/Dhaka', 'HH12:MI am') as t, s.doc_date::text as d,
           coalesce(c.name, 'নগদ কাস্টমার') as customer, w.name as branch, s.total::float, s.paid::float, s.payment_method as m,
           (select count(*) from sale_lines sl where sl.sale_id = s.id)::int as items,
           exists (select 1 from sale_returns r where r.sale_id = s.id) as returned
    from sales s join warehouses w on w.id = s.warehouse_id left join customers c on c.id = s.customer_id
    where s.status = 'posted' and s.warehouse_id in (${inList(wh)})
    order by s.created_at desc limit 8`);
  const recent = (recRes.rows as { id: number; legacy_no: string | null; t: string; d: string; customer: string; branch: string; total: number; paid: number; m: string; items: number; returned: boolean }[]).map(
    (r) => ({
      ...r,
      total: Number(r.total),
      paid: Number(r.paid),
      method: PAY[r.m] ?? r.m,
      status: r.returned ? "return" : Number(r.paid) >= Number(r.total) - 0.004 ? "paid" : Number(r.paid) > 0 ? "partial" : "due",
    }),
  );

  /* ── মাসিক টার্গেট ── */
  const month = now.date.slice(0, 8) + "01";
  const [tg, mon] = await Promise.all([
    db.execute(sql`select amount::float as v from sales_targets where month = ${month} and warehouse_id is not distinct from ${oneWh}`),
    kpi(month, now.date, oneWh ? open : wh, null),
  ]);
  const daysIn = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const target = {
    amount: tg.rows[0] ? Number((tg.rows[0] as { v: number }).v) : null,
    done: mon.sales - mon.returns,
    dayNo: Number(now.date.slice(8, 10)),
    daysIn,
    monthName: MONTHS_FULL[Number(month.slice(5, 7)) - 1],
    month,
    warehouseId: oneWh,
  };

  /* ── টাকার হিসাব (শুধু যাদের রিপোর্ট দেখার অনুমতি আছে) ── */
  let fin = null;
  if (finance) {
    const pq = (f: string, t: string) =>
      db.execute(sql`select coalesce(sum(total), 0)::float as v from purchases where status = 'posted' and doc_date between ${f} and ${t} and warehouse_id in (${inList(wh)})`);
    const eq = (f: string, t: string) =>
      db.execute(sql`
        select coalesce(a.name_bn, a.name) as name, sum(l.debit - l.credit)::float as v
        from journal_lines l join journal_entries e on e.id = l.entry_id join accounts a on a.id = l.account_id
        where a.type = 'expense' and coalesce(a.sys_key, '') not in ('cogs', 'purchase_adjust')
          and e.doc_date between ${f} and ${t}
        group by 1 having round(sum(l.debit - l.credit), 2) <> 0 order by v desc`);
    const [pc, pp, ec, ep, recv, pay] = await Promise.all([pq(P.from, P.to), pq(P.pFrom, P.pTo), eq(P.from, P.to), eq(P.pFrom, P.pTo), partyDues("customer", now.date), partyDues("supplier", now.date)]);
    const expenses = (ec.rows as { name: string; v: number }[]).map((r) => [r.name, Number(r.v)] as [string, number]);
    const old = addDays(now.date, -30);
    const days = (d: string) => Math.round((Date.parse(now.date) - Date.parse(d)) / 86400000);
    fin = {
      purchase: Number((pc.rows[0] as { v: number }).v),
      purchaseP: Number((pp.rows[0] as { v: number }).v),
      expenses,
      expense: expenses.reduce((a, e) => a + e[1], 0),
      expenseP: (ep.rows as { v: number }[]).reduce((a, r) => a + Number(r.v), 0),
      payTotal: pay.filter((p) => p.balance > 0).reduce((a, p) => a + p.balance, 0),
      payCount: pay.filter((p) => p.balance > 0).length,
      payables: pay
        .filter((p) => p.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 4)
        .map((p) => ({ id: p.id, name: p.name, v: p.balance, when: `${bnNum(days(p.last_date))} দিন আগে লেনদেন`, late: false })),
      recTotal: recv.filter((p) => p.balance > 0).reduce((a, p) => a + p.balance, 0),
      recOld: recv.filter((p) => p.balance > 0 && p.last_date < old).reduce((a, p) => a + p.balance, 0),
      receivables: recv
        .filter((p) => p.balance > 0)
        .slice(0, 4)
        .map((p) => ({ id: p.id, name: p.name, v: p.balance, when: `${bnNum(days(p.last_date))} দিন`, late: p.last_date < old })),
    };
  }

  return {
    P,
    now,
    cur,
    prev,
    mine,
    mineP,
    labels,
    curSeries,
    prevSeries,
    pays,
    cashToday,
    heat,
    top,
    pubs,
    branches,
    low,
    recent,
    target,
    fin,
  };
}
