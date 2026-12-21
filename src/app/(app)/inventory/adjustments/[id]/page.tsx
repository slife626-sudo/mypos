import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { stockAdjustmentLines, stockAdjustments, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { Flash } from "@/components/Flash";

export default async function AdjustmentView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  await requirePerm("inventory.adjust");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [row] = await db
    .select({ a: stockAdjustments, warehouse: warehouses.name, by: users.fullName })
    .from(stockAdjustments)
    .innerJoin(warehouses, eq(warehouses.id, stockAdjustments.warehouseId))
    .leftJoin(users, eq(users.id, stockAdjustments.createdBy))
    .where(eq(stockAdjustments.id, id));
  if (!row) notFound();
  const lines = await db.select().from(stockAdjustmentLines).where(eq(stockAdjustmentLines.adjustmentId, id)).orderBy(asc(stockAdjustmentLines.id));
  const info = await itemInfo(lines.map((l) => l.itemId));

  return (
    <div className="space-y-4">
      <Link href="/inventory/adjustments" className="text-sm text-brand hover:underline">← {bn ? "স্টক সমন্বয়" : "Adjustments"}</Link>
      <Flash ok={sp.ok ? (bn ? "সেভ হয়েছে" : "Saved") : undefined} />
      <div className="card space-y-4">
        <div className="flex justify-between">
          <div>
            <div className="text-lg font-bold">{docNo("ADJ", id)}</div>
            <div className="text-sm text-gray-600">
              {row.warehouse} · {row.a.kind === "opening" ? (bn ? "ওপেনিং স্টক" : "Opening stock") : row.a.kind === "promo" ? (bn ? "সৌজন্য কপি (প্রচার খরচ)" : "Complimentary copies") : bn ? "স্টক সমন্বয়" : "Adjustment"}
            </div>
          </div>
          <div className="text-right text-sm">
            <div>{fmtDate(row.a.docDate, lang)}</div>
            <div className="text-gray-500">{row.by}</div>
          </div>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "আইটেম" : "Item"}</th>
              <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
              <th className="text-right">{bn ? "একক মূল্য" : "Unit cost"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {info.get(l.itemId)?.name} <span className="font-mono text-xs text-gray-500">{info.get(l.itemId)?.sku}</span>
                </td>
                <td className={`text-right tabular-nums ${Number(l.qty) < 0 ? "text-red-700" : "text-green-700"}`}>
                  {Number(l.qty) > 0 ? "+" : ""}
                  {prettyQty(l.qty)}
                </td>
                <td className="text-right tabular-nums">{money(l.unitCost, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {row.a.note && <p className="text-sm text-gray-600">{row.a.note}</p>}
      </div>
    </div>
  );
}
