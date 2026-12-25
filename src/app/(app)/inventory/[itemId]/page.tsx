import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { authors, itemVariants, items, publications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { allowedWarehouses, docNo, fmtDate } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { PrintButton } from "@/components/PrintButton";
import { RowSearch } from "../../reports/ledger/RowSearch";

type Mv = {
  id: number;
  doc_date: string;
  ref_type: string;
  ref_id: number;
  qty: string;
  warehouse: string;
  balance: string;
  sale_id: number | null;
  purchase_id: number | null;
  legacy_no: string | null;
  adj_kind: string | null;
  party: string | null;
  barcode: string | null;
};

const TYPE: Record<string, { bn: string; en: string; tone: string }> = {
  sale: { bn: "বিক্রয়", en: "Sale", tone: "bg-[#e8f1fe] text-[#1a6fd8]" },
  sale_return: { bn: "বিক্রয় ফেরত", en: "Sale return", tone: "bg-[#fdf0e7] text-[#b4561b]" },
  purchase: { bn: "ক্রয়", en: "Purchase", tone: "bg-[#f1ecfe] text-[#6741d9]" },
  purchase_return: { bn: "ক্রয় ফেরত", en: "Purchase return", tone: "bg-[#fdf0e7] text-[#b4561b]" },
  production: { bn: "প্রোডাকশন", en: "Production", tone: "bg-[#fff1e6] text-[#b83c00]" },
  production_use: { bn: "প্রোডাকশনে খরচ", en: "Used in production", tone: "bg-[#fff1e6] text-[#b83c00]" },
  transfer: { bn: "ট্রান্সফার", en: "Transfer", tone: "bg-[#eceef1] text-[#4a5562]" },
  adjust: { bn: "স্টক সমন্বয়", en: "Adjustment", tone: "bg-[#eceef1] text-[#4a5562]" },
  opening: { bn: "প্রারম্ভিক স্টক", en: "Opening stock", tone: "bg-[#eef0ff] text-[#4f46e5]" },
};

/** একটা আইটেমের বিস্তারিত: বাঁয়ে বইয়ের তথ্য ও ওয়্যারহাউসভিত্তিক স্টক, ডানে প্রতিটা আসা-যাওয়া */
export default async function ItemLedger({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ wh?: string }> }) {
  const user = await requirePerm("inventory.view");
  const itemId = Number((await params).itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [row] = await db
    .select({ i: items, pub: publications.name, pubBn: publications.nameBn, author: authors.name, authorBn: authors.nameBn })
    .from(items)
    .leftJoin(publications, eq(publications.id, items.publicationId))
    .leftJoin(authors, eq(authors.id, items.authorId))
    .where(eq(items.id, itemId));
  if (!row) notFound();
  const item = row.i;
  const whs = await allowedWarehouses(user);
  const whParam = Number(sp.wh);
  const selected = whs.some((w) => w.id === whParam) ? [whParam] : whs.map((w) => w.id);
  if (!selected.length) notFound();
  const whList = sql.join(selected.map((id) => sql`${id}`), sql`, `);
  const allList = sql.join(whs.map((w) => sql`${w.id}`), sql`, `);

  const [res, variants, byWh, byBcRes] = await Promise.all([
    db.execute(sql`
      select m.id, m.doc_date::text, m.ref_type, m.ref_id, m.qty::text, w.name as warehouse, m.barcode,
             (sum(m.qty) over (order by m.doc_date, m.id))::text as balance,
             sr.sale_id, pr.purchase_id, s.legacy_no, a.kind as adj_kind,
             coalesce(c.name, su.name) as party
      from stock_movements m
      join warehouses w on w.id = m.warehouse_id
      left join sales s on m.ref_type = 'sale' and s.id = m.ref_id
      left join sale_returns sr on m.ref_type = 'sale_return' and sr.id = m.ref_id
      left join sales s2 on s2.id = sr.sale_id
      left join purchases p on m.ref_type = 'purchase' and p.id = m.ref_id
      left join purchase_returns pr on m.ref_type = 'purchase_return' and pr.id = m.ref_id
      left join purchases p2 on p2.id = pr.purchase_id
      left join stock_adjustments a on m.ref_type = 'adjust' and a.id = m.ref_id
      left join customers c on c.id = coalesce(s.customer_id, s2.customer_id)
      left join suppliers su on su.id = coalesce(p.supplier_id, p2.supplier_id)
      where m.item_id = ${itemId} and m.warehouse_id in (${whList})
      order by m.doc_date desc, m.id desc
      limit 1000`),
    db.select({ barcode: itemVariants.barcode, description: itemVariants.description, price: itemVariants.price }).from(itemVariants).where(eq(itemVariants.itemId, itemId)),
    db.execute(sql`
      select w.name, coalesce(sum(m.qty), 0)::text as qty
      from stock_movements m join warehouses w on w.id = m.warehouse_id
      where m.item_id = ${itemId} and m.warehouse_id in (${allList})
      group by w.name order by w.name`),
    // বারকোড ধরে স্টক (বাছাই করা ওয়্যারহাউসগুলোতে)
    db.execute(sql`
      select m.barcode, coalesce(sum(m.qty), 0)::text as qty
      from stock_movements m
      where m.item_id = ${itemId} and m.warehouse_id in (${whList})
      group by m.barcode`),
  ]);
  const multi = variants.length > 1;
  const bcQty = new Map((byBcRes.rows as { barcode: string | null; qty: string }[]).map((r) => [r.barcode ?? "", Number(r.qty)]));
  const descOf = (b: string | null) => variants.find((v) => v.barcode === b)?.description?.trim() || "";
  const rows = res.rows as Mv[];
  const whStock = byWh.rows as { name: string; qty: string }[];
  const totalStock = whStock.reduce((a, w) => a + Number(w.qty), 0);
  const tIn = rows.reduce((a, m) => a + Math.max(0, Number(m.qty)), 0);
  const tOut = rows.reduce((a, m) => a + Math.max(0, -Number(m.qty)), 0);

  const link = (m: Mv) => {
    switch (m.ref_type) {
      case "sale":
        return { href: `/sales/${m.ref_id}`, no: docNo("S", m.ref_id, m.legacy_no) };
      case "sale_return":
        return { href: `/sales/${m.sale_id}`, no: docNo("SR", m.ref_id) };
      case "purchase":
        return { href: `/purchases/${m.ref_id}`, no: docNo("P", m.ref_id) };
      case "purchase_return":
        return { href: `/purchases/${m.purchase_id}`, no: docNo("PR", m.ref_id) };
      case "production":
        return { href: `/production/go?d=${m.ref_id}`, no: docNo("PD", m.ref_id) };
      case "production_use":
        return { href: `/production/go?c=${m.ref_id}`, no: docNo("PC", m.ref_id) };
      case "transfer":
        return { href: `/transfers/${m.ref_id}`, no: docNo("T", m.ref_id) };
      default:
        return { href: `/inventory/adjustments/${m.ref_id}`, no: docNo("ADJ", m.ref_id) };
    }
  };
  const name = bn && item.nameBn ? item.nameBn : item.name;
  const pub = bn && row.pubBn ? row.pubBn : row.pub;
  const author = bn && row.authorBn ? row.authorBn : row.author;
  const codes = [item.barcode, ...variants.map((v) => v.barcode)].filter((c, i, a) => c && a.indexOf(c) === i) as string[];
  const Info = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[7rem_1fr] gap-2 border-b border-dashed border-gray-200 py-1.5 text-sm last:border-0">
      <span className="text-gray-500">{k}</span>
      <span className="text-gray-900">{children}</span>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link href="/inventory" className="text-sm text-brand hover:underline">← {bn ? "স্টক" : "Stock"}</Link>
        <form className="ml-auto flex gap-2" action={`/inventory/${itemId}`}>
          <select name="wh" defaultValue={selected.length === 1 ? String(selected[0]) : ""} className="input w-48">
            <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
            {whs.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
        </form>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[22rem_minmax(0,1fr)] print:grid-cols-1">
        {/* বাঁ পাশ: বইয়ের তথ্য */}
        <aside className="card space-y-3 xl:sticky xl:top-18">
          <div className="flex gap-3">
            {item.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.imageUrl} alt="" className="h-24 w-16 flex-none rounded border object-cover" />
            )}
            <div>
              <h1 className="text-lg leading-snug font-bold">{name}</h1>
              <Link href={`/items/${item.id}`} className="no-print text-xs text-brand hover:underline">{bn ? "আইটেম এডিট →" : "Edit item →"}</Link>
            </div>
          </div>
          <div>
            <Info k={bn ? "আইটেম কোড" : "Item code"}>
              <span className="font-mono">{item.sku}</span>
            </Info>
            {author && <Info k={bn ? "লেখক" : "Author"}>{author}</Info>}
            {pub && <Info k={bn ? "প্রকাশনী" : "Publisher"}>{pub}</Info>}
            <Info k={bn ? "মুদ্রিত মূল্য" : "Printed price"}>{money(item.salePrice, lang)}</Info>
            <Info k={bn ? "ক্রয়মূল্য" : "Cost"}>{money(item.purchasePrice, lang)}</Info>
            {codes.length > 0 && (
              <Info k={bn ? "SKU / বারকোড" : "SKU / barcode"}>
                <span className="flex flex-col font-mono text-xs">
                  {codes.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </span>
              </Info>
            )}
            {item.isbn && (
              <Info k="ISBN">
                <span className="font-mono text-xs">{item.isbn}</span>
              </Info>
            )}
          </div>
          {multi && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
              <div className="mb-1 text-xs font-semibold text-indigo-700">
                {bn ? "বারকোড অনুযায়ী স্টক" : "Stock by barcode"}
                {selected.length === 1 && <span className="font-normal text-indigo-500"> · {whs.find((w) => w.id === selected[0])?.name}</span>}
              </div>
              {variants.map((v) => (
                <div key={v.barcode} className="flex items-baseline justify-between gap-2 text-sm">
                  <span>
                    {v.description?.trim() || <span className="text-gray-400">{bn ? "(বিবরণ নেই)" : "(no description)"}</span>}
                    <span className="ml-1 font-mono text-[11px] text-gray-500">{v.barcode}</span>
                    <span className="ml-1 text-[11px] text-gray-500">· {money(v.price, lang)}</span>
                  </span>
                  <b className={`tabular-nums ${(bcQty.get(v.barcode) ?? 0) < 0 ? "text-red-700" : ""}`}>{prettyQty(bcQty.get(v.barcode) ?? 0)}</b>
                </div>
              ))}
              {[...bcQty.entries()]
                .filter(([b, q]) => q !== 0 && !variants.some((v) => v.barcode === b))
                .map(([b, q]) => (
                  <div key={b || "-"} className="flex justify-between text-sm text-amber-800">
                    <span>{b ? <span className="font-mono text-xs">{b}</span> : bn ? "বারকোড ছাড়া" : "No barcode"} <span className="text-[11px]">({bn ? "পুরনো" : "old"})</span></span>
                    <b className="tabular-nums">{prettyQty(q)}</b>
                  </div>
                ))}
            </div>
          )}
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="mb-1 text-xs font-semibold text-gray-500">{bn ? "ওয়্যারহাউস অনুযায়ী স্টক" : "Stock by warehouse"}</div>
            {whStock.length === 0 && <div className="text-sm text-gray-400">{bn ? "কোনো স্টক নেই" : "No stock"}</div>}
            {whStock.map((w) => (
              <div key={w.name} className="flex justify-between text-sm">
                <span>{w.name}</span>
                <b className={`tabular-nums ${Number(w.qty) < 0 ? "text-red-700" : ""}`}>{prettyQty(w.qty)}</b>
              </div>
            ))}
            {whStock.length > 1 && (
              <div className="mt-1 flex justify-between border-t pt-1 text-sm font-bold">
                <span>{bn ? "মোট" : "Total"}</span>
                <span className="tabular-nums">{prettyQty(totalStock)}</span>
              </div>
            )}
          </div>
        </aside>

        {/* ডান পাশ: আসা-যাওয়া */}
        <div className="card p-0">
          <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
            <div className="text-sm">
              <span className="text-gray-500">{bn ? "এসেছে" : "In"}</span> <b className="text-green-700 tabular-nums">{prettyQty(tIn)}</b>
              <span className="mx-2 text-gray-300">|</span>
              <span className="text-gray-500">{bn ? "গেছে" : "Out"}</span> <b className="text-red-700 tabular-nums">{prettyQty(tOut)}</b>
              <span className="mx-2 text-gray-300">|</span>
              <span className="text-gray-500">{bn ? "লেনদেন" : "Movements"}</span> <b className="tabular-nums">{rows.length}</b>
            </div>
            <div className="ml-auto">
              <RowSearch tableId="itemMv" label={bn ? "খুঁজুন:" : "Search:"} />
            </div>
          </div>
          <div className="overflow-x-auto print:overflow-visible">
            <table id="itemMv" className="data-table">
              <thead>
                <tr>
                  <th>{bn ? "তারিখ" : "Date"}</th>
                  <th>{bn ? "রেফারেন্স" : "Reference"}</th>
                  <th>{bn ? "পার্টি" : "Party"}</th>
                  <th className="text-right">{bn ? "পরিমাণ" : "Quantity"}</th>
                  <th>{bn ? "ধরন" : "Type"}</th>
                  <th>{bn ? "আসা / যাওয়া" : "In / Out"}</th>
                  {selected.length > 1 && <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>}
                  <th className="text-right">{bn ? "ব্যালান্স" : "Balance"}</th>
                  <th className="no-print text-center">{bn ? "দেখুন" : "View"}</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-gray-500">{bn ? "কোনো লেনদেন নেই" : "No movements"}</td>
                  </tr>
                )}
                {rows.map((m) => {
                  const q = Number(m.qty);
                  const l = link(m);
                  const ty = TYPE[m.ref_type === "adjust" && m.adj_kind === "opening" ? "opening" : m.ref_type];
                  return (
                    <tr key={m.id} data-row className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap">{fmtDate(m.doc_date, lang)}</td>
                      <td className="whitespace-nowrap">
                        <Link href={l.href} className="font-medium text-brand hover:underline">{l.no}</Link>
                      </td>
                      <td className="text-gray-600">{m.party}</td>
                      <td className="text-right font-semibold tabular-nums">{prettyQty(Math.abs(q))}</td>
                      <td>
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${ty?.tone ?? "bg-gray-100"}`}>{ty?.[lang] ?? m.ref_type}</span>
                        {multi && m.barcode && (
                          <div className="mt-0.5 text-[11px] text-indigo-700" title={m.barcode}>
                            {descOf(m.barcode) || <span className="font-mono">{m.barcode}</span>}
                          </div>
                        )}
                      </td>
                      <td className={q >= 0 ? "font-semibold text-green-700" : "font-semibold text-red-700"}>{q >= 0 ? (bn ? "আসা ↓" : "IN") : bn ? "যাওয়া ↑" : "OUT"}</td>
                      {selected.length > 1 && <td className="whitespace-nowrap text-gray-600">{m.warehouse}</td>}
                      <td className="text-right tabular-nums">{prettyQty(m.balance)}</td>
                      <td className="no-print text-center">
                        <Link href={l.href} title={bn ? "দেখুন" : "View"} className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-gray-400 text-gray-600 hover:bg-gray-600 hover:text-white">
                          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-width:2]">
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 1000 && <p className="px-4 py-2 text-xs text-gray-500">{bn ? "সর্বশেষ ১০০০টি লেনদেন দেখানো হচ্ছে" : "Showing the latest 1000 movements"}</p>}
        </div>
      </div>
    </div>
  );
}
