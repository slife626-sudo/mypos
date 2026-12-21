import { payMethods } from "@/lib/pay-methods";
import { readSplit } from "@/lib/pay-split";
import { loadSplit, splitReady } from "@/lib/pay-split-server";
import { shipFromRow } from "@/lib/shipping";
import { courierFlagOf } from "@/lib/courier";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { items, saleLines, saleReturns, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, docNo, itemInfo, itemVariantLists } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor } from "@/components/DocEditor";
import { hitMeta } from "@/lib/item-hit";
import { updateSale } from "../../actions";

export default async function EditSale({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("sales.modify");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";

  const [[s], lines, [ret]] = await Promise.all([
    db.select().from(sales).where(eq(sales.id, id)),
    db.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(asc(saleLines.id)),
    db.select({ id: saleReturns.id }).from(saleReturns).where(eq(saleReturns.saleId, id)).limit(1),
  ]);
  if (!s) notFound();
  if (s.status !== "posted" || ret) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        {bn ? "বাতিল বা ফেরত থাকা ইনভয়েস পরিবর্তন করা যায় না। " : "Voided invoices or invoices with returns cannot be modified. "}
        <Link href={`/sales/${id}`} className="underline">{docNo("S", id, s.legacyNo)}</Link>
      </p>
    );
  }

  const ids = [...new Set(lines.map((l) => l.itemId))];
  const [warehouses, parties, info, tierRows] = await Promise.all([
    allowedWarehouses(user, { noFair: true }),
    partyOptionsWithBalance("customer"),
    itemInfo(ids),
    ids.length ? db.select({ id: items.id, tiers: items.priceTiers }).from(items).where(inArray(items.id, ids)) : Promise.resolve([]),
  ]);
  const tierMap = new Map(tierRows.map((r) => [r.id, r.tiers]));
  const vlist = await itemVariantLists(ids);

  // এই ইনভয়েসের নিজের বাকি বাদ দিয়ে "পূর্বের জের" (ফর্মে নতুন বাকি আবার যোগ হবে)
  const ownDue = Number(s.total) - Number(s.paid);
  const partiesPrev = parties.map((p) => (p.id === s.customerId ? { ...p, balance: p.balance - ownDue } : p));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {bn ? "বিক্রয় পরিবর্তন" : "Modify sale"} — {docNo("S", id, s.legacyNo)}
      </h1>
      <DocEditor methods={await payMethods(lang)}
        canSplit={await splitReady()}
        mode="sale"
        lang={lang}
        action={updateSale.bind(null, id)}
        warehouses={warehouses}
        parties={partiesPrev}
        initial={{
          docDate: s.docDate,
          warehouseId: s.warehouseId,
          partyId: s.customerId,
          discount: String(Math.round((Number(s.discount) - Number(s.roundOff)) * 100) / 100),
          serviceCharge: String(Number(s.serviceCharge)),
          paid: String(Number(s.paid)),
          paymentMethod: s.paymentMethod,
          paySplit: readSplit(await loadSplit("sales", id)),
          note: s.note ?? "",
          ship: shipFromRow(s, await courierFlagOf(id)),
          priceTier: lines.find((l) => l.priceTier)?.priceTier ?? "",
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
              tier: l.priceTier ?? "",
              discAuto: false,
              tiers: tierMap.get(l.itemId) ?? null,
            };
          }),
        }}
      />
    </div>
  );
}
