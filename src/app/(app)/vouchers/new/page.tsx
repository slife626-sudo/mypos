import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, counterAccounts, isVoucherKind, kindsOfFamily, partyOptionsWithBalance, VOUCHER_KINDS } from "@/lib/accounting";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { installmentDues } from "@/db/schema";
import { todayDhaka } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { createVoucher } from "../actions";
import { VoucherForm } from "../VoucherForm";

export const metadata = { title: "New voucher" };

export default async function NewVoucher({ searchParams }: { searchParams: Promise<{ kind?: string; party?: string; due?: string; amount?: string }> }) {
  await requirePerm("vouchers.create");
  const { lang } = await getT();
  const sp = await searchParams;
  const kind = isVoucherKind(sp.kind) ? sp.kind : "receive";
  const meta = VOUCHER_KINDS[kind];

  const [cash, counters, parties] = await Promise.all([
    cashAccounts(),
    meta.counter ? counterAccounts(meta.counter) : Promise.resolve(null),
    meta.party ? partyOptionsWithBalance(meta.party) : Promise.resolve(null),
  ]);
  // কিস্তির পাতা থেকে "আদায়" চাপলে কিস্তির নম্বর ও বাকি টাকা আগে থেকে বসে
  const dueId = Number(sp.due) || null;
  const [due] = dueId && kind === "receive" ? await db.select().from(installmentDues).where(eq(installmentDues.id, dueId)) : [];
  const opt = (a: { id: number; code: string; name: string; nameBn: string | null }) => ({ id: a.id, label: acctLabel(a, lang) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {kindsOfFamily(meta.family).map((k) => (
          <Link key={k} href={`/vouchers/new?kind=${k}`} className={k === kind ? "btn-primary" : "btn-outline"}>
            {tr(VOUCHER_KINDS[k].label, lang)}
          </Link>
        ))}
      </div>
      <h1 className="text-xl font-bold">{tr(meta.label, lang)}</h1>
      <VoucherForm
        key={kind}
        action={createVoucher}
        kind={kind}
        lang={lang}
        today={todayDhaka()}
        accounts={cash.map(opt)}
        counters={counters ? counters.map(opt) : null}
        parties={parties}
        initialPartyId={Number(sp.party) || undefined}
        installmentDueId={due?.id}
        initialAmount={due && /^\d+(\.\d+)?$/.test(sp.amount ?? "") ? sp.amount : undefined}
        noAccount={meta.noAccount}
        labels={{
          account: tr(meta.accountLabel, lang),
          counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined,
          party: meta.party === "customer" ? (lang === "bn" ? "কাস্টমার" : "Customer") : lang === "bn" ? "সাপ্লায়ার" : "Supplier",
        }}
      />
    </div>
  );
}
