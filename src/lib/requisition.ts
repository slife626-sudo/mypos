import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { docNo } from "./docs";

/**
 * রিকুইজিশনের অবস্থা — সংরক্ষিত status (open/rejected/cancelled/closed) আর
 * যুক্ত ট্রান্সফারগুলো থেকে হিসাব:
 *  pending   = এখনো কিছু পাঠানো হয়নি
 *  partial   = কিছু পাঠানো হয়েছে, বাকি আছে
 *  transit   = সব পাঠানো হয়েছে, কিন্তু কোনো ট্রান্সফার এখনো গ্রহণ হয়নি
 *  fulfilled = সব পাঠানো ও গৃহীত
 */
export type ReqState = "pending" | "partial" | "transit" | "fulfilled" | "rejected" | "cancelled" | "closed";

export const REQ_STATES: Record<ReqState, { bn: string; en: string; cls: string; dot: string }> = {
  pending: { bn: "অপেক্ষমাণ", en: "Pending", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "#d97706" },
  partial: { bn: "আংশিক পাঠানো", en: "Partly sent", cls: "bg-sky-50 text-sky-800 border-sky-200", dot: "#0284c7" },
  transit: { bn: "পথে আছে", en: "In transit", cls: "bg-indigo-50 text-indigo-800 border-indigo-200", dot: "#4f46e5" },
  fulfilled: { bn: "পূর্ণ (গৃহীত)", en: "Fulfilled", cls: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "#059669" },
  rejected: { bn: "প্রত্যাখ্যাত", en: "Rejected", cls: "bg-red-50 text-red-700 border-red-200", dot: "#dc2626" },
  cancelled: { bn: "বাতিল", en: "Cancelled", cls: "bg-gray-100 text-gray-600 border-gray-200", dot: "#6b7280" },
  closed: { bn: "বন্ধ (বাকিটা লাগবে না)", en: "Closed", cls: "bg-slate-100 text-slate-700 border-slate-200", dot: "#475569" },
};

export const reqNo = (id: number) => docNo("RQ", id);

/** তালিকা/বিস্তারিতের জন্য সারির হিসাব (চাওয়া, পাঠানো, গৃহীত, অবস্থা) */
export const reqSummarySql = (where: SQL) => sql`
  select x.*,
         case when x.status in ('rejected', 'cancelled', 'closed') then x.status
              when x.covered <= 0 then 'pending'
              when x.covered < x.req_qty - 0.0005 then 'partial'
              when x.pend_n > 0 then 'transit'
              else 'fulfilled' end as state
  from (
    select r.id, r.doc_date::text as doc_date, r.needed_by::text as needed_by, r.priority, r.note, r.status,
           r.req_warehouse_id, r.supply_warehouse_id, rw.name as req_wh, sw.name as sup_wh,
           u.full_name as by, to_char(r.created_at at time zone 'Asia/Dhaka', 'HH12:MI AM') as tm,
           r.decide_note,
           (select count(*) from requisition_lines l where l.requisition_id = r.id)::int as titles,
           (select coalesce(sum(l.qty), 0) from requisition_lines l where l.requisition_id = r.id)::float as req_qty,
           (select coalesce(sum(least(l.qty, coalesce(s.q, 0))), 0)
              from requisition_lines l
              left join (select tl.item_id, sum(tl.qty) as q from transfers t join transfer_lines tl on tl.transfer_id = t.id
                         where t.requisition_id = r.id and t.status <> 'cancelled' group by tl.item_id) s on s.item_id = l.item_id
              where l.requisition_id = r.id)::float as covered,
           (select coalesce(sum(tl.qty), 0) from transfers t join transfer_lines tl on tl.transfer_id = t.id
              where t.requisition_id = r.id and t.status <> 'cancelled')::float as sent_qty,
           (select coalesce(sum(coalesce(tl.received_qty, tl.qty)), 0) from transfers t join transfer_lines tl on tl.transfer_id = t.id
              where t.requisition_id = r.id and t.status = 'received')::float as recv_qty,
           (select count(*) from transfers t where t.requisition_id = r.id and t.status = 'pending')::int as pend_n,
           (select count(*) from transfers t where t.requisition_id = r.id and t.status <> 'cancelled')::int as tr_n
    from requisitions r
    join warehouses rw on rw.id = r.req_warehouse_id
    join warehouses sw on sw.id = r.supply_warehouse_id
    left join users u on u.id = r.created_by
    where ${where}
  ) x`;

export type ReqRow = {
  id: number;
  doc_date: string;
  needed_by: string | null;
  priority: string;
  note: string | null;
  status: string;
  req_warehouse_id: number;
  supply_warehouse_id: number;
  req_wh: string;
  sup_wh: string;
  by: string | null;
  tm: string;
  decide_note: string | null;
  titles: number;
  req_qty: number;
  covered: number;
  sent_qty: number;
  recv_qty: number;
  pend_n: number;
  tr_n: number;
  state: ReqState;
};

/** একটা রিকুইজিশনের লাইন: চাওয়া, পাঠানো, গৃহীত, দুই শাখার বর্তমান স্টক */
export async function reqLines(id: number, reqWh: number, supWh: number) {
  const res = await db.execute(sql`
    select l.id, l.item_id, l.qty::float as qty, l.note, i.sku, i.name, i.unit, i.barcode,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author,
           coalesce(s.sent, 0)::float as sent, coalesce(s.recv, 0)::float as recv,
           coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${supWh}), 0)::float as sup_stock,
           coalesce((select sum(m.qty) from stock_movements m where m.item_id = i.id and m.warehouse_id = ${reqWh}), 0)::float as req_stock
    from requisition_lines l
    join items i on i.id = l.item_id
    left join (
      select tl.item_id, sum(tl.qty) as sent,
             sum(case when t.status = 'received' then coalesce(tl.received_qty, tl.qty) else 0 end) as recv
      from transfers t join transfer_lines tl on tl.transfer_id = t.id
      where t.requisition_id = ${id} and t.status <> 'cancelled'
      group by tl.item_id
    ) s on s.item_id = l.item_id
    where l.requisition_id = ${id}
    order by l.id`);
  return res.rows as {
    id: number;
    item_id: number;
    qty: number;
    note: string | null;
    sku: string;
    name: string;
    unit: string;
    barcode: string | null;
    publisher: string | null;
    author: string | null;
    sent: number;
    recv: number;
    sup_stock: number;
    req_stock: number;
  }[];
}

export const fq = (v: number) => (+Number(v).toFixed(3)).toLocaleString("en-IN", { maximumFractionDigits: 3 });
