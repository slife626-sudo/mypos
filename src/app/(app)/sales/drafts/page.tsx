import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteSaleDraft } from "../actions";

export const metadata = { title: "Sale drafts" };

const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Row = { id: number; created: string; updated: string; wh: string | null; customer: string | null; phone: string | null; item_count: number; total: string; note: string | null; by: string | null; age: number };

/** বিক্রয়ের ড্রাফট — স্টক না থাকায় রেখে দেওয়া ভাউচার */
export default async function SaleDrafts({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("sales.create");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const wh = await allowedWarehouses(user);
  const ids = wh.map((w) => w.id);
  const res = await db.execute(sql`
    select d.id, to_char(d.created_at at time zone 'Asia/Dhaka', 'DD Mon YYYY, HH12:MI AM') as created,
           to_char(d.updated_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM') as updated,
           w.name as wh, c.name as customer, c.phone, d.item_count, d.total::text as total, d.note, u.full_name as by,
           (current_date - (d.updated_at at time zone 'Asia/Dhaka')::date)::int as age
    from sale_drafts d
    left join warehouses w on w.id = d.warehouse_id
    left join customers c on c.id = d.customer_id
    left join users u on u.id = d.created_by
    where ${ids.length ? sql`(d.warehouse_id is null or d.warehouse_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}))` : sql`false`}
    order by d.updated_at desc
    limit 500`);
  const rows = res.rows as Row[];
  const total = rows.reduce((a, r) => a + Number(r.total), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full bg-amber-500" />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "বিক্রয়ের ড্রাফট" : "Sale drafts"}</h1>
          <p className="text-xs text-gray-500">
            {bn ? "স্টক না থাকায় রেখে দেওয়া ভাউচার — স্টক এলে খুলে সম্পন্ন করুন" : "Vouchers kept aside for missing stock — open and complete when stock arrives"}
          </p>
        </div>
        <Link href="/sales/new" className="btn-primary ml-auto">
          ＋ {bn ? "নতুন বিক্রয়" : "New sale"}
        </Link>
      </div>
      {sp.ok === "deleted" && <p className="rounded-lg border border-green-200 bg-green-50 p-2 text-sm text-green-800">✓ {bn ? "ড্রাফট মুছে ফেলা হয়েছে" : "Draft deleted"}</p>}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: "3px solid #d97706" }}>
          <div className="text-[11px] text-gray-500">{bn ? "ড্রাফট" : "Drafts"}</div>
          <div className="text-lg font-bold">{rows.length}</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: "3px solid #2563eb" }}>
          <div className="text-[11px] text-gray-500">{bn ? "মোট টাকা (অপেক্ষমাণ)" : "Pending value"}</div>
          <div className="text-lg font-bold tabular-nums">৳ {fmt(total)}</div>
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <tr className="[&_th]:px-3 [&_th]:py-2.5">
              <th>#</th>
              <th>{bn ? "তৈরি" : "Created"}</th>
              <th>{bn ? "কাস্টমার" : "Customer"}</th>
              <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
              <th className="text-right">{bn ? "আইটেম" : "Items"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
              <th>{bn ? "নোট" : "Note"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
              <th className="text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12 text-center text-gray-500">
                  {bn ? "কোনো ড্রাফট নেই" : "No drafts"}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-amber-50/40">
                <td className="font-mono font-semibold">D-{r.id}</td>
                <td className="whitespace-nowrap">
                  <div>{r.created}</div>
                  {r.age > 0 && <div className={`text-[11px] ${r.age >= 3 ? "text-red-600" : "text-gray-400"}`}>{bn ? `${r.age} দিন আগে আপডেট` : `${r.age} day(s) old`}</div>}
                </td>
                <td>
                  <div className="font-medium">{r.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in")}</div>
                  {r.phone && <div className="text-[11px] text-gray-500">{r.phone}</div>}
                </td>
                <td>{r.wh ?? "—"}</td>
                <td className="text-right tabular-nums">{r.item_count}</td>
                <td className="text-right font-semibold tabular-nums">{fmt(Number(r.total))}</td>
                <td className="max-w-[220px] truncate text-gray-600">{r.note || "—"}</td>
                <td className="text-xs text-gray-500">{r.by ?? "—"}</td>
                <td className="whitespace-nowrap text-center">
                  <Link href={`/sales/new?draft=${r.id}`} className="btn-primary px-3 py-1 text-xs">
                    {bn ? "খুলুন" : "Open"}
                  </Link>
                  <form action={deleteSaleDraft} className="ml-1 inline">
                    <input type="hidden" name="id" value={r.id} />
                    <ConfirmButton message={bn ? "এই ড্রাফট মুছে ফেলবেন?" : "Delete this draft?"} className="rounded px-2 py-1 text-red-600 hover:bg-red-50">🗑</ConfirmButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
