import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";

export const metadata = { title: "Sales report" };

type Mode = "item" | "customer" | "day" | "publisher";

/** বিক্রয় রিপোর্ট — আইটেম/কাস্টমার/প্রকাশনী/দিনভিত্তিক, ফেরত বাদ দিয়ে নিট, সাথে লাভ */
export default async function SalesReport({ searchParams }: { searchParams: Promise<{ mode?: string; from?: string; to?: string }> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const { from, to } = range(sp);
  const mode: Mode = (["item", "customer", "day", "publisher"] as const).includes(sp.mode as Mode) ? (sp.mode as Mode) : "item";

  // লাইনভিত্তিক: বিক্রয় (+) আর ফেরত (−); ফেরতের দাম ইনভয়েসের ছাড়সহ আনুপাতিক
  const base = sql`
    with x as (
      select s.doc_date, s.id as sale_id, s.customer_id, sl.item_id, sl.qty, 
             case when s.subtotal > 0 then sl.line_total * s.total / s.subtotal else 0 end as amount,
             sl.qty * sl.unit_cost as cost
      from sale_lines sl join sales s on s.id = sl.sale_id
      where s.status = 'posted' and s.doc_date between ${from} and ${to}
      union all
      select r.doc_date, s.id, s.customer_id, rl.item_id, -rl.qty, -rl.amount, -rl.qty * sl.unit_cost
      from sale_return_lines rl join sale_returns r on r.id = rl.return_id
      join sale_lines sl on sl.id = rl.sale_line_id join sales s on s.id = r.sale_id
      where r.doc_date between ${from} and ${to}
    )`;

  let q;
  if (mode === "item") {
    q = sql`${base} select i.id as key, i.sku as code, i.name as label, sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost, count(distinct x.sale_id)::int as n
      from x join items i on i.id = x.item_id group by i.id order by amount desc`;
  } else if (mode === "publisher") {
    q = sql`${base} select coalesce(p.id, 0) as key, '' as code, coalesce(p.name, '—') as label, sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost, count(distinct x.sale_id)::int as n
      from x join items i on i.id = x.item_id left join publications p on p.id = i.publication_id group by p.id, p.name order by amount desc`;
  } else if (mode === "customer") {
    q = sql`${base} select coalesce(c.id, 0) as key, coalesce(c.phone, '') as code, coalesce(c.name, ${bn ? "নগদ কাস্টমার" : "Walk-in"}) as label, sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost, count(distinct x.sale_id)::int as n
      from x left join customers c on c.id = x.customer_id group by c.id, c.name, c.phone order by amount desc`;
  } else {
    q = sql`${base} select x.doc_date::text as key, '' as code, x.doc_date::text as label, sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost, count(distinct x.sale_id)::int as n
      from x group by x.doc_date order by x.doc_date`;
  }
  const rows = (await db.execute(q)).rows as { key: string | number; code: string; label: string; qty: number; amount: number; cost: number; n: number }[];
  const T = rows.reduce((a, r) => ({ qty: a.qty + Number(r.qty), amount: a.amount + Number(r.amount), cost: a.cost + Number(r.cost) }), { qty: 0, amount: 0, cost: 0 });

  const MODES: [Mode, string][] = [
    ["item", bn ? "আইটেমভিত্তিক" : "By item"],
    ["publisher", bn ? "প্রকাশনীভিত্তিক" : "By publisher"],
    ["customer", bn ? "কাস্টমারভিত্তিক" : "By customer"],
    ["day", bn ? "দিনভিত্তিক" : "By day"],
  ];

  return (
    <div className="space-y-4">
      <ReportHead
        title={bn ? "বিক্রয় রিপোর্ট" : "Sales report"}
        sub={`${MODES.find((m) => m[0] === mode)![1]} · ${fmtDate(from, lang)} — ${fmtDate(to, lang)}`}
        action="/reports/sales"
        lang={lang}
      >
        <Field label={bn ? "ধরন" : "Group by"}>
          <select name="mode" defaultValue={mode} className="input w-44">
            {MODES.map(([m, l]) => (
              <option key={m} value={m}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              {mode === "item" && <th>SKU</th>}
              <th>{MODES.find((m) => m[0] === mode)![1].replace(/ভিত্তিক$/, "")}</th>
              <th className="text-right">{bn ? "ইনভয়েস" : "Invoices"}</th>
              <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
              <th className="text-right">{bn ? "নিট বিক্রয়" : "Net sales"}</th>
              <th className="text-right">{bn ? "ক্রয়মূল্য" : "Cost"}</th>
              <th className="text-right">{bn ? "লাভ" : "Profit"}</th>
              <th className="text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-8 text-center text-gray-500">{bn ? "এই সময়ে কোনো বিক্রয় নেই" : "No sales in this period"}</td>
              </tr>
            )}
            {rows.map((r, i) => {
              const profit = Number(r.amount) - Number(r.cost);
              const pct = Number(r.amount) ? (profit / Number(r.amount)) * 100 : 0;
              return (
                <tr key={String(r.key)}>
                  <td className="text-gray-400">{i + 1}</td>
                  {mode === "item" && <td className="font-mono text-xs text-gray-500">{r.code}</td>}
                  <td>
                    {mode === "day" ? (
                      <Link href={`/sales?from=${r.key}&to=${r.key}`} className="hover:text-brand hover:underline">{fmtDate(String(r.key), lang)}</Link>
                    ) : mode === "customer" && Number(r.key) ? (
                      <Link href={`/reports/ledger?type=customer&id=${r.key}`} className="hover:text-brand hover:underline">{r.label}</Link>
                    ) : mode === "item" ? (
                      <Link href={`/inventory/${r.key}`} className="hover:text-brand hover:underline">{r.label}</Link>
                    ) : (
                      r.label
                    )}
                  </td>
                  <td className="text-right tabular-nums">{r.n}</td>
                  <td className="text-right tabular-nums">{prettyQty(r.qty)}</td>
                  <td className="text-right tabular-nums">{fmtSigned(Number(r.amount))}</td>
                  <td className="text-right text-gray-600 tabular-nums">{fmtSigned(Number(r.cost))}</td>
                  <td className={`text-right font-medium tabular-nums ${profit < 0 ? "text-red-600" : "text-green-700"}`}>{fmtSigned(profit)}</td>
                  <td className="text-right text-gray-500 tabular-nums">{pct.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={mode === "item" ? 4 : 3}>{bn ? "মোট" : "Total"}</td>
              <td className="text-right tabular-nums">{prettyQty(T.qty)}</td>
              <td className="text-right tabular-nums">{fmt(T.amount)}</td>
              <td className="text-right tabular-nums">{fmt(T.cost)}</td>
              <td className="text-right tabular-nums">{fmtSigned(T.amount - T.cost)}</td>
              <td className="text-right tabular-nums">{T.amount ? (((T.amount - T.cost) / T.amount) * 100).toFixed(1) : "0.0"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        {bn
          ? "ক্রয়মূল্য = বিক্রির সময়ের আইটেমের ক্রয়মূল্য। প্যাকেজ বিক্রির ক্রয়মূল্য প্যাকেজের ক্রয়মূল্য ধরে।"
          : "Cost = item purchase price at the time of sale."}
      </p>
    </div>
  );
}
