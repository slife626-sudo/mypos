import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { TransferLine } from "@/app/(app)/transfers/TransferEditor";

/** বইমেলায় বই পাঠানোর তালিকা: খসড়া → চূড়ান্ত → পাঠানো */
export type ListEntry = { itemId: number; barcode: string | null; qty: string; condition: "good" | "damaged" };
export type FairList = {
  id: number;
  fair_id: number;
  status: "draft" | "final" | "sent" | "cancelled";
  note: string | null;
  lines: ListEntry[];
  created_at: string;
  created_by_name: string | null;
  updated_at: string;
  final_at: string | null;
  final_by_name: string | null;
  sent_at: string | null;
  transfer_id: number | null;
};

export const LIST_STATUS: Record<FairList["status"], { label: string; cls: string }> = {
  draft: { label: "খসড়া", cls: "bg-amber-100 text-amber-800" },
  final: { label: "চূড়ান্ত, পাঠানো বাকি", cls: "bg-blue-100 text-blue-800" },
  sent: { label: "পাঠানো হয়েছে", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "বাতিল", cls: "bg-gray-200 text-gray-600" },
};

export async function fairListsReady() {
  const r = await db.execute(sql`select to_regclass('public.fair_lists') is not null as ok`);
  return Boolean((r.rows[0] as { ok: boolean }).ok);
}

const COLS = sql`l.id, l.fair_id, l.status, l.note, l.lines, l.created_at::text, l.updated_at::text, l.final_at::text, l.sent_at::text, l.transfer_id,
  (select coalesce(nullif(u.full_name, ''), u.username) from users u where u.id = l.created_by) as created_by_name,
  (select coalesce(nullif(u.full_name, ''), u.username) from users u where u.id = l.final_by) as final_by_name`;

export async function getList(id: number) {
  if (!id || !(await fairListsReady())) return null;
  const r = await db.execute(sql`select ${COLS} from fair_lists l where l.id = ${id}`);
  return (r.rows[0] as FairList | undefined) ?? null;
}

export async function listsOfFair(fairId: number) {
  if (!(await fairListsReady())) return [];
  const r = await db.execute(sql`select ${COLS} from fair_lists l where l.fair_id = ${fairId} and l.status <> 'cancelled' order by l.id desc`);
  return r.rows as FairList[];
}

export const listQty = (l: FairList) => l.lines.reduce((s, x) => s + (Number(x.qty) || 0), 0);

/** তালিকার বইগুলোর পুরো তথ্য (এডিটরে দেখানোর জন্য) */
export async function entryLines(entries: ListEntry[]): Promise<TransferLine[]> {
  const ids = [...new Set(entries.map((e) => Number(e.itemId)).filter((x) => Number.isInteger(x) && x > 0))];
  if (!ids.length) return [];
  const info = await db.execute(sql`
    select i.id, i.sku, i.barcode, coalesce(nullif(i.name_bn, ''), i.name) as name, i.unit, i.sale_price::float as sale, i.purchase_price::float as cost,
      (select coalesce(nullif(p.name_bn, ''), p.name) from publications p where p.id = i.publication_id) as publisher
    from items i where i.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})`);
  const byId = new Map((info.rows as { id: number; sku: string | null; barcode: string | null; name: string; unit: string | null; sale: number; cost: number; publisher: string | null }[]).map((x) => [Number(x.id), x]));
  return entries.flatMap((e) => {
    const x = byId.get(Number(e.itemId));
    return x
      ? [{ itemId: Number(e.itemId), sku: x.sku ?? "", barcode: e.barcode ?? x.barcode, name: x.name, meta: [x.sku, x.publisher].filter(Boolean).join(" · "), unit: x.unit ?? "pcs", qty: String(e.qty), condition: e.condition === "damaged" ? ("damaged" as const) : ("good" as const), salePrice: x.sale, cost: x.cost, stock: undefined }]
      : [];
  });
}
