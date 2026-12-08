import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { saleLines, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { returnedSoFar } from "@/lib/doc-actions";
import { saleChargeLeft } from "@/lib/sale-return";
import { docNo, itemInfo, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { ReturnEditor } from "@/components/ReturnEditor";
import { createSaleReturn } from "../../actions";

export default async function SaleReturnPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("sales.return");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();

  const [s] = await db.select().from(sales).where(eq(sales.id, id));
  if (!s || s.status !== "posted") notFound();
  const lines = await db.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(asc(saleLines.id));
  const [info, returned, chargeLeft] = await Promise.all([
    itemInfo(lines.map((l) => l.itemId)),
    returnedSoFar("sale_return_lines", lines.map((l) => l.id)),
    saleChargeLeft(id, s.serviceCharge),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {lang === "bn" ? "বিক্রয় ফেরত" : "Sale return"} — {docNo("S", id, s.legacyNo)}
      </h1>
      <ReturnEditor
        lang={lang}
        action={createSaleReturn.bind(null, id)}
        today={todayDhaka()}
        subtotal={Number(s.subtotal)}
        total={Number(s.total) - Number(s.serviceCharge)}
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
