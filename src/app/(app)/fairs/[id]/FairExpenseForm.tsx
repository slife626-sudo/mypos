import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { vouchers } from "@/db/schema";
import { acctLabel, cashAccounts, counterAccounts, VOUCHER_KINDS } from "@/lib/accounting";
import { attachReady } from "@/lib/attachments";
import { readSplit } from "@/lib/pay-split";
import { loadSplit, splitReady } from "@/lib/pay-split-server";
import { tr } from "@/lib/i18n";
import { createVoucher, updateVoucher } from "../../vouchers/actions";
import { VoucherForm } from "../../vouchers/VoucherForm";

/** মেলার পাতাতেই খরচ লেখা / এডিট: মেলা নিজে থেকে যুক্ত, সেভের পর এখানেই ফেরে */
export async function FairExpenseForm({ fairId, editId, today }: { fairId: number; editId: number | null; today: string }) {
  const lang = "bn" as const;
  const meta = VOUCHER_KINDS.expense;
  const [v] = editId ? await db.select().from(vouchers).where(eq(vouchers.id, editId)) : [];
  const fairOf = v ? (await db.execute(sql`select fair_id from vouchers where id = ${v.id}`)).rows[0] as { fair_id: number | null } : null;
  if (editId && (!v || v.status !== "posted" || v.kind !== "expense" || Number(fairOf?.fair_id) !== fairId)) return <p className="card text-sm text-red-700">এই খরচটা এই মেলার নয়, বা বাতিল হয়ে গেছে।</p>;
  const [cash, counters, bills, canSplit] = await Promise.all([cashAccounts(), counterAccounts(meta.counter!), attachReady(), splitReady()]);
  const opt = (a: { id: number; code: string; name: string; nameBn: string | null }) => ({ id: a.id, label: acctLabel(a, lang) });
  return (
    <div id="exp-form" className="scroll-mt-20 space-y-2">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between">
        <h2 className="font-semibold">{v ? "✏️ মেলার খরচ এডিট" : "💳 মেলার খরচ লিখুন"}</h2>
        <Link href={`/fairs/${fairId}#exp`} className="text-sm text-gray-600 hover:underline">
          বাতিল ✕
        </Link>
      </div>
      <VoucherForm
        key={v ? `e${v.id}` : "new"}
        action={v ? updateVoucher.bind(null, v.id) : createVoucher}
        fairId={fairId}
        kind="expense"
        lang={lang}
        today={v ? v.docDate : today}
        accounts={cash.map(opt)}
        counters={counters.map(opt)}
        parties={null}
        bills={!v && bills}
        canSplit={canSplit}
        noAccount={meta.noAccount}
        {...(v
          ? {
              initialAmount: String(Number(v.amount)),
              initialAccountId: v.accountId,
              initialCounterId: v.counterAccountId,
              initialNote: v.note ?? "",
              initialSplit: readSplit(await loadSplit("vouchers", v.id))?.map((x) => ({ id: Number(x.m.slice(4)), a: x.a })),
              submitLabel: "পরিবর্তন সেভ করুন",
            }
          : {})}
        labels={{ account: tr(meta.accountLabel, lang), counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined }}
      />
    </div>
  );
}
