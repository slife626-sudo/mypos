import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { customers, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { REF_LABEL, refLink } from "@/lib/accounting";
import { fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { partyLines } from "@/lib/reports";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "../params";

export const metadata = { title: "Party ledger" };

/** কাস্টমার / সাপ্লায়ারের লেজার — কবে কী বিক্রি/কেনা, কত আদায়/পরিশোধ, এখন কত বাকি */
export default async function PartyLedger({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; id?: string; from?: string; to?: string }>;
}) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind = sp.type === "supplier" ? "supplier" : "customer";
  const { from, to } = range({ from: sp.from ?? "2000-01-01", to: sp.to });
  const t = kind === "customer" ? customers : suppliers;
  const list = await db.select({ id: t.id, name: t.name, phone: t.phone }).from(t).where(eq(t.active, true)).orderBy(asc(t.name));
  const party = list.find((p) => p.id === Number(sp.id));
  const data = party ? await partyLines(kind, party.id, from, to) : null;
  // কাস্টমার: ডেবিট = বাকি বাড়ে; সাপ্লায়ার: ক্রেডিট = দেনা বাড়ে
  const sign = kind === "customer" ? 1 : -1;
  let bal = data ? sign * data.opening : 0;

  return (
    <div className="space-y-4">
      <ReportHead
        title={kind === "customer" ? (bn ? "কাস্টমার লেজার" : "Customer ledger") : bn ? "সাপ্লায়ার লেজার" : "Supplier ledger"}
        sub={party ? `${party.name}${party.phone ? " · " + party.phone : ""}` : ""}
        action="/reports/party"
        lang={lang}
      >
        <Field label={bn ? "ধরন" : "Type"}>
          <select name="type" defaultValue={kind} className="input w-36">
            <option value="customer">{bn ? "কাস্টমার" : "Customer"}</option>
            <option value="supplier">{bn ? "সাপ্লায়ার" : "Supplier"}</option>
          </select>
        </Field>
        <Field label={kind === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}>
          <select name="id" defaultValue={party?.id ?? ""} className="input w-72">
            <option value="">—</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.phone ? ` — ${p.phone}` : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label={bn ? "থেকে" : "From"}>
          <input type="date" name="from" defaultValue={from} className="input" />
        </Field>
        <Field label={bn ? "পর্যন্ত" : "To"}>
          <input type="date" name="to" defaultValue={to} className="input" />
        </Field>
      </ReportHead>
      <p className="no-print text-xs text-gray-500">
        {bn ? "ধরন বদলালে আগে একবার \"দেখুন\" চাপুন, তারপর তালিকা থেকে নাম বাছুন।" : "After changing the type, press Show once to load the list."}
      </p>

      {!party && <p className="card text-sm text-gray-500">{bn ? "তালিকা থেকে একজন বাছুন।" : "Pick one from the list."}</p>}

      {party && data && (
        <>
          <div className="card overflow-x-auto p-0">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{bn ? "তারিখ" : "Date"}</th>
                  <th>{bn ? "ধরন" : "Type"}</th>
                  <th>{bn ? "ডকুমেন্ট" : "Doc"}</th>
                  <th className="text-right">
                    {kind === "customer" ? (bn ? "বিক্রয়/বাকি (+)" : "Charged (+)") : bn ? "পরিশোধ/ফেরত (−)" : "Paid / returned (−)"}
                  </th>
                  <th className="text-right">
                    {kind === "customer" ? (bn ? "আদায়/ফেরত (−)" : "Received (−)") : bn ? "ক্রয়/দেনা (+)" : "Purchased (+)"}
                  </th>
                  <th className="text-right">{kind === "customer" ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable"}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-gray-50 font-medium">
                  <td colSpan={5}>{bn ? "আগের জের" : "Brought forward"}</td>
                  <td className="text-right tabular-nums">{fmtSigned(bal)}</td>
                </tr>
                {data.lines.map((l) => {
                  bal += sign * (l.debit - l.credit);
                  const link = refLink(l.ref_type, l.ref_id, { saleId: l.sale_id, purchaseId: l.purchase_id, kind: l.vkind });
                  return (
                    <tr key={l.entry_id}>
                      <td className="whitespace-nowrap">{fmtDate(l.doc_date, lang)}</td>
                      <td>{REF_LABEL[l.ref_type] ? tr(REF_LABEL[l.ref_type], lang) : l.ref_type}</td>
                      <td>
                        {link.href === "#" ? link.no : <Link href={link.href} className="text-brand hover:underline">{link.no}</Link>}
                      </td>
                      <td className="text-right tabular-nums">{l.debit ? fmt(l.debit) : ""}</td>
                      <td className="text-right tabular-nums">{l.credit ? fmt(l.credit) : ""}</td>
                      <td className={`text-right font-medium tabular-nums ${bal > 0 ? "text-red-600" : ""}`}>{fmtSigned(bal)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
                  <td colSpan={5}>{kind === "customer" ? (bn ? "বর্তমান বাকি" : "Current due") : bn ? "বর্তমান দেনা" : "Current payable"}</td>
                  <td className={`text-right tabular-nums ${bal > 0 ? "text-red-600" : ""}`}>{fmtSigned(bal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {bal > 0 && user.perms.has("vouchers.create") && (
            <div className="no-print">
              <Link href={`/vouchers/new?kind=${kind === "customer" ? "receive" : "payment"}&party=${party.id}`} className="btn-primary">
                {kind === "customer" ? (bn ? "আদায় নিন" : "Receive payment") : bn ? "পরিশোধ করুন" : "Make payment"}
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
