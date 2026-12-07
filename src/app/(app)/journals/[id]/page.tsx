import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, manualJournalLines, manualJournals, suppliers, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { PrintButton } from "@/components/PrintButton";
import { voidJournal } from "../actions";

export default async function JournalView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  await requirePerm("journals.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [row] = await db
    .select({ j: manualJournals, by: users.fullName })
    .from(manualJournals)
    .leftJoin(users, eq(users.id, manualJournals.createdBy))
    .where(eq(manualJournals.id, id));
  if (!row) notFound();
  const lines = await db
    .select({ l: manualJournalLines, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn, customer: customers.name, supplier: suppliers.name })
    .from(manualJournalLines)
    .innerJoin(accounts, eq(accounts.id, manualJournalLines.accountId))
    .leftJoin(customers, and(eq(manualJournalLines.partyType, "customer"), eq(customers.id, manualJournalLines.partyId)))
    .leftJoin(suppliers, and(eq(manualJournalLines.partyType, "supplier"), eq(suppliers.id, manualJournalLines.partyId)))
    .where(eq(manualJournalLines.journalId, id))
    .orderBy(asc(manualJournalLines.id));
  const total = lines.reduce((a, x) => a + Number(x.l.debit), 0);
  const voided = row.j.status === "void";
  const ok = { saved: bn ? "সেভ হয়েছে" : "Saved", voided: bn ? "জার্নাল বাতিল হয়েছে" : "Journal voided" }[sp.ok ?? ""];

  return (
    <div className="space-y-4">
      <div className="no-print flex items-center gap-2">
        <Link href="/journals" className="text-sm text-brand hover:underline">← {bn ? "জার্নাল" : "Journals"}</Link>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
          {!voided && (
            <form action={voidJournal.bind(null, id)}>
              <ConfirmButton message={bn ? "এই জার্নাল বাতিল করবেন?" : "Void this journal?"}>{bn ? "বাতিল" : "Void"}</ConfirmButton>
            </form>
          )}
        </div>
      </div>
      <div className="no-print">
        <Flash ok={ok} />
      </div>
      <div className="card space-y-4">
        <div className="flex justify-between">
          <div>
            <div className="text-lg font-bold">{bn ? "জার্নাল" : "Journal"} {docNo("JV", id)}</div>
            {row.j.memo && <div className="text-sm text-gray-600">{row.j.memo}</div>}
          </div>
          <div className="text-right text-sm">
            <div>{fmtDate(row.j.docDate, lang)}</div>
            <div className="text-gray-500">{row.by}</div>
            {voided && <div className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 font-bold text-red-700">{bn ? "বাতিল" : "VOID"}</div>}
          </div>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "খাত" : "Account"}</th>
              <th>{bn ? "কাস্টমার / সাপ্লায়ার" : "Party"}</th>
              <th>{bn ? "নোট" : "Note"}</th>
              <th className="text-right">{bn ? "ডেবিট" : "Debit"}</th>
              <th className="text-right">{bn ? "ক্রেডিট" : "Credit"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ l, ...x }) => (
              <tr key={l.id}>
                <td>
                  <span className="font-mono text-xs text-gray-500">{x.code}</span> {bn && x.nameBn ? x.nameBn : x.name}
                </td>
                <td>{x.customer ?? x.supplier}</td>
                <td className="text-gray-600">{l.note}</td>
                <td className="text-right tabular-nums">{Number(l.debit) ? money(l.debit, lang) : ""}</td>
                <td className="text-right tabular-nums">{Number(l.credit) ? money(l.credit, lang) : ""}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
              <td colSpan={3}>{bn ? "মোট" : "Total"}</td>
              <td className="text-right tabular-nums">{money(total, lang)}</td>
              <td className="text-right tabular-nums">{money(total, lang)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
