import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { purchaseLines, purchases } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { returnedSoFar } from "@/lib/doc-actions";
import { purchaseChargeLeft } from "@/lib/sale-return";
import { docNo, itemInfo, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { ReturnEditor } from "@/components/ReturnEditor";
import { createPurchaseReturn } from "../../actions";

export default async function PurchaseReturnPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("purchases.return");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();

  const [p] = await db.select().from(purchases).where(eq(purchases.id, id));
  if (!p) notFound();
  const lines = await db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id)).orderBy(asc(purchaseLines.id));
  const [info, returned, chargeLeft] = await Promise.all([
    itemInfo(lines.map((l) => l.itemId)),
    returnedSoFar("purchase_return_lines", lines.map((l) => l.id)),
    purchaseChargeLeft(id, p.serviceCharge),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {lang === "bn" ? "ক্রয় ফেরত (সাপ্লায়ারকে)" : "Purchase return"} — {docNo("P", id, p.legacyNo)}
      </h1>
      <ReturnEditor
        lang={lang}
        action={createPurchaseReturn.bind(null, id)}
        today={todayDhaka()}
        subtotal={Number(p.subtotal)}
        total={Number(p.total) - Number(p.serviceCharge)}
        charge={Number(chargeLeft) / 100}
        lines={lines.map((l) => ({
          id: l.id,
          sku: info.get(l.itemId)?.sku ?? "",
          name: info.get(l.itemId)?.name ?? "",
          qty: Number(l.qty),
          returned: Number(returned.get(l.id) ?? 0n) / 1000,
          lineTotal: Number(l.lineTotal),
        }))}
      />
    </div>
  );
}
