import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { likeEscape } from "@/lib/crud";
import { allowedWarehouses } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { NoWarehouse } from "@/components/NoWarehouse";

export const metadata = { title: "Inventory" };
const PAGE = 100;

type Row = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  sale_price: string;
  purchase_price: string;
  pub: string | null;
  author: string | null;
  codes: string | null;
  wh_id: number | null;
  wh: string | null;
  init: string;
  inq: string;
  outq: string;
  qty: string;
  reorder_level: number;
};

export default async function Inventory({ searchParams }: { searchParams: Promise<{ wh?: string; q?: string; low?: string; status?: string; page?: string }> }) {
  const user = await requirePerm("inventory.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const whs = await allowedWarehouses(user);
  if (!whs.length) return <NoWarehouse lang={lang} />;
  const whParam = Number(sp.wh);
  const selected = whs.some((w) => w.id === whParam) ? [whParam] : whs.map((w) => w.id);
  const q = (sp.q ?? "").trim().slice(0, 100);
  // অবস্থা ফিল্টার: low = কম স্টক (স্টক আউটসহ), out = স্টক আউট, ok = ঠিক আছে
  const status = sp.status === "out" || sp.status === "ok" || sp.status === "low" ? sp.status : sp.low === "1" ? "low" : "";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const whList = sql.join(selected.map((id) => sql`${id}`), sql`, `);
  const like = `%${likeEscape(q)}%`;
  const search = q
    ? sql`and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q} or i.isbn = ${q}
          or p.name ilike ${like} or p.name_bn ilike ${like} or au.name ilike ${like} or au.name_bn ilike ${like}
          or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = ${q}))`
    : sql``;
  const itemFilter = sql`i.active and not i.is_package and i.item_type = 'product' ${search}`;

  // আইটেম × ওয়্যারহাউস: প্রারম্ভিক (ওপেনিং স্টক), এসেছে, গেছে, বর্তমান স্টক
  const baseSql = sql`
    with mv as (
      select m.item_id, m.warehouse_id,
             coalesce(sum(m.qty) filter (where a.kind = 'opening'), 0) as init,
             coalesce(sum(m.qty) filter (where m.qty > 0 and a.kind is distinct from 'opening'), 0) as inq,
             coalesce(-sum(m.qty) filter (where m.qty < 0 and a.kind is distinct from 'opening'), 0) as outq,
             sum(m.qty) as qty
      from stock_movements m
      left join stock_adjustments a on m.ref_type = 'adjust' and a.id = m.ref_id
      where m.warehouse_id in (${whList})
      group by m.item_id, m.warehouse_id
    )
    select i.id, i.sku, i.name, i.unit, i.sale_price, i.purchase_price,
           coalesce(p.name_bn, p.name) as pub, coalesce(au.name_bn, au.name) as author,
           nullif(concat_ws(', ', nullif(i.barcode, ''),
             (select string_agg(v.barcode, ', ' order by v.id) from item_variants v where v.item_id = i.id and v.barcode is distinct from i.barcode)), '') as codes,
           mv.warehouse_id as wh_id, w.name as wh,
           coalesce(mv.init, 0)::text as init, coalesce(mv.inq, 0)::text as inq, coalesce(mv.outq, 0)::text as outq, coalesce(mv.qty, 0)::text as qty,
           coalesce(r.level, i.reorder_level) as reorder_level
    from items i
    left join mv on mv.item_id = i.id
    left join warehouses w on w.id = mv.warehouse_id
    left join publications p on p.id = i.publication_id
    left join authors au on au.id = i.author_id
    left join item_reorder_levels r on r.item_id = i.id and r.warehouse_id = mv.warehouse_id
    where ${itemFilter}`;
  // অবস্থা: স্টক আউট (০ বা কম), লো স্টক (রিঅর্ডার লেভেল বা কম), স্টক আছে
  const statusCond =
    status === "low"
      ? sql`and b.qty::numeric > 0 and b.reorder_level > 0 and b.qty::numeric <= b.reorder_level`
      : status === "out"
        ? sql`and b.qty::numeric <= 0`
        : status === "ok"
          ? sql`and b.qty::numeric > 0 and b.qty::numeric > b.reorder_level`
          : sql``;
  const rowsSql = sql`select * from (${baseSql}) b where true ${statusCond}`;

  const [rowsRes, sumRes] = await Promise.all([
    db.execute(sql`${rowsSql} order by name, wh limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`
      select count(distinct x.id)::int as n,
             coalesce(sum(greatest(x.qty::numeric, 0) * x.purchase_price), 0)::text as cost_value,
             coalesce(sum(greatest(x.qty::numeric, 0) * x.sale_price), 0)::text as sale_value,
             count(*) filter (where x.qty::numeric < 0)::int as negative,
             coalesce(sum(greatest(x.qty::numeric, 0)), 0)::text as total_qty,
             count(*) filter (where x.qty::numeric <= 0)::int as out_n,
             count(*) filter (where x.qty::numeric > 0 and x.reorder_level > 0 and x.qty::numeric <= x.reorder_level)::int as low_n
      from (${baseSql}) x`),
  ]);
  const rows = rowsRes.rows as Row[];
  const sum = sumRes.rows[0] as { n: number; cost_value: string; sale_value: string; negative: number; total_qty: string; out_n: number; low_n: number };
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);

  const params = (p: number) =>
    `/inventory?${new URLSearchParams({ ...(sp.wh ? { wh: sp.wh } : {}), ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  const stHref = (st: string) => `/inventory?${new URLSearchParams({ ...(sp.wh ? { wh: sp.wh } : {}), ...(q ? { q } : {}), ...(st && st !== status ? { status: st } : {}) })}`;
  const n0 = (v: string) => (Number(v) ? prettyQty(v) : "");

  const transitRes = await db.execute(sql`
    select count(distinct t.id)::int as n, coalesce(sum(l.qty), 0)::text as q, coalesce(sum(l.qty * l.unit_cost), 0)::text as cost
    from transfers t join transfer_lines l on l.transfer_id = t.id
    where t.status = 'pending'`);
  const transit = transitRes.rows[0] as { n: number; q: string; cost: string };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">
          {status === "low" ? (bn ? "লো স্টক / রিঅর্ডার" : "Low stock / reorder") : status === "out" ? (bn ? "স্টক আউট" : "Out of stock") : bn ? "স্টক" : "Stock"}
        </h1>
        <form className="ml-auto flex flex-wrap items-center gap-2" action="/inventory">
          <select name="wh" defaultValue={selected.length === 1 ? String(selected[0]) : ""} className="input w-48">
            <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
            {whs.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <input name="q" defaultValue={q} placeholder={bn ? "বই / কোড / বারকোড / লেখক / প্রকাশনী" : "Title / code / barcode / author / publisher"} className="input w-72" />
          <select name="status" defaultValue={status} className="input w-36">
            <option value="">{bn ? "সব অবস্থা" : "All statuses"}</option>
            <option value="ok">{bn ? "স্টক আছে" : "In stock"}</option>
            <option value="low">{bn ? "লো স্টক" : "Low stock"}</option>
            <option value="out">{bn ? "স্টক আউট" : "Out of stock"}</option>
          </select>
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={bn ? "আইটেম" : "Items"} value={String(sum.n)} />
        <Stat label={bn ? "মোট স্টক (কপি)" : "Total stock (pcs)"} value={prettyQty(sum.total_qty)} />
        <Stat label={bn ? "লো স্টক" : "Low stock"} value={String(sum.low_n)} tone="amber" href={stHref("low")} active={status === "low"} />
        <Stat label={bn ? "স্টক আউট" : "Out of stock"} value={String(sum.out_n)} tone="red" href={stHref("out")} active={status === "out"} />
        <Stat label={bn ? "স্টকের মূল্য (ক্রয়মূল্যে)" : "Stock value (cost)"} value={money(sum.cost_value, lang)} />
        <Stat label={bn ? "স্টকের মূল্য (মুদ্রিত মূল্যে)" : "Stock value (printed)"} value={money(sum.sale_value, lang)} />
      </div>

      {transit.n > 0 && (
        <Link href="/transfers?st=pending" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 hover:bg-amber-100">
          <span>⏳</span>
          <b>{bn ? `${transit.n}টি ট্রান্সফার পথে আছে` : `${transit.n} transfer(s) in transit`}</b>
          <span>
            · {prettyQty(transit.q)} {bn ? "কপি" : "pcs"} · {bn ? "ক্রয়মূল্যে" : "at cost"} {money(transit.cost, lang)}
          </span>
          <span className="text-xs text-amber-700">{bn ? "— গ্রহণ না হওয়া পর্যন্ত কোনো ওয়্যারহাউসের স্টকে ধরা নেই" : "— not counted in any warehouse until received"}</span>
          <span className="ml-auto text-xs underline">{bn ? "দেখুন →" : "View →"}</span>
        </Link>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "আইটেম কোড" : "Item code"}</th>
              <th>{bn ? "বইয়ের নাম" : "Title"}</th>
              <th>{bn ? "প্রকাশনী" : "Publisher"}</th>
              <th>{bn ? "লেখক" : "Author"}</th>
              <th className="text-right">{bn ? "মুদ্রিত মূল্য" : "Printed price"}</th>
              <th>{bn ? "SKU / বারকোড" : "SKU / barcode"}</th>
              <th className="text-right">{bn ? "প্রারম্ভিক" : "Init. qty"}</th>
              <th className="text-right">{bn ? "এসেছে" : "In"}</th>
              <th className="text-right">{bn ? "গেছে" : "Out"}</th>
              <th className="text-right">{bn ? "স্টক" : "Stock qty"}</th>
              <th className="text-right">{bn ? "রিঅর্ডার লেভেল" : "Reorder level"}</th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
              <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={13} className="py-8 text-center text-gray-500">{bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}</td>
              </tr>
            )}
            {list.map((r) => {
              const qty = Number(r.qty);
              const isOut = qty <= 0;
              const isLow = !isOut && r.reorder_level > 0 && qty <= r.reorder_level;
              const href = `/inventory/${r.id}${r.wh_id ? `?wh=${r.wh_id}` : selected.length === 1 ? `?wh=${selected[0]}` : ""}`;
              return (
                <tr key={`${r.id}-${r.wh_id ?? 0}`} className="hover:bg-blue-50/40">
                  <td className="font-mono text-xs whitespace-nowrap">
                    <Link href={href} className="text-brand hover:underline">{r.sku}</Link>
                  </td>
                  <td>
                    <Link href={href} className="font-medium hover:text-brand hover:underline">{r.name}</Link>
                  </td>
                  <td className="text-gray-600">{r.pub}</td>
                  <td className="text-gray-600">{r.author}</td>
                  <td className="text-right tabular-nums">{money(r.sale_price, lang)}</td>
                  <td className="max-w-[14rem] font-mono text-xs break-all text-gray-600">{r.codes}</td>
                  <td className="text-right text-gray-600 tabular-nums">{n0(r.init)}</td>
                  <td className="text-right text-green-700 tabular-nums">{n0(r.inq)}</td>
                  <td className="text-right text-red-700 tabular-nums">{n0(r.outq)}</td>
                  <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${isOut ? "text-red-700" : isLow ? "text-amber-700" : ""}`}>
                    {prettyQty(r.qty)}
                  </td>
                  <td className="text-right text-gray-500 tabular-nums">{r.reorder_level || ""}</td>
                  <td>
                    {isOut ? (
                      <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-red-700">{bn ? "স্টক আউট" : "Out"}</span>
                    ) : isLow ? (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-800">{bn ? "লো স্টক" : "Low"}</span>
                    ) : (
                      <span className="rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-green-700">{bn ? "স্টক আছে" : "In stock"}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-gray-600">{r.wh ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex justify-between">
        {page > 1 ? <Link className="btn-outline" href={params(page - 1)}>← {bn ? "আগের" : "Previous"}</Link> : <span />}
        {hasNext && <Link className="btn-outline" href={params(page + 1)}>{bn ? "পরের" : "Next"} →</Link>}
      </div>
    </div>
  );
}

function Stat({ label, value, tone, href, active }: { label: string; value: string; tone?: "red" | "amber"; href?: string; active?: boolean }) {
  const color = tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : "text-gray-900";
  const bar = tone === "red" ? "bg-red-500" : tone === "amber" ? "bg-amber-500" : "bg-brand";
  const cls = `relative block overflow-hidden rounded-lg border bg-white py-2 pr-3 pl-4 ${active ? "border-brand ring-2 ring-brand/20" : "border-gray-200"} ${href ? "hover:border-brand/60" : ""}`;
  const body = (
    <>
      <span className={`absolute inset-y-0 left-0 w-[3px] ${bar}`} />
      <div className="text-[.72rem] font-semibold text-gray-500">{label}</div>
      <div className={`text-lg leading-tight font-bold tabular-nums ${color}`}>{value}</div>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
