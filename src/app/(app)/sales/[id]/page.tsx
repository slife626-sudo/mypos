import { payMethods } from "@/lib/pay-methods";
import { saleShare } from "@/lib/share";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, saleLines, saleReturns, sales, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { SalePrintActions } from "@/components/print/SalePrintActions";
import { voidSale } from "../actions";


export default async function SaleView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const user = await requirePerm("sales.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  // দ্রুত খোলার জন্য সব খোঁজ একসাথে
  const [[row], lines, returns] = await Promise.all([
    db
    .select({
      s: sales,
      customer: customers.name,
      customerPhone: customers.phone,
      customerAddress: customers.address,
      warehouse: warehouses.name,
      company: companies.name,
      companyPhone: companies.phone,
      companyAddress: companies.address,
      createdBy: users.fullName,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .leftJoin(users, eq(users.id, sales.createdBy))
    .where(eq(sales.id, id)),
    db.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(asc(saleLines.id)),
    db.select().from(saleReturns).where(eq(saleReturns.saleId, id)).orderBy(asc(saleReturns.id)),
  ]);
  if (!row) notFound();
  const s = row.s;

  const [info, share, methods] = await Promise.all([itemInfo(lines.map((l) => l.itemId)), saleShare(id, lang), payMethods(lang)]);
  const voided = s.status === "void";
  const editable = !voided && returns.length === 0;
  const due = Number(s.total) - Number(s.paid);
  const retTotal = returns.reduce((a, r) => a + Number(r.total), 0);

  const ok = { saved: bn ? "সেভ হয়েছে" : "Saved", voided: bn ? "ইনভয়েস বাতিল হয়েছে" : "Invoice voided", returned: bn ? "ফেরত সেভ হয়েছে" : "Return saved" }[
    sp.ok ?? ""
  ];
  const err = sp.err
    ? bn
      ? "এই ইনভয়েস পরিবর্তন/বাতিল করা যাবে না (বাতিল, ফেরত আছে, বা ওয়্যারহাউসের অনুমতি নেই)"
      : "This invoice cannot be changed (voided, has returns, or no warehouse access)"
    : undefined;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href="/sales" className="text-sm text-brand hover:underline">← {bn ? "বিক্রয় তালিকা" : "Sales"}</Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {editable && user.perms.has("sales.modify") && (
            <Link href={`/sales/${id}/edit`} className="btn-outline">{bn ? "পরিবর্তন" : "Modify"}</Link>
          )}
          {!voided && user.perms.has("sales.return") && (
            <Link href={`/sales/${id}/return`} className="btn-outline">{bn ? "ফেরত নিন" : "Return"}</Link>
          )}
          {editable && user.perms.has("sales.modify") && (
            <form action={voidSale.bind(null, id)}>
              <ConfirmButton message={bn ? "ইনভয়েস বাতিল করবেন? স্টক ফেরত যাবে।" : "Void this invoice? Stock will be restored."}>
                {bn ? "বাতিল" : "Void"}
              </ConfirmButton>
            </form>
          )}
        </div>
      </div>
      {sp.ok !== "saved" && (
        <div className="no-print">
          <Flash ok={ok} err={err} />
        </div>
      )}
      {!voided && <SalePrintActions id={id} lang={lang} justSaved={sp.ok === "saved"} share={share} />}

      <div className="card space-y-5">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <div className="text-xl font-bold">{row.company}</div>
            <div className="text-sm text-gray-600">{row.warehouse}</div>
            {row.companyAddress && <div className="text-sm text-gray-600">{row.companyAddress}</div>}
            {row.companyPhone && <div className="text-sm text-gray-600">{row.companyPhone}</div>}
          </div>
          <div className="text-right">
            <div className="text-lg font-bold">
              {bn ? "ইনভয়েস" : "Invoice"} {docNo("S", s.id, s.legacyNo)}
            </div>
            <div className="text-sm">{fmtDate(s.docDate, lang)}</div>
            {voided && <div className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-sm font-bold text-red-700">{bn ? "বাতিল" : "VOID"}</div>}
          </div>
        </div>

        <div className="text-sm">
          <span className="text-gray-500">{bn ? "কাস্টমার: " : "Customer: "}</span>
          <span className="font-medium">{row.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in customer")}</span>
          {row.customerPhone && <span className="text-gray-600"> · {row.customerPhone}</span>}
          {row.customerAddress && <div className="text-gray-600">{row.customerAddress}</div>}
        </div>

        {(s.shipName || s.shipPhone || s.shipAddress) && (
          <div className="rounded-lg border border-teal-300 bg-teal-50/60 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-teal-900">🚚 {bn ? "শিপিং / প্রাপক" : "Ship to"}</b>
              {s.shipDate && <span className="rounded bg-white px-1.5 text-xs text-teal-800">{bn ? "ডেলিভারি: " : "Delivery: "}{fmtDate(s.shipDate, lang)}</span>}
              {!voided && user.perms.has("sales.create") && (
                <Link href={`/challans/${id}`} className="no-print ml-auto text-xs font-semibold text-brand hover:underline">✏️ {bn ? "প্রাপক / প্রেরক বদলান" : "Edit shipping"}</Link>
              )}
            </div>
            <div className="mt-1 font-medium">{[s.shipName, s.shipPhone].filter(Boolean).join(" · ")}</div>
            {s.shipAddress && <div className="whitespace-pre-line text-gray-700">{s.shipAddress}</div>}
            {s.shipNote && <div className="text-xs text-gray-600">{bn ? "নোট: " : "Note: "}{s.shipNote}</div>}
          </div>
        )}

        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{bn ? "আইটেম" : "Item"}</th>
              <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
              <th className="text-right">{bn ? "দাম" : "Price"}</th>
              <th className="text-right">{bn ? "ছাড়" : "Disc."}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const it = info.get(l.itemId);
              return (
                <tr key={l.id}>
                  <td>{i + 1}</td>
                  <td>
                    {it?.name}
                    {l.remarks && <div className="text-xs text-amber-700">✎ {l.remarks}</div>}
                    <span className="ml-2 font-mono text-xs text-gray-500">{it?.sku}</span>
                  </td>
                  <td className="text-right tabular-nums">
                    {prettyQty(l.qty)} {it?.unit}
                  </td>
                  <td className="text-right tabular-nums">{money(l.unitPrice, lang)}</td>
                  <td className="text-right tabular-nums">{Number(l.discount) ? money(l.discount, lang) : ""}</td>
                  <td className="text-right tabular-nums">{money(l.lineTotal, lang)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
          <Line label={bn ? "সাবটোটাল" : "Subtotal"} value={money(s.subtotal, lang)} />
          {Number(s.discount) - Number(s.roundOff) > 0.004 && <Line label={bn ? "ছাড়" : "Discount"} value={"− " + money(String(Number(s.discount) - Number(s.roundOff)), lang)} />}
          {Number(s.serviceCharge) > 0 && <Line label={bn ? "সার্ভিস চার্জ" : "Service charge"} value={"+ " + money(s.serviceCharge, lang)} />}
          {Number(s.roundOff) > 0 && <Line label={bn ? "ভাংতি ছাড়" : "Rounding"} value={"− " + money(s.roundOff, lang)} />}
          <Line label={bn ? "সর্বমোট" : "Total"} value={money(s.total, lang)} strong />
          <Line label={`${bn ? "পরিশোধ" : "Paid"} (${(methods.find((m) => m.v === s.paymentMethod)?.label ?? s.paymentMethod)})`} value={money(s.paid, lang)} />
          {due > 0 && <Line label={bn ? "বাকি" : "Due"} value={money(due, lang)} red />}
          {retTotal > 0 && <Line label={bn ? "ফেরত (মোট)" : "Returned (total)"} value={"− " + money(retTotal, lang)} />}
        </div>

        {s.note && <p className="text-sm text-gray-600">{s.note}</p>}
        <p className="text-xs text-gray-400">
          {bn ? "তৈরি করেছেন: " : "Created by: "}
          {row.createdBy ?? "—"}
        </p>
      </div>

      {returns.length > 0 && (
        <div className="card no-print">
          <h2 className="mb-2 font-semibold">{bn ? "এই ইনভয়েসের ফেরত" : "Returns on this invoice"}</h2>
          <table className="data-table">
            <thead>
              <tr>
                <th>{bn ? "নং" : "No"}</th>
                <th>{bn ? "তারিখ" : "Date"}</th>
                <th className="text-right">{bn ? "মোট" : "Total"}</th>
                <th className="text-right">{bn ? "নগদ ফেরত" : "Refunded"}</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((r) => (
                <tr key={r.id}>
                  <td>{docNo("SR", r.id)}</td>
                  <td>{fmtDate(r.docDate, lang)}</td>
                  <td className="text-right tabular-nums">{money(r.total, lang)}</td>
                  <td className="text-right tabular-nums">{money(r.refunded, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Line({ label, value, strong, red }: { label: string; value: string; strong?: boolean; red?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-t pt-1 text-base font-bold" : ""} ${red ? "text-red-600" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
