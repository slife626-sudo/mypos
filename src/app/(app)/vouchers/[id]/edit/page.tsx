import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, counterAccounts, isVoucherKind, partyOptionsWithBalance, VOUCHER_KINDS } from "@/lib/accounting";
import { getT, tr } from "@/lib/i18n";
import { updateVoucher } from "../../actions";
import { VoucherForm } from "../../VoucherForm";
import { readSplit } from "@/lib/pay-split";
import { loadSplit, splitReady } from "@/lib/pay-split-server";

export const metadata = { title: "Edit voucher" };

export default async function EditVoucher({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("vouchers.create");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const [v] = await db.select().from(vouchers).where(eq(vouchers.id, id));
  if (!v || !isVoucherKind(v.kind)) notFound();
  if (v.status !== "posted") return <p className="card text-sm text-red-700">{bn ? "বাতিল ভাউচার এডিট করা যায় না" : "A voided voucher cannot be edited"}</p>;
  const kind = v.kind;
  const meta = VOUCHER_KINDS[kind];

  const [cash, counters, parties] = await Promise.all([
    cashAccounts(),
    meta.counter ? counterAccounts(meta.counter) : Promise.resolve(null),
    meta.party ? partyOptionsWithBalance(meta.party) : Promise.resolve(null),
  ]);
  const opt = (a: { id: number; code: string; name: string; nameBn: string | null }) => ({ id: a.id, label: acctLabel(a, lang) });
  // এই ভাউচারের নিজের প্রভাব বাদ দিয়ে পার্টির জের (ফর্মে "পুরোটা" ঠিক দেখাতে)
  const own = Number(v.amount);
  const effect = (k: string) =>
    k === "receive" || k === "writeoff" || k === "collect_discount" ? -own : k === "refund_customer" ? own : k === "payment" || k === "commission" ? -own : k === "refund_supplier" ? own : 0;
  const partiesPrev = parties?.map((p) => (p.id === v.partyId ? { ...p, balance: p.balance - effect(kind) } : p)) ?? null;

  // পরিশোধের সাথে যুক্ত কমিশন
  const [lc] =
    kind === "payment" || kind === "receive"
      ? await db
          .select()
          .from(vouchers)
          .where(and(eq(vouchers.linkedId, id), inArray(vouchers.kind, ["commission", "collect_discount", "writeoff"]), eq(vouchers.status, "posted")))
      : [];
  return (
    <div className="space-y-4">
      <h1 className="mx-auto w-full max-w-2xl text-xl font-bold">
        {bn ? "এডিট" : "Edit"} — {tr(meta.label, lang)} {meta.prefix}-{String(id).padStart(6, "0")}
      </h1>
      <VoucherForm
        action={updateVoucher.bind(null, id)}
        kind={kind}
        lang={lang}
        today={v.docDate}
        accounts={cash.map(opt)}
        counters={counters ? counters.map(opt) : null}
        parties={lc && partiesPrev ? partiesPrev.map((p) => (p.id === v.partyId ? { ...p, balance: p.balance + Number(lc.amount) } : p)) : partiesPrev}
        initialPartyId={v.partyId ?? undefined}
        initialAmount={String(Number(v.amount))}
        initialAccountId={v.accountId}
        initialCounterId={v.counterAccountId}
        initialNote={v.note ?? ""}
        initialCommission={lc ? String(Number(lc.amount)) : ""}
        initialAdjustKind={lc?.kind}
        noAccount={meta.noAccount}
        canSplit={await splitReady()}
        initialSplit={readSplit(await loadSplit("vouchers", id))?.map((x) => ({ id: Number(x.m.slice(4)), a: x.a }))}
        submitLabel={bn ? "পরিবর্তন সেভ করুন" : "Save changes"}
        labels={{
          account: tr(meta.accountLabel, lang),
          counter: meta.counterLabel ? tr(meta.counterLabel, lang) : undefined,
          party: meta.party === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier",
        }}
      />
    </div>
  );
}
