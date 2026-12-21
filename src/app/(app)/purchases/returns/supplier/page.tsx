import { payMethods } from "@/lib/pay-methods";
import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { PartyReturnEditor, type CrLine } from "@/components/PartyReturnEditor";
import { createSupplierReturn } from "./actions";

export const metadata = { title: "Supplier return" };

/** সাপ্লায়ার ধরে ফেরত — সাপ্লায়ার বাছাই, তারপর তার থেকে কেনা সব বই থেকে ফেরত */
export default async function SupplierReturn({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  const user = await requirePerm("purchases.return");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const sid = Number(sp.supplier) || 0;

  const [supps, whs] = await Promise.all([
    db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone }).from(suppliers).orderBy(asc(suppliers.name)),
    allowedWarehouses(user, { noFair: true }),
  ]);
  const supp = supps.find((s) => s.id === sid);
  const whIds = whs.map((w) => w.id);

  let lines: CrLine[] = [];
  let stock: Record<number, number> = {};
  let charges: { saleId: number; no: string; left: number }[] = [];
  if (supp && whIds.length) {
    const whList = sql.join(
      whIds.map((w) => sql`${w}`),
      sql`, `,
    );
    const lr = await db.execute(sql`
      select pl.id, pl.purchase_id, p.doc_date::text as d, pl.item_id, i.sku, i.name,
             pl.qty::float as qty, pl.line_total::float as lt, p.subtotal::float as sub, (p.total - p.service_charge)::float as tot,
             coalesce((select sum(rl.qty) from purchase_return_lines rl where rl.purchase_line_id = pl.id), 0)::float as ret
      from purchase_lines pl
      join purchases p on p.id = pl.purchase_id
      join items i on i.id = pl.item_id
      where p.supplier_id = ${sid} and p.status = 'posted' and p.warehouse_id in (${whList})
      order by p.doc_date, p.id, pl.id`);
    type R = { id: number; purchase_id: number; d: string; item_id: number; sku: string; name: string; qty: number; lt: number; sub: number; tot: number; ret: number };
    lines = (lr.rows as R[]).map((r) => {
      const qty = Number(r.qty);
      const unit = qty > 0 ? (Number(r.lt) / qty) * (Number(r.sub) > 0 ? Number(r.tot) / Number(r.sub) : 1) : 0;
      return {
        lineId: Number(r.id),
        saleId: Number(r.purchase_id),
        no: `P-${String(r.purchase_id).padStart(6, "0")}`,
        date: r.d,
        itemId: Number(r.item_id),
        sku: r.sku,
        name: r.name,
        qty,
        returned: Number(r.ret),
        unit: Math.round(unit * 100) / 100,
      };
    });
    const cr = await db.execute(sql`
      select p.id, (p.service_charge - coalesce((select sum(r.charge_refund) from purchase_returns r where r.purchase_id = p.id), 0))::float as left
      from purchases p
      where p.supplier_id = ${sid} and p.status = 'posted' and p.service_charge > 0 and p.warehouse_id in (${whList})`);
    charges = (cr.rows as { id: number; left: number }[])
      .filter((r) => Number(r.left) > 0.004)
      .map((r) => ({ saleId: Number(r.id), no: `P-${String(r.id).padStart(6, "0")}`, left: Number(r.left) }));
    const ids = [...new Set(lines.map((l) => l.itemId))];
    if (ids.length) {
      const st = await db.execute(sql`
        select item_id, coalesce(sum(qty), 0)::float as q from stock_movements
        where item_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) and warehouse_id in (${whList})
        group by item_id`);
      stock = Object.fromEntries((st.rows as { item_id: number; q: number }[]).map((r) => [Number(r.item_id), Math.round(Number(r.q) * 1000) / 1000]));
      for (const id of ids) stock[id] ??= 0;
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{bn ? "সাপ্লায়ার ধরে ফেরত" : "Supplier return"}</h1>
        <Link href="/purchases/returns" className="ml-auto text-sm text-brand hover:underline">{bn ? "ক্রয় ফেরত তালিকা →" : "Returns list →"}</Link>
      </div>
      <PartyReturnEditor methods={await payMethods(lang)}
        key={sid}
        kind="supplier"
        lang={lang}
        customers={supps}
        customer={supp ?? null}
        lines={lines}
        charges={charges}
        stock={stock}
        today={todayDhaka()}
        action={supp ? createSupplierReturn.bind(null, supp.id) : null}
      />
    </div>
  );
}
