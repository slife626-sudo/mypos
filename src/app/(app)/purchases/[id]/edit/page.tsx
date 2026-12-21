import { payMethods } from "@/lib/pay-methods";
import { readSplit } from "@/lib/pay-split";
import { loadSplit, splitReady } from "@/lib/pay-split-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { purchaseLines, purchaseReturns, purchases } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, itemInfo, itemVariantLists } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor } from "@/components/DocEditor";
import { hitMeta } from "@/lib/item-hit";
import { updatePurchase } from "../../actions";

export const metadata = { title: "Edit purchase" };

export default async function EditPurchase({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("purchases.create");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";

  const [[p], lines, [ret]] = await Promise.all([
    db.select().from(purchases).where(eq(purchases.id, id)),
    db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id)).orderBy(asc(purchaseLines.id)),
    db.select({ id: purchaseReturns.id }).from(purchaseReturns).where(eq(purchaseReturns.purchaseId, id)).limit(1),
  ]);
  if (!p) notFound();
  const no = `P-${String(id).padStart(6, "0")}`;
  if (p.status !== "posted" || ret) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        {bn ? "বাতিল বা ফেরত থাকা ক্রয় পরিবর্তন করা যায় না। " : "Voided purchases or purchases with returns cannot be modified. "}
        <Link href={`/purchases/${id}`} className="underline">{no}</Link>
      </p>
    );
  }

  const [warehouses, parties, info] = await Promise.all([allowedWarehouses(user, { noFair: true }), partyOptionsWithBalance("supplier"), itemInfo(lines.map((l) => l.itemId))]);
  const vlist = await itemVariantLists(lines.map((l) => l.itemId));
  // এই ক্রয়ের নিজের দেনা বাদ দিয়ে "পূর্বের জের"
  const ownDue = Number(p.total) - Number(p.paid);
  const partiesPrev = parties.map((x) => (x.id === p.supplierId ? { ...x, balance: x.balance - ownDue } : x));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {bn ? "ক্রয় পরিবর্তন" : "Modify purchase"} — <Link href={`/purchases/${id}`} className="text-brand hover:underline">{no}</Link>
      </h1>
      <DocEditor methods={await payMethods(lang)}
        canSplit={await splitReady()}
        mode="purchase"
        lang={lang}
        action={updatePurchase.bind(null, id)}
        warehouses={warehouses}
        parties={partiesPrev}
        initial={{
          docDate: p.docDate,
          warehouseId: p.warehouseId,
          partyId: p.supplierId,
          supplierRef: p.supplierRef ?? "",
          discount: String(Number(p.discount)),
          serviceCharge: String(Number(p.serviceCharge)),
          paid: String(Number(p.paid)),
          paymentMethod: p.paymentMethod,
          paySplit: readSplit(await loadSplit("purchases", id)),
          note: p.note ?? "",
          lines: lines.map((l) => {
            const it = info.get(l.itemId);
            return {
              itemId: l.itemId,
              sku: it?.sku ?? "",
              name: it?.name ?? "",
              unit: it?.unit ?? "",
              qty: prettyQty(l.qty),
              price: String(Number(l.unitPrice)),
              discount: String(Number(l.discount)),
              stock: null,
              barcode: l.barcode ?? it?.barcode ?? null,
              variants: vlist.get(l.itemId) ?? null,
              meta: hitMeta({ publisher: it?.publisher, author: it?.author, vdesc: it?.vdesc, variants: vlist.get(l.itemId) }),
              mrp: Number(it?.salePrice ?? 0),
              cost: Number(it?.purchasePrice ?? 0),
              remarks: l.remarks ?? "",
            };
          }),
        }}
      />
    </div>
  );
}
