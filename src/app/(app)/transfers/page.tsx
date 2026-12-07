import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { transferLines, transfers, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";

export const metadata = { title: "Warehouse transfers" };

export default async function Transfers() {
  await requirePerm("transfers.manage");
  const { lang } = await getT();
  const bn = lang === "bn";
  const fromW = alias(warehouses, "from_w");
  const toW = alias(warehouses, "to_w");
  const rows = await db
    .select({
      id: transfers.id,
      docDate: transfers.docDate,
      from: fromW.name,
      to: toW.name,
      by: users.fullName,
      lines: sql<number>`(select count(*) from ${transferLines} where ${transferLines.transferId} = ${transfers.id})`.mapWith(Number),
    })
    .from(transfers)
    .innerJoin(fromW, eq(fromW.id, transfers.fromWarehouseId))
    .innerJoin(toW, eq(toW.id, transfers.toWarehouseId))
    .leftJoin(users, eq(users.id, transfers.createdBy))
    .orderBy(desc(transfers.docDate), desc(transfers.id))
    .limit(300);

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="text-xl font-bold">{bn ? "ওয়্যারহাউস ট্রান্সফার" : "Warehouse transfers"}</h1>
        <Link href="/transfers/new" className="btn-primary ml-auto">+ {bn ? "নতুন ট্রান্সফার" : "New transfer"}</Link>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "যেখান থেকে" : "From"}</th>
              <th>{bn ? "যেখানে" : "To"}</th>
              <th className="text-right">{bn ? "লাইন" : "Lines"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">{bn ? "এখনো কোনো ট্রান্সফার নেই" : "No transfers yet"}</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/transfers/${r.id}`} className="text-brand hover:underline">{docNo("T", r.id)}</Link>
                </td>
                <td>{fmtDate(r.docDate, lang)}</td>
                <td>{r.from}</td>
                <td>{r.to}</td>
                <td className="text-right">{r.lines}</td>
                <td className="text-gray-600">{r.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
