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

type Row = { id: number; sku: string; name: string; unit: string; reorder_level: number; purchase_price: string; sale_price: string; qty: string };

export default async function Inventory({ searchParams }: { searchParams: Promise<{ wh?: string; q?: string; low?: string; page?: string }> }) {
  const user = await requirePerm("inventory.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const whs = await allowedWarehouses(user);
  if (!whs.length) return <NoWarehouse lang={lang} />;
  const whParam = Number(sp.wh);
  const selected = whs.some((w) => w.id === whParam) ? [whParam] : whs.map((w) => w.id);
  const q = (sp.q ?? "").trim().slice(0, 100);
  const low = sp.low === "1";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const whList = sql.join(selected.map((id) => sql`${id}`), sql`, `);
  // একটা ওয়্যারহাউস বাছলে সেই ওয়্যারহাউসের নিজস্ব রিঅর্ডার লেভেল (না থাকলে Default)
  const oneWh = selected.length === 1 ? selected[0] : null;
  const like = `%${likeEscape(q)}%`;
  const filters = sql`i.active and not i.is_package and i.item_type = 'product'
      ${q ? sql`and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q} or i.isbn = ${q})` : sql``}
      ${low ? sql`and coalesce(r.level, i.reorder_level) > 0 and coalesce(s.qty, 0) <= coalesce(r.level, i.reorder_level)` : sql``}`;
  const base = sql`
    from items i
    left join (select item_id, sum(qty) as qty from stock_movements where warehouse_id in (${whList}) group by item_id) s
      on s.item_id = i.id
    left join item_reorder_levels r on r.item_id = i.id and r.warehouse_id = ${oneWh}
    where ${filters}`;

  const [rowsRes, sumRes] = await Promise.all([
    db.execute(sql`
      select i.id, i.sku, i.name, i.unit, coalesce(r.level, i.reorder_level) as reorder_level, i.purchase_price, i.sale_price, coalesce(s.qty, 0)::text as qty
      ${base}
      order by i.name
      limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`
      select count(*)::int as n,
             coalesce(sum(greatest(coalesce(s.qty, 0), 0) * i.purchase_price), 0)::text as cost_value,
             coalesce(sum(greatest(coalesce(s.qty, 0), 0) * i.sale_price), 0)::text as sale_value,
             count(*) filter (where coalesce(s.qty, 0) < 0)::int as negative
      ${base}`),
  ]);
  const rows = rowsRes.rows as Row[];
  const sum = sumRes.rows[0] as { n: number; cost_value: string; sale_value: string; negative: number };
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);

  const params = (p: number) =>
    `/inventory?${new URLSearchParams({ ...(sp.wh ? { wh: sp.wh } : {}), ...(q ? { q } : {}), ...(low ? { low: "1" } : {}), page: String(p) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">{low ? (bn ? "কম স্টক / রিঅর্ডার" : "Low stock / reorder") : bn ? "স্টক" : "Stock"}</h1>
        <form className="ml-auto flex flex-wrap items-center gap-2" action="/inventory">
          <select name="wh" defaultValue={selected.length === 1 ? String(selected[0]) : ""} className="input w-48">
            <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
            {whs.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <input name="q" defaultValue={q} placeholder={bn ? "নাম / SKU / বারকোড" : "Name / SKU / barcode"} className="input w-56" />
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="low" value="1" defaultChecked={low} className="h-4 w-4" />
            {bn ? "শুধু কম স্টক" : "Low only"}
          </label>
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat label={bn ? "আইটেম" : "Items"} value={String(sum.n)} />
        <Stat label={bn ? "স্টকের মূল্য (ক্রয়মূল্যে)" : "Stock value (cost)"} value={money(sum.cost_value, lang)} />
        <Stat label={bn ? "স্টকের মূল্য (বিক্রয়মূল্যে)" : "Stock value (sale)"} value={money(sum.sale_value, lang)} />
        <Stat label={bn ? "ঋণাত্মক স্টক" : "Negative stock"} value={String(sum.negative)} red={sum.negative > 0} />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>{bn ? "আইটেম" : "Item"}</th>
              <th className="text-right">{bn ? "স্টক" : "Stock"}</th>
              <th className="text-right">{bn ? "রিঅর্ডার লেভেল" : "Reorder at"}</th>
              <th className="text-right">{bn ? "ক্রয়মূল্য" : "Cost"}</th>
              <th className="text-right">{bn ? "মূল্য" : "Value"}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}</td>
              </tr>
            )}
            {list.map((r) => {
              const qty = Number(r.qty);
              const isLow = r.reorder_level > 0 && qty <= r.reorder_level;
              return (
                <tr key={r.id}>
                  <td className="font-mono text-xs text-gray-500">{r.sku}</td>
                  <td>
                    <Link href={`/inventory/${r.id}${selected.length === 1 ? `?wh=${selected[0]}` : ""}`} className="hover:text-brand hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className={`text-right font-medium tabular-nums ${qty < 0 ? "text-red-700" : isLow ? "text-amber-700" : ""}`}>
                    {prettyQty(r.qty)} {r.unit}
                  </td>
                  <td className="text-right text-gray-500 tabular-nums">{r.reorder_level}</td>
                  <td className="text-right tabular-nums">{money(r.purchase_price, lang)}</td>
                  <td className="text-right tabular-nums">{money(Math.max(qty, 0) * Number(r.purchase_price), lang)}</td>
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

function Stat({ label, value, red }: { label: string; value: string; red?: boolean }) {
  return (
    <div className="card py-3">
      <div className="text-xs font-semibold text-gray-500 uppercase">{label}</div>
      <div className={`mt-1 text-lg font-bold tabular-nums ${red ? "text-red-600" : ""}`}>{value}</div>
    </div>
  );
}
