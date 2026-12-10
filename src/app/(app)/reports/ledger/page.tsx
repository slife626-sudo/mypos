import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, companies, customers, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { refLink } from "@/lib/accounting";
import { docNo, fmtDate, isDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { accountLedger, debitNature } from "@/lib/reports";
import { PrintButton } from "@/components/PrintButton";
import { fmt, fmtSigned, range } from "../params";
import { LedgerPicker, type UserOpt } from "./LedgerPicker";
import { RowSearch } from "./RowSearch";

export const metadata = { title: "Ledger" };

/**
 * লেজার — পুরনো সিস্টেমের মতো: খাত (Account) + ইউজার (কাস্টমার/সাপ্লায়ার, ঐচ্ছিক)।
 * উপরে "ব্যালান্স" সারি (মোট ডেবিট, মোট ক্রেডিট, শেষ ব্যালান্স), তারপর নতুন থেকে পুরনো লেনদেন, নিচে আগের জের।
 */
export default async function Ledger({ searchParams }: { searchParams: Promise<{ account?: string; type?: string; id?: string; from?: string; to?: string }> }) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [accs, custs, supps] = await Promise.all([
    db.select({ id: accounts.id, code: accounts.code, name: accounts.name, nameBn: accounts.nameBn, type: accounts.type, sysKey: accounts.sysKey }).from(accounts).orderBy(asc(accounts.code)),
    db.select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone, address: suppliers.address }).from(suppliers).orderBy(asc(suppliers.name)),
  ]);
  const users: UserOpt[] = [...custs.map((c) => ({ k: "customer" as const, ...c })), ...supps.map((s) => ({ k: "supplier" as const, ...s }))];

  // পার্টি (ইউজার) — পুরনো লিংক type=account&id=… হলে সেটা খাত
  const pk = sp.type === "customer" || sp.type === "supplier" ? sp.type : null;
  const party = pk ? users.find((u) => u.k === pk && u.id === Number(sp.id)) : undefined;
  const wantAcc = Number(sp.account) || (sp.type === "account" ? Number(sp.id) : 0);
  const acc =
    accs.find((a) => a.id === wantAcc) ??
    (party ? accs.find((a) => a.sysKey === (party.k === "customer" ? "ar" : "ap")) : undefined) ??
    accs.find((a) => a.sysKey === "cash") ??
    accs[0];
  const { from, to } = range({ from: isDate(sp.from) ? sp.from : party ? "2000-01-01" : undefined, to: sp.to });

  // খাতের কোড ভেতরে কাজ করে, দেখানো হয় শুধু নাম
  const accName = (a: (typeof accs)[number]) => (bn && a.nameBn ? a.nameBn : a.name);
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const coName = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const printedAt = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const sign = debitNature(acc.type) ? 1 : -1;
  const { opening, lines: raw } = await accountLedger(acc.id, from, to, party ? { kind: party.k, id: party.id } : undefined);
  // একই বিক্রয়/ক্রয়ের বিল আর সাথে দেওয়া টাকা পাশাপাশি দুই সারি না হয়ে এক সারিতে (Dr ও Cr দুটোই)
  const lines: typeof raw = [];
  for (const l of raw) {
    const prev = lines[lines.length - 1];
    if (
      prev &&
      (l.ref_type === "sale" || l.ref_type === "purchase") &&
      prev.ref_type === l.ref_type &&
      prev.ref_id === l.ref_id &&
      prev.doc_date === l.doc_date &&
      (prev.pname ?? "") === (l.pname ?? "")
    ) {
      lines[lines.length - 1] = { ...prev, debit: prev.debit + l.debit, credit: prev.credit + l.credit, memo: prev.memo || l.memo, others: prev.others || l.others };
    } else lines.push({ ...l });
  }

  // চলমান ব্যালান্স পুরনো থেকে হিসাব, দেখানো হবে নতুন থেকে
  let bal = sign * opening;
  let td = 0,
    tc = 0;
  const rows = lines.map((l) => {
    bal += sign * (l.debit - l.credit);
    td += l.debit;
    tc += l.credit;
    const link = refLink(l.ref_type, l.ref_id, { saleId: l.sale_id, purchaseId: l.purchase_id, kind: l.vkind });
    const no = l.ref_type === "sale" ? docNo("S", l.ref_id, l.legacy_no) : link.no;
    const who = l.pname ? [l.pname, l.pphone, l.paddr].filter(Boolean).join(", ") : "";
    const memo = l.memo && l.memo !== "Opening balance" ? l.memo : "";
    const particulars = who ? [who, memo].filter(Boolean).join(" — ") : memo || l.others || "";
    return { ...l, bal, href: link.href, no, particulars };
  });
  const closing = bal;
  rows.reverse();

  const meta = party ? [party.address, party.phone].filter((v) => v && String(v).trim()) : [];
  const fld = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[.95rem] focus:border-slate-400 focus:outline-none";
  const lbl = "mb-1 block text-[.72rem] tracking-[.02em] text-gray-500";
  const isAR = acc.sysKey === "ar", isAP = acc.sysKey === "ap";

  return (
    <div className="space-y-4">
      <h1 className="no-print text-[1.2rem] font-semibold text-gray-900">{bn ? "লেজার" : "Ledger"}</h1>

      <form action="/reports/ledger" className="no-print flex flex-wrap items-start gap-x-4 gap-y-3 rounded-[10px] border border-gray-200 bg-white px-4 py-3">
        <LedgerPicker
          accounts={accs.map((a) => ({ id: a.id, name: accName(a), sysKey: a.sysKey }))}
          users={users}
          accountId={acc.id}
          user={party ? { k: party.k, id: party.id } : null}
          lang={lang}
        />
        <div className="min-w-[140px] flex-[0_1_160px]">
          <label className={lbl}>{bn ? "থেকে" : "From"}</label>
          <input type="date" name="from" defaultValue={from} className={fld} />
        </div>
        <div className="min-w-[140px] flex-[0_1_160px]">
          <label className={lbl}>{bn ? "পর্যন্ত" : "To"}</label>
          <input type="date" name="to" defaultValue={to} className={fld} />
        </div>
        <div className="ml-auto flex gap-2 pt-[1.1rem]">
          <button className="btn-primary">
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current [stroke-linecap:round] [stroke-width:2]">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            {bn ? "দেখুন" : "Show"}
          </button>
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
        </div>
      </form>

      <div className="rounded-[10px] border border-gray-200 bg-white px-[1.1rem] pt-4 pb-2 print:rounded-none print:border-0 print:p-0">
        {/* প্রিন্টের লেটারহেড */}
        <div className="hidden print:block">
          <div className="flex items-end justify-between gap-6 border-b-2 border-gray-900 pb-2">
            <div>
              <div className="text-[20pt] leading-tight font-bold tracking-wide text-gray-900">{coName}</div>
              {(co?.address || co?.phone) && <div className="mt-0.5 text-[9pt] text-gray-600">{[co?.address, co?.phone].filter(Boolean).join(" · ")}</div>}
            </div>
            <div className="text-right">
              <div className="text-[14pt] font-bold tracking-[.2em] text-gray-900 uppercase">{bn ? "লেজার" : "Ledger"}</div>
              <div className="text-[8.5pt] text-gray-500">{bn ? "হিসাবের বিবরণী" : "Statement of account"}</div>
            </div>
          </div>
          <div className="mt-3 mb-3 grid grid-cols-2 gap-4 border-b border-gray-300 pb-3 text-[9.5pt]">
            <div>
              <div className="text-[8pt] tracking-wide text-gray-500 uppercase">{bn ? "খাত" : "Account"}</div>
              <div className="text-[12pt] font-bold text-gray-900">{accName(acc)}</div>
              <div className="mt-1 text-gray-700">
                {bn ? "সময়কাল: " : "Period: "}
                <b>
                  {fmtDate(from, lang)} – {fmtDate(to, lang)}
                </b>
              </div>
            </div>
            {party ? (
              <div className="rounded border border-gray-300 px-3 py-2">
                <div className="text-[8pt] tracking-wide text-gray-500 uppercase">{party.k === "customer" ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier"}</div>
                <div className="text-[11pt] font-bold text-gray-900">{party.name}</div>
                {meta.map((m) => (
                  <div key={m} className="text-gray-700">{m}</div>
                ))}
              </div>
            ) : (
              <div />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 pb-3 print:hidden">
          <div>
            <div className="text-[1.5rem] leading-tight font-bold text-gray-900">{accName(acc)}</div>
            <div className="mt-1 text-[.82rem] text-gray-500">
              {bn ? "লেজার" : "Ledger"} · {fmtDate(from, lang)} – {fmtDate(to, lang)}
            </div>
          </div>
          {party && (
            <div className="max-w-[45%] text-right">
              <div className="text-[.95rem] font-semibold text-gray-900">{party.name}</div>
              {meta.map((m) => (
                <div key={m} className="text-[.8rem] leading-snug text-gray-500">{m}</div>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end pb-2">
          <RowSearch tableId="rpt" label={bn ? "খুঁজুন:" : "Search:"} />
        </div>
        <div className="overflow-x-auto print:overflow-visible">
          <table id="rpt" className="w-full text-[.9rem] print:text-[9pt]">
            <thead>
              <tr className="border-b border-gray-300 text-[.72rem] font-semibold tracking-[.03em] text-gray-500 print:border-y-2 print:border-gray-800 print:text-gray-900 [&_th]:px-[.6rem] [&_th]:py-2">
                <th className="text-left">{bn ? "তারিখ" : "Date"}</th>
                <th className="text-left">{bn ? "রেফারেন্স" : "Reference"}</th>
                <th className="text-left">{bn ? "বিবরণ" : "Particulars"}</th>
                <th className="text-right">{bn ? "ডেবিট" : "Dr"}</th>
                <th className="text-right">{bn ? "ক্রেডিট" : "Cr"}</th>
                <th className="text-right">{bn ? "ব্যালান্স" : "Balance"}</th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-[#eef0f3] [&_td]:px-[.6rem] [&_td]:py-2">
              <tr className="bg-gray-50 font-semibold">
                <td />
                <td />
                <td className="text-right text-gray-700">{bn ? "ব্যালান্স" : "Balance"}</td>
                <td className="text-right tabular-nums">{fmt(td)}</td>
                <td className="text-right tabular-nums">{fmt(tc)}</td>
                <td className="text-right tabular-nums">{fmtSigned(closing)}</td>
              </tr>
              {rows.map((l) => (
                <tr key={l.line_id} data-row className="hover:bg-gray-50">
                  <td className="whitespace-nowrap">{fmtDate(l.doc_date, lang)}</td>
                  <td className="whitespace-nowrap">
                    {l.href === "#" ? l.no : <Link href={l.href} className="text-[#134621] hover:underline">{l.no}</Link>}
                  </td>
                  <td>{l.particulars}</td>
                  <td className="text-right tabular-nums">{l.debit ? fmt(l.debit) : ""}</td>
                  <td className="text-right tabular-nums">{l.credit ? fmt(l.credit) : ""}</td>
                  <td className="text-right tabular-nums">{fmtSigned(l.bal)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-gray-500">{bn ? "এই সময়ে কোনো লেনদেন নেই" : "No transactions in this period"}</td>
                </tr>
              )}
              <tr className="bg-gray-50 font-semibold">
                <td />
                <td />
                <td className="text-right text-gray-700">{bn ? "আগের জের (প্রারম্ভিক ব্যালান্স)" : "Opening Balance"}</td>
                <td />
                <td />
                <td className="text-right tabular-nums">{fmtSigned(sign * opening)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-6 hidden justify-between border-t border-gray-300 pt-1 text-[8pt] text-gray-500 print:flex">
          <span>
            {bn ? "প্রিন্ট: " : "Printed: "}
            {printedAt}
          </span>
          <span>MY ERP</span>
        </div>
        {lines.length === 5000 && <p className="py-2 text-xs text-gray-500">{bn ? "প্রথম ৫০০০টি লেনদেন দেখানো হচ্ছে — তারিখের সীমা ছোট করুন" : "Showing first 5000 lines — narrow the dates"}</p>}
      </div>

      {party && (isAR || isAP) && closing > 0.004 && user.perms.has("vouchers.create") && (
        <div className="no-print">
          <Link href={`/vouchers/new?kind=${isAR ? "receive" : "payment"}&party=${party.id}`} className="btn-primary">
            {isAR ? (bn ? "আদায় নিন" : "Receive payment") : bn ? "পরিশোধ করুন" : "Make payment"}
          </Link>
        </div>
      )}
    </div>
  );
}
