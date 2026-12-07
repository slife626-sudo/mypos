import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { manualJournals, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";

export const metadata = { title: "Journals" };

export default async function Journals() {
  await requirePerm("journals.manage");
  const { lang } = await getT();
  const bn = lang === "bn";
  const rows = await db
    .select({
      j: manualJournals,
      by: users.fullName,
      total: sql<string>`(select coalesce(sum(debit), 0) from manual_journal_lines l where l.journal_id = ${manualJournals.id})`,
    })
    .from(manualJournals)
    .leftJoin(users, eq(users.id, manualJournals.createdBy))
    .orderBy(desc(manualJournals.docDate), desc(manualJournals.id))
    .limit(500);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{bn ? "জার্নাল / শুরুর ব্যালান্স" : "Journals"}</h1>
        <div className="ml-auto flex gap-2">
          <Link href="/journals/new?preset=opening" className="btn-outline">{bn ? "ক্যাশ/ব্যাংকের শুরুর ব্যালান্স" : "Opening balances"}</Link>
          <Link href="/journals/new" className="btn-primary">+ {bn ? "নতুন জার্নাল" : "New journal"}</Link>
        </div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "বিবরণ" : "Memo"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500">{bn ? "এখনো কোনো জার্নাল নেই" : "No journals yet"}</td>
              </tr>
            )}
            {rows.map(({ j, by, total }) => (
              <tr key={j.id} className={j.status === "void" ? "text-gray-400 line-through" : ""}>
                <td>
                  <Link href={`/journals/${j.id}`} className="text-brand hover:underline">{docNo("JV", j.id)}</Link>
                </td>
                <td>{fmtDate(j.docDate, lang)}</td>
                <td className="max-w-md truncate">{j.memo}</td>
                <td className="text-gray-600">{by}</td>
                <td className="text-right tabular-nums">{money(total, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
