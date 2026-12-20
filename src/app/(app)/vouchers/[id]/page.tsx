import { voucherShare } from "@/lib/share";
import { BillPanel } from "@/components/BillPanel";
import { attachReady, attachmentsOf } from "@/lib/attachments";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, customers, suppliers, users, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { isVoucherKind, VOUCHER_KINDS } from "@/lib/accounting";
import { docNo, fmtDate } from "@/lib/docs";
import { getT, money, tr } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { voidVoucher } from "../actions";
import { sectionOfKind } from "@/lib/voucher-sections";
import { VoucherPrintActions } from "@/components/print/VoucherPrintActions";
import { takaInWords } from "@/lib/num-words";
import { readSplit } from "@/lib/pay-split";
import { loadSplit } from "@/lib/pay-split-server";
import { acctLabel, cashAccounts } from "@/lib/accounting";

export default async function VoucherView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("vouchers.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const acc = alias(accounts, "acc");
  const ctr = alias(accounts, "ctr");
  const [row] = await db
    .select({
      v: vouchers,
      account: acc.name,
      accountBn: acc.nameBn,
      counter: ctr.name,
      counterBn: ctr.nameBn,
      customer: customers.name,
      customerPhone: customers.phone,
      supplier: suppliers.name,
      by: users.fullName,
    })
    .from(vouchers)
    .leftJoin(acc, eq(acc.id, vouchers.accountId))
    .leftJoin(ctr, eq(ctr.id, vouchers.counterAccountId))
    .leftJoin(customers, and(eq(vouchers.partyType, "customer"), eq(customers.id, vouchers.partyId)))
    .leftJoin(suppliers, and(eq(vouchers.partyType, "supplier"), eq(suppliers.id, vouchers.partyId)))
    .leftJoin(users, eq(users.id, vouchers.createdBy))
    .where(eq(vouchers.id, id));
  if (!row || !isVoucherKind(row.v.kind)) notFound();
  const v = row.v;
  const [split, cash] = await Promise.all([loadSplit("vouchers", id).then(readSplit), cashAccounts()]);
  // পরিশোধ ↔ কমিশন সংযোগ
  const [linkedComm] = await db
    .select({ id: vouchers.id, amount: vouchers.amount, kind: vouchers.kind })
    .from(vouchers)
    .where(and(eq(vouchers.linkedId, id), inArray(vouchers.kind, ["commission", "collect_discount", "writeoff"]), eq(vouchers.status, "posted")));
  const [parent] = v.linkedId ? await db.select({ kind: vouchers.kind }).from(vouchers).where(eq(vouchers.id, v.linkedId)) : [];
  const lcMeta = linkedComm && isVoucherKind(linkedComm.kind) ? VOUCHER_KINDS[linkedComm.kind as keyof typeof VOUCHER_KINDS] : null;
  const meta = VOUCHER_KINDS[row.v.kind as keyof typeof VOUCHER_KINDS];
  const nm = (en: string | null, b: string | null) => (bn && b ? b : en) ?? "";
  const voided = v.status === "void";
  const ok = { saved: bn ? "সেভ হয়েছে" : "Saved", voided: bn ? "ভাউচার বাতিল হয়েছে" : "Voucher voided" }[sp.ok ?? ""];

  return (
    <div className="space-y-4">
      <div className="no-print flex items-center gap-2">
        <Link href={sectionOfKind(v.kind).path} className="text-sm text-brand hover:underline">← {tr(sectionOfKind(v.kind).title, lang)}</Link>
        <div className="ml-auto flex gap-2">
          {user.perms.has("vouchers.create") && (
            <Link href={`${sectionOfKind(v.kind).path}/new?kind=${v.kind}`} className="btn-outline">+ {bn ? "আরেকটা" : "Another"}</Link>
          )}
          {!voided && user.perms.has("vouchers.void") && (
            <form action={voidVoucher.bind(null, id)}>
              <ConfirmButton message={bn ? "এই ভাউচার বাতিল করবেন? হিসাব থেকে উঠে যাবে।" : "Void this voucher?"}>{bn ? "বাতিল" : "Void"}</ConfirmButton>
            </form>
          )}
        </div>
      </div>
      {sp.ok === "voided" && (
        <div className="no-print">
          <Flash ok={ok} />
        </div>
      )}
      {!voided && <VoucherPrintActions id={id} lang={lang} justSaved={sp.ok === "saved"} share={await voucherShare(id, lang)} />}

      <div className="card mx-auto w-full max-w-2xl space-y-4">
        <div className="flex justify-between">
          <div>
            <div className="text-lg font-bold">{tr(meta.label, lang)}</div>
            <div className="text-sm text-gray-500">{docNo(meta.prefix, v.id)}</div>
          </div>
          <div className="text-right">
            <div>{fmtDate(v.docDate, lang)}</div>
            {voided && <div className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-sm font-bold text-red-700">{bn ? "বাতিল" : "VOID"}</div>}
          </div>
        </div>
        <table className="w-full text-sm">
          <tbody className="[&_td]:py-1.5 [&_td:first-child]:w-44 [&_td:first-child]:text-gray-500">
            {meta.party && (
              <tr>
                <td>{meta.party === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}</td>
                <td className="font-medium">
                  {row.customer ?? row.supplier} {row.customerPhone && <span className="text-gray-500">· {row.customerPhone}</span>}
                </td>
              </tr>
            )}
            {meta.counterLabel && (
              <tr>
                <td>{tr(meta.counterLabel, lang)}</td>
                <td className="font-medium">{nm(row.counter, row.counterBn)}</td>
              </tr>
            )}
            {!meta.noAccount && (
              <tr>
                <td>{tr(meta.accountLabel, lang)}</td>
                <td className="font-medium">
                  {split ? (
                    <ul>
                      {split.map((x) => (
                        <li key={x.m} className="flex justify-between gap-4 tabular-nums">
                          <span>{cash.find((a) => `acc:${a.id}` === x.m) ? acctLabel(cash.find((a) => `acc:${a.id}` === x.m)!, lang) : x.m}</span>
                          <span>{money(x.a, lang)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    nm(row.account, row.accountBn)
                  )}
                </td>
              </tr>
            )}
            <tr>
              <td>{bn ? "টাকা" : "Amount"}</td>
              <td>
                <div className="text-xl font-bold tabular-nums">{money(v.amount, lang)}</div>
                <div className="text-xs text-gray-500 italic">{takaInWords(v.amount, lang)}</div>
              </td>
            </tr>
            {linkedComm && (
              <tr>
                <td>{lcMeta ? tr(lcMeta.label, lang) : bn ? "সাথে" : "Linked"}</td>
                <td>
                  <Link href={`/vouchers/${linkedComm.id}`} className="font-semibold text-teal-700 hover:underline">
                    {docNo(lcMeta?.prefix ?? "V", linkedComm.id)} — {money(linkedComm.amount, lang)}
                  </Link>
                  <div className="text-xs text-gray-500">
                    {v.kind === "receive" ? (bn ? "কাস্টমারের বাকি মোট কমেছে " : "Due reduced by ") : bn ? "সাপ্লায়ারের দেনা মোট কমেছে " : "Payable reduced by "}
                    {money(Number(v.amount) + Number(linkedComm.amount), lang)}
                  </div>
                </td>
              </tr>
            )}
            {v.linkedId && (
              <tr>
                <td>{parent?.kind === "receive" ? (bn ? "যে আদায়ের সাথে" : "Linked receive") : bn ? "যে পরিশোধের সাথে" : "Linked payment"}</td>
                <td>
                  <Link href={`/vouchers/${v.linkedId}`} className="font-semibold text-brand hover:underline">
                    {docNo(parent?.kind === "receive" ? "RV" : "PV", v.linkedId)}
                  </Link>
                </td>
              </tr>
            )}
            {v.note && (
              <tr>
                <td>{bn ? "নোট" : "Note"}</td>
                <td>{v.note}</td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="text-xs text-gray-400">
          {bn ? "তৈরি করেছেন: " : "Created by: "}
          {row.by ?? "—"}
        </p>
      </div>
      <BillPanel refType="voucher" id={id} initial={await attachmentsOf("voucher", id)} canEdit={!voided && (await attachReady()) && (user.perms.has("vouchers.create") || user.perms.has("vouchers.edit"))} />
    </div>
  );
}
