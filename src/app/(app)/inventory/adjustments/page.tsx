import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { stockAdjustmentLines, stockAdjustments, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";

export const metadata = { title: "Stock adjustments" };

export default async function Adjustments() {
  await requirePerm("inventory.adjust");
  const { lang } = await getT();
  const bn = lang === "bn";
  const rows = await db
    .select({
      id: stockAdjustments.id,
      docDate: stockAdjustments.docDate,
      warehouse: warehouses.name,
      note: stockAdjustments.note,
      kind: stockAdjustments.kind,
      by: users.fullName,
      lines: sql<number>`(select count(*) from ${stockAdjustmentLines} where ${stockAdjustmentLines.adjustmentId} = ${stockAdjustments.id})`.mapWith(Number),
    })
    .from(stockAdjustments)
    .innerJoin(warehouses, eq(warehouses.id, stockAdjustments.warehouseId))
    .leftJoin(users, eq(users.id, stockAdjustments.createdBy))
    .orderBy(desc(stockAdjustments.docDate), desc(stockAdjustments.id))
    .limit(300);

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="text-xl font-bold">{bn ? "স্টক সমন্বয় / ওপেনিং স্টক" : "Stock adjustments / opening stock"}</h1>
        <Link href="/inventory/adjustments/new" className="btn-primary ml-auto">+ {bn ? "নতুন সমন্বয়" : "New adjustment"}</Link>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "ধরন" : "Kind"}</th>
              <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
              <th className="text-right">{bn ? "লাইন" : "Lines"}</th>
              <th>{bn ? "নোট" : "Note"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">{bn ? "এখনো কোনো সমন্বয় নেই" : "No adjustments yet"}</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/inventory/adjustments/${r.id}`} className="text-brand hover:underline">{docNo("ADJ", r.id)}</Link>
                </td>
                <td>{fmtDate(r.docDate, lang)}</td>
                <td>{r.kind === "opening" ? (bn ? "ওপেনিং স্টক" : "Opening") : r.kind === "promo" ? (bn ? "সৌজন্য কপি (প্রচার)" : "Complimentary") : bn ? "সমন্বয়" : "Adjustment"}</td>
                <td>{r.warehouse}</td>
                <td className="text-right">{r.lines}</td>
                <td className="max-w-xs truncate text-gray-600">{r.note}</td>
                <td className="text-gray-600">{r.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
