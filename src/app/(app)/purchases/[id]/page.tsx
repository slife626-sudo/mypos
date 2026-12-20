import { purchaseShare } from "@/lib/share";
import { BillPanel } from "@/components/BillPanel";
import { attachReady, attachmentsOf } from "@/lib/attachments";
import Link from "next/link";
import { payMethods } from "@/lib/pay-methods";
import { readSplit } from "@/lib/pay-split";
import { loadSplit } from "@/lib/pay-split-server";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { purchaseLines, purchaseReturns, purchases, suppliers, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { barcodeDescs, docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { CostAlert } from "@/components/CostAlert";
import { DocLinesTable } from "@/components/DocLinesTable";
import { Flash } from "@/components/Flash";
import { PurchasePrintActions } from "@/components/print/PurchasePrintActions";

export default async function PurchaseView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  const user = await requirePerm("purchases.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  // দ্রুত খোলার জন্য সব খোঁজ একসাথে
  const [[row], lines, returns] = await Promise.all([
    db
    .select({ p: purchases, supplier: suppliers.name, supplierPhone: suppliers.phone, warehouse: warehouses.name, createdBy: users.fullName })
    .from(purchases)
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .innerJoin(warehouses, eq(warehouses.id, purchases.warehouseId))
    .leftJoin(users, eq(users.id, purchases.createdBy))
    .where(eq(purchases.id, id)),
    db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id)).orderBy(asc(purchaseLines.id)),
    db.select().from(purchaseReturns).where(eq(purchaseReturns.purchaseId, id)).orderBy(asc(purchaseReturns.id)),
  ]);
  if (!row) notFound();
  const p = row.p;

  const [info, share, bdesc] = await Promise.all([itemInfo(lines.map((l) => l.itemId)), purchaseShare(id, lang), barcodeDescs(lines)]);
  const due = Number(p.total) - Number(p.paid);
  const [split, methods] = await Promise.all([loadSplit("purchases", id).then(readSplit), payMethods(lang)]);
  const ok = { saved: bn ? "সেভ হয়েছে" : "Saved", returned: bn ? "ফেরত সেভ হয়েছে" : "Return saved" }[sp.ok ?? ""];

  return (
    <div className="space-y-4">
      <CostAlert />
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href="/purchases" className="text-sm text-brand hover:underline">← {bn ? "ক্রয় তালিকা" : "Purchases"}</Link>
        <div className="ml-auto flex gap-2">
          {user.perms.has("purchases.return") && (
            <Link href={`/purchases/${id}/return`} className="btn-outline">{bn ? "সাপ্লায়ারকে ফেরত" : "Return to supplier"}</Link>
          )}
        </div>
      </div>
      {sp.ok !== "saved" && (
        <div className="no-print">
          <Flash ok={ok} />
        </div>
      )}
      {p.status === "posted" && <PurchasePrintActions id={id} lang={lang} justSaved={sp.ok === "saved"} share={share} />}

      <div className="card space-y-5">
        <div className="flex flex-wrap justify-between gap-4">
          <div className="text-sm">
            <div className="text-gray-500">{bn ? "সাপ্লায়ার" : "Supplier"}</div>
            <div className="text-lg font-bold">{row.supplier ?? "—"}</div>
            {row.supplierPhone && <div className="text-gray-600">{row.supplierPhone}</div>}
            {p.supplierRef && (
              <div className="text-gray-600">
                {bn ? "চালান নং: " : "Ref: "}
                {p.supplierRef}
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-lg font-bold">
              {bn ? "ক্রয়" : "Purchase"} {docNo("P", p.id, p.legacyNo)}
            </div>
            <div className="text-sm">{fmtDate(p.docDate, lang)}</div>
            <div className="text-sm text-gray-600">{row.warehouse}</div>
          </div>
        </div>

        <DocLinesTable lines={lines} info={info} bdesc={bdesc} subtotal={p.subtotal} lang={lang} />

        <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
          <Line label={bn ? "সাবটোটাল" : "Subtotal"} value={money(p.subtotal, lang)} />
          {Number(p.discount) > 0 && <Line label={bn ? "ছাড়" : "Discount"} value={"− " + money(p.discount, lang)} />}
          {Number(p.serviceCharge) > 0 && <Line label={bn ? "ডেলিভারি/সার্ভিস চার্জ" : "Delivery/service charge"} value={"+ " + money(p.serviceCharge, lang)} />}
          <Line label={bn ? "সর্বমোট" : "Total"} value={money(p.total, lang)} strong />
          <Line label={bn ? "পরিশোধ" : "Paid"} value={money(p.paid, lang)} />
          {split?.map((x) => (
            <Line key={x.m} label={`  · ${methods.find((m) => m.v === x.m)?.label ?? x.m}`} value={money(x.a, lang)} />
          ))}
          {due > 0 && <Line label={bn ? "বাকি (পাওনা)" : "Due"} value={money(due, lang)} red />}
        </div>
        {p.note && <p className="text-sm text-gray-600">{p.note}</p>}
        <p className="text-xs text-gray-400">
          {bn ? "তৈরি করেছেন: " : "Created by: "}
          {row.createdBy ?? "—"}
        </p>
      </div>

      {returns.length > 0 && (
        <div className="card no-print">
          <h2 className="mb-2 font-semibold">{bn ? "এই ক্রয়ের ফেরত" : "Returns on this purchase"}</h2>
          <table className="data-table">
            <thead>
              <tr>
                <th>{bn ? "নং" : "No"}</th>
                <th>{bn ? "তারিখ" : "Date"}</th>
                <th className="text-right">{bn ? "মোট" : "Total"}</th>
                <th className="text-right">{bn ? "নগদ ফেরত পেয়েছি" : "Refunded"}</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((r) => (
                <tr key={r.id}>
                  <td>{docNo("PR", r.id)}</td>
                  <td>{fmtDate(r.docDate, lang)}</td>
                  <td className="text-right tabular-nums">{money(r.total, lang)}</td>
                  <td className="text-right tabular-nums">{money(r.refunded, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <BillPanel refType="purchase" id={id} initial={await attachmentsOf("purchase", id)} canEdit={(await attachReady()) && (user.perms.has("purchases.create") || user.perms.has("purchases.edit"))} />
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
