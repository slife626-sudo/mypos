import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, headAccounts, isVoucherKind, partyOptionsWithBalance, VOUCHER_KINDS } from "@/lib/accounting";
import { todayDhaka } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { createVoucher } from "../actions";
import { VoucherForm } from "../VoucherForm";

export const metadata = { title: "New voucher" };

export default async function NewVoucher({ searchParams }: { searchParams: Promise<{ kind?: string; party?: string }> }) {
  await requirePerm("vouchers.create");
  const { lang } = await getT();
  const sp = await searchParams;
  const kind = isVoucherKind(sp.kind) ? sp.kind : "receive";
  const meta = VOUCHER_KINDS[kind];

  const [cash, counters, parties] = await Promise.all([
    cashAccounts(),
    meta.counter ? (meta.counter.includes("cash") ? cashAccounts() : headAccounts(meta.counter[0] as "expense" | "income")) : Promise.resolve(null),
    meta.party ? partyOptionsWithBalance(meta.party) : Promise.resolve(null),
  ]);
  const opt = (a: { id: number; code: string; name: string; nameBn: string | null }) => ({ id: a.id, label: acctLabel(a, lang) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(VOUCHER_KINDS) as (keyof typeof VOUCHER_KINDS)[]).map((k) => (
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
        labels={{
          account: tr(meta.accountLabel, lang),
          counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined,
          party: meta.party === "customer" ? (lang === "bn" ? "কাস্টমার" : "Customer") : lang === "bn" ? "সাপ্লায়ার" : "Supplier",
        }}
      />
    </div>
  );
}
