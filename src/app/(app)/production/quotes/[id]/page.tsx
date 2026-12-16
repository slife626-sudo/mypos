import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { productionQuotes } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { productionReady } from "@/lib/production";
import { cleanLines, cleanOpts, type QShape } from "@/lib/quote-calc";
import { NotReady } from "../../NotReady";
import { quoteLists } from "../load";
import { QuoteEditor } from "../QuoteEditor";

export const metadata = { title: "খরচের হিসাব" };

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const id = Number((await params).id);
  const [q] = Number.isInteger(id) && id > 0 && id < 2e9 ? await db.select().from(productionQuotes).where(eq(productionQuotes.id, id)) : [];
  if (!q) notFound();
  return (
    <QuoteEditor
      key={id}
      lists={await quoteLists()}
      can={{ work: user.perms.has("production.work"), receive: user.perms.has("vouchers.create") }}
      status={q.status as "open" | "accepted" | "lost"}
      orderId={q.orderId}
      startKey=""
      init={{
        id, date: q.docDate, kind: q.kind as "client" | "own", shape: q.shape as QShape, title: q.title, spec: q.spec ?? "", itemId: q.itemId, customerId: q.customerId, customerName: q.customerName ?? "", customerPhone: q.customerPhone ?? "",
        qty: String(q.qty), pages: q.pages ? String(q.pages) : "", formaPages: String(q.formaPages), lines: cleanLines(q.lines).lines, opts: cleanOpts(q.opts).opts, note: q.note ?? "",
      }}
    />
  );
}
