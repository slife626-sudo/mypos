import { payMethods } from "@/lib/pay-methods";
import { splitReady } from "@/lib/pay-split-server";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, itemVariantLists, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor, type EditorLine } from "@/components/DocEditor";
import { attachReady } from "@/lib/attachments";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createPurchase } from "../actions";

export const metadata = { title: "New purchase" };

export default async function NewPurchase({ searchParams }: { searchParams: Promise<{ req?: string }> }) {
  const user = await requirePerm("purchases.create");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const [warehouses, parties] = await Promise.all([allowedWarehouses(user, { noFair: true }), partyOptionsWithBalance("supplier")]);
  if (!warehouses.length) return <NoWarehouse lang={lang} />;
  const wh = warehouses[0].id;

  // চাহিদা তালিকা থেকে বাছাই করা সারি → ক্রয়ের লাইন (একই বই হলে পরিমাণ যোগ)
  const reqIds = (sp.req ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
  let lines: EditorLine[] = [];
  let usedIds: number[] = [];
  if (reqIds.length) {
    const res = await db.execute(sql`
      select r.id, r.item_id, r.qty::text as qty, i.sku, i.barcode, i.name, i.unit,
             i.purchase_price::text as cost, i.sale_price::text as mrp,
             (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
             (select coalesce(name_bn, name) from authors where id = i.author_id) as author,
             coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${wh}), 0)::text as stock
      from purchase_requests r join items i on i.id = r.item_id
      where r.status = 'open' and r.id in (${sql.join(reqIds.map((x) => sql`${x}`), sql`, `)})
      order by publisher, i.name`);
    const map = new Map<number, EditorLine>();
    for (const r of res.rows as Record<string, string | number | null>[]) {
      usedIds.push(Number(r.id));
      const itemId = Number(r.item_id);
      const cur = map.get(itemId);
      if (cur) {
        cur.qty = String(Number(cur.qty) + Number(r.qty));
        continue;
      }
      map.set(itemId, {
        itemId,
        sku: String(r.sku),
        name: String(r.name),
        unit: String(r.unit),
        qty: String(Number(r.qty)),
        // দাম = মুদ্রিত মূল্য, শেষ ক্রয়মূল্য পর্যন্ত বাকিটা ছাড় (এডিটরে নতুন লাইনের মতোই)
        ...(Number(r.mrp) > Number(r.cost) && Number(r.cost) >= 0
          ? {
              price: String(Number(r.mrp)),
              discount: (Math.round((Number(r.mrp) - Number(r.cost)) * 100) / 100).toFixed(2).replace(/\.00$/, ""),
              pct: String(Math.round((1 - Number(r.cost) / Number(r.mrp)) * 1e6) / 1e4),
              rate: String(Number(r.cost)),
            }
          : { price: String(Number(r.cost)), discount: "0" }),
        stock: String(r.stock),
        barcode: (r.barcode as string) ?? null,
        mrp: Number(r.mrp),
        cost: Number(r.cost),
        meta: [r.publisher, r.author].filter(Boolean).join(" - "),
        remarks: "",
      });
    }
    lines = [...map.values()];
    // একই বই কয়েকটা রিকুইজিশনে থাকলে পরিমাণ যোগ হয় — ছাড়ের টাকা পরিমাণ অনুযায়ী
    for (const l of lines)
      if (l.rate) l.discount = (Math.round(Number(l.qty) * (Number(l.price) - Number(l.rate)) * 100) / 100).toFixed(2).replace(/\.00$/, "");
    // একাধিক বারকোডের বই: কোন বারকোডে কিনছেন তা বাছাইয়ের তালিকা
    const vl = await itemVariantLists(lines.map((l) => l.itemId), wh);
    for (const l of lines) {
      const vs = vl.get(l.itemId);
      if (vs) {
        l.variants = vs;
        l.stock = vs.find((v) => v.barcode === l.barcode)?.stock ?? l.stock;
      }
    }
    usedIds = [...new Set(usedIds)];
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{bn ? "নতুন ক্রয়" : "New purchase"}</h1>
        <Link href="/purchases/orders" className="ml-auto rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-sm text-violet-800 hover:bg-violet-100">
          📋 {bn ? "চাহিদা তালিকা" : "Demand list"}
        </Link>
      </div>
      {usedIds.length > 0 && (
        <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
          {bn
            ? `চাহিদা তালিকার ${usedIds.length}টি সারি থেকে ${lines.length}টি বই এসেছে। সাপ্লায়ার বাছুন, ইনভয়েস মিলিয়ে পরিমাণ, ক্রয়মূল্য ও কমিশন (ছাড় %) ঠিক করে সেভ করুন — সারিগুলো তালিকায় "কেনা হয়েছে" হয়ে যাবে।`
            : `${lines.length} items from ${usedIds.length} demand rows. Pick the supplier, match qty/cost/commission with the invoice and save.`}
        </p>
      )}
      <DocEditor methods={await payMethods(lang)}
        bills={await attachReady()}
        canSplit={await splitReady()}
        mode="purchase"
        lang={lang}
        action={createPurchase}
        warehouses={warehouses}
        parties={parties}
        initial={{ docDate: todayDhaka(), warehouseId: wh, lines }}
        reqIds={usedIds}
      />
    </div>
  );
}
