import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { OrdersBoard, type ReqRow } from "./OrdersBoard";

export const metadata = { title: "Purchase demand list" };

/**
 * ক্রয়ের চাহিদা তালিকা (পারচেজ ড্রাফট):
 * সব ওয়্যারহাউসের কর্মচারী মিলে কোন প্রকাশনীর কোন বই কত লাগবে লেখে।
 * কেনার পর ইনভয়েস মিলিয়ে টিক দিয়ে "পরবর্তী" → ক্রয়ের পেইজে লাইনগুলো চলে যায়।
 */
export default async function PurchaseOrders() {
  const user = await requireUser();
  if (!["purchases.view", "purchases.create", "sales.create", "inventory.view", "transfers.manage"].some((p) => user.perms.has(p))) redirect("/dashboard?denied=1");
  const { lang } = await getT();
  const myWh = await allowedWarehouses(user, { noFair: true });

  const [res, stat] = await Promise.all([
    db.execute(sql`
      select r.id, r.item_id, r.qty::text as qty, r.warehouse_id, w.name as wh, r.note,
             to_char(r.created_at at time zone 'Asia/Dhaka', 'DD Mon') as created,
             (current_date - (r.created_at at time zone 'Asia/Dhaka')::date)::int as age,
             u.full_name as by,
             i.sku, i.barcode, i.name, i.purchase_price::text as cost, i.sale_price::text as mrp,
             coalesce((select coalesce(name_bn, name) from publications where id = i.publication_id), '') as publisher,
             (select coalesce(name_bn, name) from authors where id = i.author_id) as author,
             coalesce((select sum(m.qty) from stock_movements m where m.item_id = r.item_id and m.warehouse_id = r.warehouse_id), 0)::text as stock,
             coalesce((select sum(m.qty) from stock_movements m where m.item_id = r.item_id), 0)::text as stock_all
      from purchase_requests r
      join items i on i.id = r.item_id
      left join warehouses w on w.id = r.warehouse_id
      left join users u on u.id = r.requested_by
      where r.status = 'open'
      order by publisher, i.name, r.id`),
    db.execute(sql`
      select count(*) filter (where status = 'purchased' and updated_at >= date_trunc('month', now()))::int as bought_month,
             count(distinct purchase_id) filter (where status = 'purchased' and updated_at >= date_trunc('month', now()))::int as purchases_month
      from purchase_requests`),
  ]);
  const rows: ReqRow[] = (res.rows as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    itemId: Number(r.item_id),
    qty: Number(r.qty),
    warehouseId: r.warehouse_id === null ? null : Number(r.warehouse_id),
    wh: (r.wh as string) ?? "—",
    note: (r.note as string) ?? "",
    created: r.created as string,
    age: Number(r.age),
    by: (r.by as string) ?? "",
    sku: r.sku as string,
    barcode: (r.barcode as string) ?? "",
    name: r.name as string,
    cost: Number(r.cost),
    mrp: Number(r.mrp),
    publisher: (r.publisher as string) || "",
    author: (r.author as string) ?? "",
    stock: Number(r.stock),
    stockAll: Number(r.stock_all),
  }));
  const s = stat.rows[0] as { bought_month: number; purchases_month: number };

  return (
    <OrdersBoard
      lang={lang}
      rows={rows}
      warehouses={myWh}
      canPurchase={user.perms.has("purchases.create")}
      boughtMonth={Number(s.bought_month)}
      purchasesMonth={Number(s.purchases_month)}
    />
  );
}
