import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { transferLines, transfers, users, warehouses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, docNo, fmtDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { receiveTransfer } from "../../actions";
import { ReceiveForm, type RecvLine } from "../../ReceiveForm";

export const metadata = { title: "Receive transfer" };

export default async function ReceiveTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user.perms.has("transfers.receive") && !user.perms.has("transfers.manage")) redirect("/dashboard?denied=1");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const fromW = alias(warehouses, "from_w");
  const toW = alias(warehouses, "to_w");
  const [row] = await db
    .select({ t: transfers, from: fromW.name, to: toW.name, by: users.fullName })
    .from(transfers)
    .innerJoin(fromW, eq(fromW.id, transfers.fromWarehouseId))
    .innerJoin(toW, eq(toW.id, transfers.toWarehouseId))
    .leftJoin(users, eq(users.id, transfers.createdBy))
    .where(eq(transfers.id, id));
  if (!row) notFound();
  if (row.t.status !== "pending") redirect(`/transfers/${id}`);
  const allowed = await canUseWarehouse(user, row.t.toWarehouseId);

  const res = await db.execute(sql`
    select tl.id, tl.qty::text as qty, tl.condition, tl.sale_price::text as price, i.sku, i.name, i.unit,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
           (select nullif(btrim(v.description), '') from item_variants v where v.item_id = i.id and v.barcode = tl.barcode
             and (select count(*) from item_variants vv where vv.item_id = i.id) > 1 limit 1) as vdesc,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author
    from ${transferLines} tl join items i on i.id = tl.item_id
    where tl.transfer_id = ${id} order by tl.id`);
  const lines: RecvLine[] = (
    res.rows as { id: number; qty: string; condition: string; price: string; sku: string; name: string; unit: string; publisher: string | null; author: string | null; vdesc: string | null }[]
  ).map((r) => ({
    id: Number(r.id),
    name: r.name,
    meta: [r.vdesc && `【${r.vdesc}】`, r.sku, r.publisher, r.author].filter(Boolean).join(" · "),
    unit: r.unit,
    sent: Number(r.qty),
    condition: r.condition,
    price: Number(r.price),
  }));

  return (
    <div className="space-y-3">
      <Link href="/transfers/receive" className="text-sm text-brand hover:underline">
        ← {bn ? "গ্রহণের অপেক্ষায় থাকা ট্রান্সফার" : "Pending receipts"}
      </Link>
      <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
        <div>
          <div className="text-xs text-gray-500">{bn ? "ট্রান্সফার গ্রহণ" : "Receive transfer"}</div>
          <div className="text-xl font-bold">{docNo("T", id)}</div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="rounded-md bg-gray-100 px-2 py-1">{row.from}</span>
          <span className="text-gray-400">→</span>
          <span className="rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-800">{row.to}</span>
        </div>
        <div className="text-sm text-gray-600">
          {bn ? "পাঠানো: " : "Sent: "}
          <b>{fmtDate(row.t.docDate, lang)}</b>
          {row.by ? ` · ${row.by}` : ""}
        </div>
        <span className="ml-auto rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">{bn ? "⏳ পথে আছে" : "⏳ In transit"}</span>
        {row.t.note && <div className="w-full text-sm text-gray-600">{bn ? "বিবরণ: " : "Note: "}{row.t.note}</div>}
      </div>
      {allowed ? (
        <>
          <p className="text-sm text-gray-600">
            {bn
              ? "মাল মিলিয়ে দেখুন। প্রতিটা বই কত কপি পেয়েছেন লিখুন — পুরো পেলে যেমন আছে তেমন রাখুন। গ্রহণ নিশ্চিত করলে বইগুলো আপনার ওয়্যারহাউসের স্টকে যোগ হবে।"
              : "Check the goods. Enter how many of each you received — leave as is if complete. Confirming adds them to your warehouse stock."}
          </p>
          <ReceiveForm id={id} lang={lang} lines={lines} today={todayDhaka()} minDate={row.t.docDate} action={receiveTransfer} />
        </>
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {bn ? `শুধু "${row.to}" ওয়্যারহাউসে অ্যাসাইন করা কেউ এটা গ্রহণ করতে পারবেন।` : `Only users assigned to "${row.to}" can receive this.`}
        </p>
      )}
    </div>
  );
}
