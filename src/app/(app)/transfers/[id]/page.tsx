import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { transferLines, transfers, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { Flash } from "@/components/Flash";
import { PrintButton } from "@/components/PrintButton";

export default async function TransferView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  await requirePerm("transfers.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const fromW = alias(warehouses, "from_w");
  const toW = alias(warehouses, "to_w");

  const [row] = await db
    .select({ t: transfers, from: fromW.name, to: toW.name, by: users.fullName })
    .from(transfers)
    .innerJoin(fromW, eq(fromW.id, transfers.fromWarehouseId))
    .innerJoin(toW, eq(toW.id, transfers.toWarehouseId))
    .leftJoin(users, eq(users.id, transfers.createdBy))
    .where(eq(transfers.id, id));
  if (!row) notFound();
  const lines = await db.select().from(transferLines).where(eq(transferLines.transferId, id)).orderBy(asc(transferLines.id));
  const info = await itemInfo(lines.map((l) => l.itemId));

  return (
    <div className="space-y-4">
      <div className="no-print flex items-center">
        <Link href="/transfers" className="text-sm text-brand hover:underline">← {bn ? "ট্রান্সফার" : "Transfers"}</Link>
        <div className="ml-auto">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
        </div>
      </div>
      <div className="no-print">
        <Flash ok={sp.ok ? (bn ? "সেভ হয়েছে" : "Saved") : undefined} />
      </div>
      <div className="card space-y-4">
        <div className="flex justify-between">
          <div>
            <div className="text-lg font-bold">
              {bn ? "ট্রান্সফার" : "Transfer"} {docNo("T", id)}
            </div>
            <div className="text-sm">
              {row.from} → {row.to}
            </div>
          </div>
          <div className="text-right text-sm">
            <div>{fmtDate(row.t.docDate, lang)}</div>
            <div className="text-gray-500">{row.by}</div>
          </div>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{bn ? "আইটেম" : "Item"}</th>
              <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id}>
                <td>{i + 1}</td>
                <td>
                  {info.get(l.itemId)?.name} <span className="font-mono text-xs text-gray-500">{info.get(l.itemId)?.sku}</span>
                </td>
                <td className="text-right tabular-nums">
                  {prettyQty(l.qty)} {info.get(l.itemId)?.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {row.t.note && <p className="text-sm text-gray-600">{row.t.note}</p>}
      </div>
    </div>
  );
}
