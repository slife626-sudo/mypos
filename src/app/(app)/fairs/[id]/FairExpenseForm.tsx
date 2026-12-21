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

/**
 * মেলার পাতায় পপআপে খরচ বা প্রতিদিনের বিক্রির টাকা জমা লেখা / এডিট:
 * মেলা নিজে থেকে যুক্ত, সেভের পর মেলার পাতাতেই ফেরে
 */
export async function FairExpenseForm({ fairId, customerId, kind, editId, today }: { fairId: number; customerId: number | null; kind: "expense" | "receive"; editId: number | null; today: string }) {
  const lang = "bn" as const;
  const meta = VOUCHER_KINDS[kind];
  const dep = kind === "receive";
  const anchor = dep ? "dep" : "exp";
  const [v] = editId ? await db.select().from(vouchers).where(eq(vouchers.id, editId)) : [];
  const fairOf = v ? (await db.execute(sql`select fair_id from vouchers where id = ${v.id}`)).rows[0] as { fair_id: number | null } : null;
  if (editId && (!v || v.status !== "posted" || v.kind !== kind || Number(fairOf?.fair_id) !== fairId)) return (
      <Modal close={`/fairs/${fairId}#${anchor}`} title="⚠">
        <p className="text-sm text-red-700">এই এন্ট্রিটা এই মেলার নয়, বা বাতিল হয়ে গেছে।</p>
      </Modal>
    );
  const [cash, counters, bills, canSplit] = await Promise.all([cashAccounts(), meta.counter ? counterAccounts(meta.counter) : Promise.resolve(null), attachReady(), splitReady()]);
  const opt = (a: { id: number; code: string; name: string; nameBn: string | null }) => ({ id: a.id, label: acctLabel(a, lang) });
  return (
    <Modal close={`/fairs/${fairId}#${anchor}`} title={dep ? (v ? "✏️ বিক্রির টাকা জমা এডিট" : "💰 আজকের বিক্রির টাকা জমা") : v ? "✏️ মেলার খরচ এডিট" : "💳 মেলার খরচ লিখুন"}>
      {dep && !v && <p className="mb-2 text-sm text-gray-600">মেলার আজকের বিক্রির যত টাকা দোকানে, ব্যাংকে বা বিকাশে জমা হলো লিখুন। মেলা বন্ধের সময় সব দিনের জমা নিজে থেকে বিক্রিতে যোগ হবে।</p>}
      <VoucherForm
        key={v ? `e${v.id}` : "new"}
        action={v ? updateVoucher.bind(null, v.id) : createVoucher}
        fairId={fairId}
        kind={kind}
        fixedParty={dep ? (customerId ?? undefined) : undefined}
        lang={lang}
        today={v ? v.docDate : today}
        accounts={cash.map(opt)}
        counters={counters ? counters.map(opt) : null}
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
        labels={{ account: dep ? "কোথায় জমা হলো" : tr(meta.accountLabel, lang), counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined }}
      />
    </Modal>
  );
}

/** পাতার উপরে পপআপ জানালা; বাইরে বা ✕ চাপলে বন্ধ (লিংকে, তাই আলাদা স্ক্রিপ্ট লাগে না) */
function Modal({ close, title, children }: { close: string; title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 md:p-8" role="dialog" aria-modal="true" aria-label={title}>
      <Link href={close} scroll={false} aria-label="বন্ধ করুন" className="fixed inset-0 bg-black/40" />
      <div className="relative w-full max-w-2xl rounded-2xl bg-gray-50 p-3 shadow-2xl md:p-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Link href={close} scroll={false} className="rounded-full px-2 py-0.5 text-xl text-gray-500 hover:bg-gray-200" aria-label="বন্ধ করুন">
            ✕
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}
