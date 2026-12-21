import Link from "next/link";
import { openFairs } from "@/lib/fairs";
import { attachReady } from "@/lib/attachments";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { installmentDues } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, counterAccounts, partyOptionsWithBalance, VOUCHER_KINDS, type VoucherKind } from "@/lib/accounting";
import { todayDhaka } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { sectionByKey, type SectionKey } from "@/lib/voucher-sections";
import { createVoucher } from "./actions";
import { SectionHead } from "./SectionHead";
import { VoucherForm } from "./VoucherForm";
import { splitReady } from "@/lib/pay-split-server";

/** অংশের "নতুন যোগ করুন" পেইজ (একাধিক ধরন থাকলে ভেতরে ধরন বাছাই) */
export async function SectionNew({ secKey, searchParams }: { secKey: SectionKey; searchParams: Promise<{ kind?: string; party?: string; due?: string; amount?: string; ctr?: string; fair?: string }> }) {
  await requirePerm("vouchers.create");
  const sec = sectionByKey(secKey)!;
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind: VoucherKind = (sec.kinds as string[]).includes(sp.kind ?? "") ? (sp.kind as VoucherKind) : sec.kinds[0];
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
      <SectionHead sec={sec} lang={lang} active="new" canCreate />
      {sec.kinds.length > 1 && (
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2">
          <span className="text-sm text-gray-500">{bn ? "ধরন:" : "Type:"}</span>
          {sec.kinds.map((k) => (
            <Link
              key={k}
              href={`${sec.path}/new?kind=${k}`}
              className={`rounded-full border px-3 py-1 text-sm ${k === kind ? "font-semibold text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}
              style={k === kind ? { background: sec.color, borderColor: sec.color } : undefined}
            >
              {tr(VOUCHER_KINDS[k].label, lang)}
            </Link>
          ))}
        </div>
      )}
      <VoucherForm
        bills={await attachReady()}
        fairs={kind === "expense" ? await openFairs() : []}
        initialFair={Number(sp.fair) || undefined}
        key={`${kind}${sp.ctr ?? ""}`}
        action={createVoucher}
        kind={kind}
        lang={lang}
        today={todayDhaka()}
        accounts={cash.map(opt)}
        counters={counters ? counters.map(opt) : null}
        parties={parties}
        initialPartyId={Number(sp.party) || undefined}
        initialCounterId={Number(sp.ctr) || undefined}
        installmentDueId={due?.id}
        initialAmount={due && /^\d+(\.\d+)?$/.test(sp.amount ?? "") ? sp.amount : undefined}
        noAccount={meta.noAccount}
        canSplit={await splitReady()}
        labels={{
          account: tr(meta.accountLabel, lang),
          counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined,
          party: meta.party === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier",
        }}
      />
    </div>
  );
}
