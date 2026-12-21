import Link from "next/link";
import { getFair } from "@/lib/fairs";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { warehouses as whTable } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, canUseWarehouse, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { reqLines, reqNo, reqSummarySql, type ReqRow } from "@/lib/requisition";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createTransfer } from "../../inventory/actions";
import { TransferEditor, type TransferLine } from "../TransferEditor";

export const metadata = { title: "New transfer" };

/** নতুন ট্রান্সফার · ?req=ID → রিকুইজিশনের বাকি বইগুলো দিয়ে (যার কাছে চাওয়া সেই শাখা থেকে) */
export default async function NewTransfer({ searchParams }: { searchParams: Promise<{ req?: string; fair?: string; plan?: string }> }) {
  const user = await requireUser();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const reqId = Number(sp.req) || 0;
  let warehouses = await allowedWarehouses(user);

  let initial: { from: number; to: number; note: string; lines: TransferLine[] } | undefined;
  let reqLabel = "";
  if (reqId) {
    const res = await db.execute(reqSummarySql(sql`r.id = ${reqId}`));
    const r = res.rows[0] as ReqRow | undefined;
    const allowed =
      r &&
      r.status === "open" &&
      (user.perms.has("requisitions.approve") || user.perms.has("transfers.manage")) &&
      (await canUseWarehouse(user, r.supply_warehouse_id));
    if (!r || !allowed) redirect(`/requisitions/${reqId}?err=send`);
    const lines = await reqLines(reqId, r.req_warehouse_id, r.supply_warehouse_id);
    const info = await db.execute(sql`
      select id, barcode, sale_price::float as sale, purchase_price::float as cost from items
      where id in (${sql.join(lines.length ? lines.map((l) => sql`${l.item_id}`) : [sql`0`], sql`, `)})`);
    const byId = new Map((info.rows as { id: number; barcode: string | null; sale: number; cost: number }[]).map((x) => [Number(x.id), x]));
    const rem = lines.filter((l) => l.qty - l.sent > 0.0005);
    initial = {
      from: r.supply_warehouse_id,
      to: r.req_warehouse_id,
      note: `${bn ? "রিকুইজিশন" : "Requisition"} ${reqNo(reqId)}${r.note ? ` — ${r.note}` : ""}`.slice(0, 2000),
      lines: rem.map((l) => {
        const left = +(l.qty - l.sent).toFixed(3);
        return {
          itemId: Number(l.item_id),
          sku: l.sku,
          barcode: byId.get(Number(l.item_id))?.barcode ?? l.barcode,
          name: l.name,
          meta: [l.sku, l.publisher, l.author].filter(Boolean).join(" · "),
          unit: l.unit,
          // স্টকে যতটা আছে ততটা (কম থাকলে) — পরে বাড়ানো/কমানো যায়
          qty: String(Math.max(0, Math.min(left, l.sup_stock)) || left),
          condition: "good" as const,
          salePrice: Number(byId.get(Number(l.item_id))?.sale ?? 0),
          cost: Number(byId.get(Number(l.item_id))?.cost ?? 0),
          stock: undefined,
        };
      }),
    };
    reqLabel = `${reqNo(reqId)} · ${r.sup_wh} → ${r.req_wh}`;
    // যে শাখা চেয়েছে সেটা আমার শাখা না হলেও গন্তব্য হিসেবে দেখাতে হবে
    if (!warehouses.some((w) => w.id === r.req_warehouse_id)) {
      const [w] = await db.select({ id: whTable.id, name: whTable.name }).from(whTable).where(eq(whTable.id, r.req_warehouse_id));
      if (w) warehouses = [...warehouses, w];
    }
  } else if (!user.perms.has("transfers.manage")) {
    redirect("/dashboard?denied=1");
  } else if (Number(sp.fair) > 0) {
    // বইমেলায় বই পাঠানো: প্রধান গুদাম → মেলার গুদাম
    const f = await getFair(Number(sp.fair));
    if (f && f.status === "open") {
      // গতবারের তালিকা থেকে পরিকল্পনা: "itemId~qty,…"
      const plan = String(sp.plan ?? "")
        .split(",")
        .map((x) => x.split("~").map(Number))
        .filter(([id, q]) => Number.isInteger(id) && id > 0 && q > 0)
        .slice(0, 500);
      let lines: TransferLine[] = [];
      if (plan.length) {
        const info = await db.execute(sql`
          select i.id, i.sku, i.barcode, coalesce(nullif(i.name_bn, ''), i.name) as name, i.unit, i.sale_price::float as sale, i.purchase_price::float as cost,
            (select coalesce(nullif(p.name_bn, ''), p.name) from publications p where p.id = i.publication_id) as publisher
          from items i where i.id in (${sql.join(plan.map(([id]) => sql`${id}`), sql`, `)}) and not coalesce(i.is_package, false)`);
        const byId = new Map((info.rows as { id: number; sku: string | null; barcode: string | null; name: string; unit: string | null; sale: number; cost: number; publisher: string | null }[]).map((x) => [Number(x.id), x]));
        lines = plan.flatMap(([id, q]) => {
          const x = byId.get(id);
          return x
            ? [{ itemId: id, sku: x.sku ?? "", barcode: x.barcode, name: x.name, meta: [x.sku, x.publisher].filter(Boolean).join(" · "), unit: x.unit ?? "pcs", qty: String(q), condition: "good" as const, salePrice: x.sale, cost: x.cost, stock: undefined }]
            : [];
        });
      }
      initial = { from: f.home_warehouse_id, to: f.warehouse_id, note: `বইমেলা "${f.name}"-এ পাঠানো`, lines };
      reqLabel = `বইমেলা: ${f.name}`;
    }
  }

  if (warehouses.length < 2) {
    if (!warehouses.length) return <NoWarehouse lang={lang} />;
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        {bn ? "ট্রান্সফারের জন্য আপনাকে অন্তত দুটো ওয়্যারহাউস অ্যাসাইন করা থাকতে হবে।" : "You need at least two assigned warehouses to make a transfer."}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">
            {reqId ? (bn ? "রিকুইজিশন অনুযায়ী বই পাঠান" : "Send books for requisition") : bn ? "নতুন ওয়্যারহাউস ট্রান্সফার" : "New warehouse transfer"}
          </h1>
          <p className="text-sm text-gray-500">
            {reqId
              ? bn
                ? "চাওয়া বইগুলো বসানো আছে — যা পাঠাচ্ছেন সেই পরিমাণ ঠিক করে সেভ করুন। গ্রহণ করলে ওদের স্টকে যোগ হবে।"
                : "Requested items are filled in — adjust quantities and save."
              : bn
                ? "এক ওয়্যারহাউস থেকে আরেক ওয়্যারহাউসে বই পাঠান — স্টক সাথে সাথে আপডেট হবে"
                : "Move stock between warehouses — stock updates instantly"}
          </p>
        </div>
        {reqId > 0 && (
          <Link href={`/requisitions/${reqId}`} className="text-sm text-brand hover:underline">
            ← {reqNo(reqId)}
          </Link>
        )}
      </div>
      <TransferEditor
        lang={lang}
        warehouses={warehouses.map((w) => ({ id: w.id, name: w.name }))}
        today={todayDhaka()}
        action={createTransfer}
        initial={initial}
        reqId={reqId || undefined}
        reqLabel={reqLabel}
      />
    </div>
  );
}
