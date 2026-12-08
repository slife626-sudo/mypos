import Link from "next/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, docNo, fmtDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";

export const metadata = { title: "Warehouse receive" };

const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

type Row = {
  id: number;
  doc_date: string;
  received_date: string | null;
  status: string;
  note: string | null;
  receive_note: string | null;
  from_name: string;
  to_name: string;
  by: string | null;
  rby: string | null;
  titles: number;
  qty: string;
  rqty: string | null;
  mrp: string;
};

/**
 * ট্রান্সফার গ্রহণ (Warehouse Receive)
 *  tab=in   → আমার ওয়্যারহাউসে আসছে, গ্রহণের অপেক্ষায় (ডিফল্ট)
 *  tab=out  → আমি পাঠিয়েছি, এখনো পথে
 *  tab=done → সম্প্রতি গৃহীত (৬০ দিন)
 */
export default async function ReceiveList({ searchParams }: { searchParams: Promise<{ tab?: string; wh?: string }> }) {
  const user = await requireUser();
  if (!user.perms.has("transfers.receive") && !user.perms.has("transfers.manage")) redirect("/dashboard?denied=1");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const tab = sp.tab === "out" || sp.tab === "done" ? sp.tab : "in";
  const myWh = await allowedWarehouses(user);
  const wh = myWh.some((w) => w.id === Number(sp.wh)) ? Number(sp.wh) : 0;
  const ids = wh ? [wh] : myWh.map((w) => w.id);
  const today = todayDhaka();
  const inList = ids.length ? sql.join(ids.map((x) => sql`${x}`), sql`, `) : sql`null`;

  const cond =
    tab === "in"
      ? sql`t.status = 'pending' and t.to_warehouse_id in (${inList})`
      : tab === "out"
        ? sql`t.status = 'pending' and t.from_warehouse_id in (${inList})`
        : sql`t.status = 'received' and t.to_warehouse_id in (${inList}) and t.received_date >= (current_date - 60)`;

  const [res, cnt] = await Promise.all([
    db.execute(sql`
      select t.id, t.doc_date::text as doc_date, t.received_date::text as received_date, t.status, t.note, t.receive_note,
             fw.name as from_name, tw.name as to_name, u.full_name as by, ru.full_name as rby,
             coalesce(a.titles, 0)::int as titles, coalesce(a.qty, 0)::text as qty, a.rqty::text as rqty, coalesce(a.mrp, 0)::text as mrp
      from transfers t
      join warehouses fw on fw.id = t.from_warehouse_id
      join warehouses tw on tw.id = t.to_warehouse_id
      left join users u on u.id = t.created_by
      left join users ru on ru.id = t.received_by
      left join lateral (select count(distinct l.item_id) as titles, sum(l.qty) as qty, sum(l.received_qty) as rqty, sum(l.qty * l.sale_price) as mrp
                         from transfer_lines l where l.transfer_id = t.id) a on true
      where ${cond}
      order by ${tab === "done" ? sql`t.received_date desc, t.id desc` : sql`t.doc_date asc, t.id asc`}
      limit 500`),
    db.execute(sql`
      select count(*) filter (where t.to_warehouse_id in (${inList}))::int as inc,
             count(*) filter (where t.from_warehouse_id in (${inList}))::int as outg
      from transfers t where t.status = 'pending'`),
  ]);
  const rows = (res.rows as Row[]).map((r) => ({ ...r, id: Number(r.id), q: Number(r.qty), rq: r.rqty === null ? null : Number(r.rqty), m: Number(r.mrp) }));
  const c = (cnt.rows[0] ?? { inc: 0, outg: 0 }) as { inc: number; outg: number };
  const canReceive = user.perms.has("transfers.receive") || user.perms.has("transfers.manage");
  const totQty = rows.reduce((a, r) => a + r.q, 0);
  const totMrp = rows.reduce((a, r) => a + r.m, 0);

  const href = (o: { tab?: string; wh?: number }) => {
    const p = new URLSearchParams();
    const t = o.tab ?? tab;
    const w = o.wh ?? wh;
    if (t !== "in") p.set("tab", t);
    if (w) p.set("wh", String(w));
    const s = p.toString();
    return `/transfers/receive${s ? `?${s}` : ""}`;
  };
  const tabs: [string, string, number | null][] = [
    ["in", bn ? "⏳ গ্রহণের অপেক্ষায়" : "⏳ Awaiting receipt", c.inc],
    ["out", bn ? "🚚 পাঠানো — পথে আছে" : "🚚 Sent — in transit", c.outg],
    ["done", bn ? "✓ গৃহীত (৬০ দিন)" : "✓ Received (60 days)", null],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold">{bn ? "ট্রান্সফার গ্রহণ (Warehouse Receive)" : "Warehouse receive"}</h1>
          <p className="text-xs text-gray-500">
            {bn ? "অন্য ওয়্যারহাউস থেকে পাঠানো মাল বুঝে নিয়ে স্টকে তুলুন" : "Check incoming goods from other warehouses and add them to stock"}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {myWh.length > 1 && (
            <div className="flex flex-wrap gap-1 text-xs">
              <Link href={href({ wh: 0 })} className={`rounded-full border px-2.5 py-1 ${!wh ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600"}`}>
                {bn ? "সব ওয়্যারহাউস" : "All warehouses"}
              </Link>
              {myWh.map((w) => (
                <Link key={w.id} href={href({ wh: w.id })} className={`rounded-full border px-2.5 py-1 ${wh === w.id ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600"}`}>
                  {w.name}
                </Link>
              ))}
            </div>
          )}
          {user.perms.has("transfers.manage") && (
            <Link href="/transfers" className="btn-outline">
              {bn ? "সব ট্রান্সফার" : "All transfers"}
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-gray-200">
        {tabs.map(([k, l, n]) => (
          <Link
            key={k}
            href={href({ tab: k })}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm ${tab === k ? "border-blue-600 font-semibold text-blue-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
          >
            {l}
            {n !== null && n > 0 && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${k === "in" ? "bg-red-600 text-white" : "bg-gray-200 text-gray-700"}`}>{n}</span>
            )}
          </Link>
        ))}
      </div>

      {rows.length > 0 && tab !== "done" && (
        <div className="grid grid-cols-3 gap-2">
          <Kpi k={bn ? "ট্রান্সফার" : "Transfers"} v={fq(rows.length)} color="#d97706" />
          <Kpi k={bn ? "পথে থাকা পরিমাণ" : "Qty in transit"} v={fq(totQty)} color="#0891b2" />
          <Kpi k={bn ? "মুদ্রিত মূল্যে" : "Value at MRP"} v={`৳ ${fmt(totMrp)}`} color="#16a34a" />
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <tr className="[&_th]:px-3 [&_th]:py-2.5">
              <th>{bn ? "পাঠানোর তারিখ" : "Sent on"}</th>
              <th>{bn ? "চালান নং" : "Transfer no"}</th>
              <th>{bn ? "যেখান থেকে → যেখানে" : "From → To"}</th>
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "টাইটেল" : "Titles"}</th>
              <th className="text-right">{tab === "done" ? (bn ? "পাঠানো / পাওয়া" : "Sent / got") : bn ? "পরিমাণ" : "Qty"}</th>
              <th>{tab === "done" ? (bn ? "গ্রহণ" : "Received") : bn ? "অবস্থা" : "Status"}</th>
              <th className="text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-12 text-center text-gray-500">
                  {tab === "in"
                    ? bn
                      ? "🎉 গ্রহণের অপেক্ষায় কোনো ট্রান্সফার নেই"
                      : "🎉 Nothing waiting to be received"
                    : tab === "out"
                      ? bn
                        ? "পথে থাকা কোনো ট্রান্সফার নেই"
                        : "Nothing in transit"
                      : bn
                        ? "গত ৬০ দিনে কিছু গ্রহণ করা হয়নি"
                        : "Nothing received in the last 60 days"}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const age = daysBetween(r.doc_date, today);
              const short = r.rq !== null && r.rq < r.q - 1e-9;
              return (
                <tr key={r.id} className="hover:bg-blue-50/40">
                  <td className="whitespace-nowrap">{fmtDate(r.doc_date, lang)}</td>
                  <td className="whitespace-nowrap">
                    <Link href={`/transfers/${r.id}`} className="font-mono font-semibold text-brand hover:underline">
                      {docNo("T", r.id)}
                    </Link>
                    {r.by && <div className="text-[11px] text-gray-400">{r.by}</div>}
                  </td>
                  <td>
                    <span className="rounded-md bg-gray-100 px-2 py-0.5">{r.from_name}</span>
                    <span className="mx-1 text-gray-400">→</span>
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-blue-800">{r.to_name}</span>
                  </td>
                  <td className="max-w-[240px]">
                    <div className="truncate text-gray-700" title={r.note ?? ""}>
                      {r.note || <span className="text-gray-300">—</span>}
                    </div>
                    {tab === "done" && r.receive_note && <div className="truncate text-[11px] text-gray-500">↳ {r.receive_note}</div>}
                  </td>
                  <td className="text-right tabular-nums">{r.titles}</td>
                  <td className="text-right font-semibold tabular-nums">
                    {tab === "done" ? (
                      <span className={short ? "text-amber-700" : ""}>
                        {fq(r.q)} / {fq(r.rq ?? 0)}
                      </span>
                    ) : (
                      fq(r.q)
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {tab === "done" ? (
                      <div>
                        <div>{fmtDate(r.received_date, lang)}</div>
                        <div className="text-[11px] text-gray-500">
                          {r.rby ?? ""}
                          {short ? (bn ? " · ঘাটতি আছে" : " · short") : ""}
                        </div>
                      </div>
                    ) : (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${age >= 3 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                        ⏳ {age <= 0 ? (bn ? "আজ পাঠানো" : "sent today") : bn ? `${age} দিন ধরে পথে` : `${age} day(s) in transit`}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-center">
                    {tab === "in" && canReceive ? (
                      <Link href={`/transfers/${r.id}/receive`} className="btn-primary px-3 py-1 text-xs">
                        {bn ? "গ্রহণ করুন" : "Receive"}
                      </Link>
                    ) : (
                      <Link href={`/transfers/${r.id}`} className="rounded px-1.5 py-0.5 hover:bg-gray-100" title={bn ? "দেখুন" : "View"}>
                        👁
                      </Link>
                    )}
                    <a href={`/print/transfer/${r.id}?size=a4`} target="_blank" rel="noreferrer" className="ml-1 rounded px-1.5 py-0.5 hover:bg-gray-100" title={bn ? "চালান" : "Challan"}>
                      🖨
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Kpi({ k, v, color }: { k: string; v: string; color: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className="text-lg leading-tight font-bold tabular-nums">{v}</div>
    </div>
  );
}
