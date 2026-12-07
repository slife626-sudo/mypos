import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { REF_LABEL, refLink } from "@/lib/accounting";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { debitNature, ledgerLines, partyLines } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";
import { LedgerPicker } from "./LedgerPicker";

export const metadata = { title: "Ledger" };

type Kind = "account" | "customer" | "supplier";

/**
 * এক লেজারেই সব: হিসাবের খাত, কাস্টমার বা সাপ্লায়ার।
 * প্রারম্ভিক ব্যালান্স → প্রতিটা লেনদেন → চলমান ব্যালান্স → সমাপনী ব্যালান্স
 */
export default async function Ledger({ searchParams }: { searchParams: Promise<{ type?: string; id?: string; account?: string; from?: string; to?: string }> }) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind: Kind = sp.type === "customer" || sp.type === "supplier" ? sp.type : "account";
  // পার্টির লেজারে ডিফল্ট: শুরু থেকে (যাতে পুরো ইতিহাস দেখা যায়)
  const { from, to } = range({ from: sp.from ?? (kind === "account" ? undefined : "2000-01-01"), to: sp.to });

  const [accs, custs, supps] = await Promise.all([
    db.select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn, type: accounts.type, sysKey: accounts.sysKey }).from(accounts).orderBy(asc(accounts.code)),
    db.select({ id: customers.id, name: customers.name, phone: customers.phone }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone }).from(suppliers).orderBy(asc(suppliers.name)),
  ]);
  const lists = {
    account: accs.map((a) => ({ id: a.id, name: `${a.code} — ${bn && a.nameBn ? a.nameBn : a.name}` })),
    customer: custs.map((p) => ({ id: p.id, name: p.name + (p.phone ? ` — ${p.phone}` : "") })),
    supplier: supps.map((p) => ({ id: p.id, name: p.name + (p.phone ? ` — ${p.phone}` : "") })),
  };

  const wantId = Number(sp.id ?? sp.account);
  const acc = kind === "account" ? (accs.find((a) => a.id === wantId) ?? accs.find((a) => a.sysKey === "cash") ?? accs[0]) : undefined;
  const party = kind === "customer" ? custs.find((p) => p.id === wantId) : kind === "supplier" ? supps.find((p) => p.id === wantId) : undefined;

  type Row = { key: string; date: string; refType: string; refId: number; saleId: number | null; purchaseId: number | null; vkind: string | null; particulars: string; debit: number; credit: number };
  let opening = 0;
  let rows: Row[] = [];
  let sign = 1;
  if (acc) {
    sign = debitNature(acc.type) ? 1 : -1;
    const d = await ledgerLines([acc.id], from, to);
    opening = d.opening;
    rows = d.lines.map((l) => ({
      key: "l" + l.line_id,
      date: l.doc_date,
      refType: l.ref_type,
      refId: l.ref_id,
      saleId: l.sale_id,
      purchaseId: l.purchase_id,
      vkind: l.vkind,
      particulars: [l.party, l.others, l.memo].filter(Boolean).join(" · "),
      debit: l.debit,
      credit: l.credit,
    }));
  } else if (party) {
    // কাস্টমার: ডেবিট = বাকি বাড়ে; সাপ্লায়ার: ক্রেডিট = দেনা বাড়ে
    sign = kind === "customer" ? 1 : -1;
    const d = await partyLines(kind as "customer" | "supplier", party.id, from, to);
    opening = d.opening;
    rows = d.lines.map((l) => ({
      key: "e" + l.entry_id,
      date: l.doc_date,
      refType: l.ref_type,
      refId: l.ref_id,
      saleId: l.sale_id,
      purchaseId: l.purchase_id,
      vkind: l.vkind,
      particulars: l.memo && l.memo !== "Opening balance" ? l.memo : "",
      debit: l.debit,
      credit: l.credit,
    }));
  }

  let bal = sign * opening;
  let td = 0,
    tc = 0;
  const title = acc
    ? `${acc.code} — ${bn && acc.nameBn ? acc.nameBn : acc.name}`
    : party
      ? `${kind === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}: ${party.name}${party.phone ? " · " + party.phone : ""}`
      : "";
  const balLabel = kind === "customer" ? (bn ? "বাকি" : "Due") : kind === "supplier" ? (bn ? "দেনা" : "Payable") : bn ? "ব্যালান্স" : "Balance";
  const drLabel = kind === "customer" ? (bn ? "বিক্রয়/বাকি (+)" : "Charged (+)") : kind === "supplier" ? (bn ? "পরিশোধ/ফেরত (−)" : "Paid / returned (−)") : bn ? "ডেবিট" : "Debit";
  const crLabel = kind === "customer" ? (bn ? "আদায়/ফেরত (−)" : "Received (−)") : kind === "supplier" ? (bn ? "ক্রয়/দেনা (+)" : "Purchased (+)") : bn ? "ক্রেডিট" : "Credit";
  const isParty = kind !== "account";

  return (
    <div className="space-y-4">
      <ReportHead title={bn ? "লেজার" : "Ledger"} sub={title} action="/reports/ledger" lang={lang}>
        <LedgerPicker kind={kind} id={acc ? String(acc.id) : party ? String(party.id) : ""} lists={lists} lang={lang} />
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>

      {!acc && !party && <p className="card text-sm text-gray-500">{bn ? "তালিকা থেকে একজন বাছুন, তারপর \"দেখুন\" চাপুন।" : "Pick one from the list and press Show."}</p>}

      {(acc || party) && (
        <div className="card overflow-x-auto p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th>{bn ? "তারিখ" : "Date"}</th>
                <th>{bn ? "ধরন" : "Type"}</th>
                <th>{bn ? "ডকুমেন্ট" : "Doc"}</th>
                <th>{bn ? "বিবরণ" : "Particulars"}</th>
                <th className="text-right">{drLabel}</th>
                <th className="text-right">{crLabel}</th>
                <th className="text-right">{balLabel}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-gray-50 font-medium">
                <td colSpan={6}>{isParty ? (bn ? "আগের জের" : "Brought forward") : bn ? "প্রারম্ভিক ব্যালান্স" : "Opening balance"}</td>
                <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
              </tr>
              {rows.map((l) => {
                bal += sign * (l.debit - l.credit);
                td += l.debit;
                tc += l.credit;
                const link = refLink(l.refType, l.refId, { saleId: l.saleId, purchaseId: l.purchaseId, kind: l.vkind });
                return (
                  <tr key={l.key}>
                    <td className="whitespace-nowrap">{fmtDate(l.date, lang)}</td>
                    <td>{REF_LABEL[l.refType] ? tr(REF_LABEL[l.refType], lang) : l.refType}</td>
                    <td>{link.href === "#" ? link.no : <Link href={link.href} className="text-brand hover:underline">{link.no}</Link>}</td>
                    <td className="text-gray-600">{l.particulars}</td>
                    <td className="text-right tabular-nums">{l.debit ? fmt(l.debit) : ""}</td>
                    <td className="text-right tabular-nums">{l.credit ? fmt(l.credit) : ""}</td>
                    <td className={`text-right font-medium tabular-nums ${isParty && bal > 0.004 ? "text-red-600" : ""}`}>{fmtSigned(bal)}</td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-gray-500">{bn ? "এই সময়ে কোনো লেনদেন নেই" : "No transactions in this period"}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
                <td colSpan={4}>
                  {kind === "customer" ? (bn ? "মোট / বর্তমান বাকি" : "Total / current due") : kind === "supplier" ? (bn ? "মোট / বর্তমান দেনা" : "Total / current payable") : bn ? "মোট / সমাপনী ব্যালান্স" : "Total / closing balance"}
                </td>
                <td className="text-right tabular-nums">{fmt(td)}</td>
                <td className="text-right tabular-nums">{fmt(tc)}</td>
                <td className={`text-right tabular-nums ${isParty && bal > 0.004 ? "text-red-600" : ""}`}>{fmtSigned(bal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {rows.length === 5000 && <p className="text-xs text-gray-500">{bn ? "প্রথম ৫০০০টি লেনদেন দেখানো হচ্ছে — তারিখের সীমা ছোট করুন" : "Showing first 5000 lines — narrow the dates"}</p>}

      {party && bal > 0.004 && user.perms.has("vouchers.create") && (
        <div className="no-print">
          <Link href={`/vouchers/new?kind=${kind === "customer" ? "receive" : "payment"}&party=${party.id}`} className="btn-primary">
            {kind === "customer" ? (bn ? "আদায় নিন" : "Receive payment") : bn ? "পরিশোধ করুন" : "Make payment"}
          </Link>
        </div>
      )}
    </div>
  );
}
