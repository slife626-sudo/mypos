import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, manualJournalLines, manualJournals, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { updateJournal } from "../../actions";
import { JournalEditor } from "../../JournalEditor";

export const metadata = { title: "Edit journal" };

export default async function EditJournal({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("journals.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const [j] = await db.select().from(manualJournals).where(eq(manualJournals.id, id));
  if (!j) notFound();
  if (j.status !== "posted") return <p className="card text-sm text-red-700">{bn ? "বাতিল জার্নাল এডিট করা যায় না" : "A voided journal cannot be edited"}</p>;
  const [lines, accts, cus, sup] = await Promise.all([
    db.select().from(manualJournalLines).where(eq(manualJournalLines.journalId, id)).orderBy(asc(manualJournalLines.id)),
    db.select().from(accounts).where(eq(accounts.active, true)).orderBy(asc(accounts.code)),
    db.select({ id: customers.id, name: customers.name }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).orderBy(asc(suppliers.name)),
  ]);
  const opts = accts.map((a) => ({
    id: a.id,
    label: `${a.code} — ${bn && a.nameBn ? a.nameBn : a.name}`,
    party: a.sysKey === "ar" ? ("customer" as const) : a.sysKey === "ap" ? ("supplier" as const) : null,
  }));
  const amt = (v: string) => (Number(v) ? String(Number(v)) : "");

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {bn ? "জার্নাল এডিট" : "Edit journal"} — JV-{String(id).padStart(6, "0")}
      </h1>
      <JournalEditor
        action={updateJournal.bind(null, id)}
        lang={lang}
        today={j.docDate}
        accounts={opts}
        customers={cus}
        suppliers={sup}
        initialMemo={j.memo ?? ""}
        initialRows={lines.map((l) => ({ accountId: String(l.accountId), partyId: l.partyId ? String(l.partyId) : "", debit: amt(l.debit), credit: amt(l.credit), note: l.note ?? "" }))}
      />
    </div>
  );
}
