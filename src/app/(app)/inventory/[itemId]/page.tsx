import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { items } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { allowedWarehouses, docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";

type Mv = { id: number; doc_date: string; ref_type: string; ref_id: number; qty: string; warehouse: string; balance: string; sale_id: number | null; purchase_id: number | null };

const TYPE: Record<string, { bn: string; en: string }> = {
  sale: { bn: "বিক্রয়", en: "Sale" },
  sale_return: { bn: "বিক্রয় ফেরত", en: "Sale return" },
  purchase: { bn: "ক্রয়", en: "Purchase" },
  purchase_return: { bn: "ক্রয় ফেরত", en: "Purchase return" },
  transfer: { bn: "ট্রান্সফার", en: "Transfer" },
  adjust: { bn: "সমন্বয়", en: "Adjustment" },
};

/** একটা আইটেমের স্টক লেজার — প্রতিটা আসা-যাওয়া আর চলমান ব্যালান্স */
export default async function ItemLedger({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ wh?: string }> }) {
  const user = await requirePerm("inventory.view");
  const itemId = Number((await params).itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [item] = await db.select().from(items).where(eq(items.id, itemId));
  if (!item) notFound();
  const whs = await allowedWarehouses(user);
  const whParam = Number(sp.wh);
  const selected = whs.some((w) => w.id === whParam) ? [whParam] : whs.map((w) => w.id);
  if (!selected.length) notFound();
  const whList = sql.join(selected.map((id) => sql`${id}`), sql`, `);

  const res = await db.execute(sql`
    select m.id, m.doc_date::text, m.ref_type, m.ref_id, m.qty::text, w.name as warehouse,
           (sum(m.qty) over (order by m.doc_date, m.id))::text as balance,
           sr.sale_id, pr.purchase_id
    from stock_movements m
    join warehouses w on w.id = m.warehouse_id
    left join sale_returns sr on m.ref_type = 'sale_return' and sr.id = m.ref_id
    left join purchase_returns pr on m.ref_type = 'purchase_return' and pr.id = m.ref_id
    where m.item_id = ${itemId} and m.warehouse_id in (${whList})
    order by m.doc_date desc, m.id desc
    limit 500`);
  const rows = res.rows as Mv[];

  const link = (m: Mv) => {
    switch (m.ref_type) {
      case "sale":
        return { href: `/sales/${m.ref_id}`, no: docNo("S", m.ref_id) };
      case "sale_return":
        return { href: `/sales/${m.sale_id}`, no: docNo("SR", m.ref_id) };
      case "purchase":
        return { href: `/purchases/${m.ref_id}`, no: docNo("P", m.ref_id) };
      case "purchase_return":
        return { href: `/purchases/${m.purchase_id}`, no: docNo("PR", m.ref_id) };
      case "transfer":
        return { href: `/transfers/${m.ref_id}`, no: docNo("T", m.ref_id) };
      default:
        return { href: `/inventory/adjustments/${m.ref_id}`, no: docNo("ADJ", m.ref_id) };
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-brand hover:underline">← {bn ? "স্টক" : "Stock"}</Link>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-bold">{item.name}</h1>
          <div className="font-mono text-sm text-gray-500">{item.sku}</div>
        </div>
        <form className="ml-auto flex gap-2" action={`/inventory/${itemId}`}>
          <select name="wh" defaultValue={selected.length === 1 ? String(selected[0]) : ""} className="input w-48">
            <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
            {whs.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "ধরন" : "Type"}</th>
              <th>{bn ? "ডকুমেন্ট" : "Document"}</th>
              <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
              <th className="text-right">{bn ? "এসেছে" : "In"}</th>
              <th className="text-right">{bn ? "গেছে" : "Out"}</th>
              <th className="text-right">{bn ? "ব্যালান্স" : "Balance"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">{bn ? "কোনো লেনদেন নেই" : "No movements"}</td>
              </tr>
            )}
            {rows.map((m) => {
              const q = Number(m.qty);
              const l = link(m);
              return (
                <tr key={m.id}>
                  <td>{fmtDate(m.doc_date, lang)}</td>
                  <td>{TYPE[m.ref_type]?.[lang] ?? m.ref_type}</td>
                  <td>
                    <Link href={l.href} className="text-brand hover:underline">{l.no}</Link>
                  </td>
                  <td className="text-gray-600">{m.warehouse}</td>
                  <td className="text-right text-green-700 tabular-nums">{q > 0 ? prettyQty(q) : ""}</td>
                  <td className="text-right text-red-700 tabular-nums">{q < 0 ? prettyQty(-q) : ""}</td>
                  <td className="text-right font-medium tabular-nums">{prettyQty(m.balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 500 && <p className="text-xs text-gray-500">{bn ? "সর্বশেষ ৫০০টি লেনদেন দেখানো হচ্ছে" : "Showing the latest 500 movements"}</p>}
    </div>
  );
}
