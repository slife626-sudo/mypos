import { payMethods } from "@/lib/pay-methods";
import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, docNo, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { createCustomerReturn } from "./actions";
import { PartyReturnEditor, type CrLine } from "@/components/PartyReturnEditor";

export const metadata = { title: "Customer return" };

/** কাস্টমার ধরে ফেরত — কাস্টমার বাছাই, তারপর তার কেনা সব বই থেকে ফেরত */
export default async function CustomerReturn({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const user = await requirePerm("sales.return");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const cid = Number(sp.customer) || 0;

  const [custs, whs] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, phone: customers.phone }).from(customers).orderBy(asc(customers.name)),
    allowedWarehouses(user, { noFair: true }),
  ]);
  const cust = custs.find((c) => c.id === cid);
  const whIds = whs.map((w) => w.id);

  let lines: CrLine[] = [];
  let charges: { saleId: number; no: string; left: number }[] = [];
  if (cust && whIds.length) {
    const whList = sql.join(
      whIds.map((w) => sql`${w}`),
      sql`, `,
    );
    const [lr, cr] = await Promise.all([
      db.execute(sql`
        select sl.id, sl.sale_id, s.doc_date::text as d, s.legacy_no, sl.item_id, i.sku, i.name,
               sl.qty::float as qty, sl.line_total::float as lt, s.subtotal::float as sub, (s.total - s.service_charge)::float as goods,
               coalesce((select sum(rl.qty) from sale_return_lines rl where rl.sale_line_id = sl.id), 0)::float as ret
        from sale_lines sl
        join sales s on s.id = sl.sale_id
        join items i on i.id = sl.item_id
        where s.customer_id = ${cid} and s.status = 'posted' and s.warehouse_id in (${whList})
        order by s.doc_date, s.id, sl.id`),
      db.execute(sql`
        select s.id, s.legacy_no, (s.service_charge - coalesce((select sum(r.charge_refund) from sale_returns r where r.sale_id = s.id), 0))::float as left
        from sales s
        where s.customer_id = ${cid} and s.status = 'posted' and s.service_charge > 0 and s.warehouse_id in (${whList})`),
    ]);
    type R = { id: number; sale_id: number; d: string; legacy_no: string | null; item_id: number; sku: string; name: string; qty: number; lt: number; sub: number; goods: number; ret: number };
    lines = (lr.rows as R[]).map((r) => {
      const qty = Number(r.qty);
      const unit = qty > 0 ? (Number(r.lt) / qty) * (Number(r.sub) > 0 ? Number(r.goods) / Number(r.sub) : 1) : 0;
      return {
        lineId: Number(r.id),
        saleId: Number(r.sale_id),
        no: docNo("S", Number(r.sale_id), r.legacy_no),
        date: r.d,
        itemId: Number(r.item_id),
        sku: r.sku,
        name: r.name,
        qty,
        returned: Number(r.ret),
        unit: Math.round(unit * 100) / 100,
      };
    });
    charges = (cr.rows as { id: number; legacy_no: string | null; left: number }[])
      .filter((r) => Number(r.left) > 0.004)
      .map((r) => ({ saleId: Number(r.id), no: docNo("S", Number(r.id), r.legacy_no), left: Number(r.left) }));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{bn ? "কাস্টমার ধরে ফেরত" : "Customer return"}</h1>
        <Link href="/sales/returns" className="ml-auto text-sm text-brand hover:underline">{bn ? "ফেরত তালিকা →" : "Returns list →"}</Link>
      </div>
      <PartyReturnEditor methods={await payMethods(lang)}
        key={cid}
        lang={lang}
        customers={custs}
        customer={cust ?? null}
        lines={lines}
        charges={charges}
        today={todayDhaka()}
        action={cust ? createCustomerReturn.bind(null, cust.id) : null}
      />
    </div>
  );
}
