import { sql } from "drizzle-orm";
import { db } from "@/db";
import { REBOOK, FINAL, bdPhone } from "./courier-shared";
import { docNo } from "./docs";
import { book, statusOf, type SfOrder } from "./steadfast";

let ready: boolean | null = null;
/** steadfast.sql চালানো হয়েছে কি না */
export async function courierReady(): Promise<boolean> {
  if (ready) return true;
  const r = await db.execute(sql`select to_regclass('public.courier_parcels') is not null as ok`);
  ready = Boolean((r.rows[0] as { ok: boolean }).ok);
  return ready;
}

let flagCol: boolean | null = null;
/** courier-flag.sql চালানো হয়েছে কি না (sales.courier কলাম) */
export async function courierFlagReady(): Promise<boolean> {
  if (flagCol) return true;
  const r = await db.execute(sql`select exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'sales' and column_name = 'courier') as ok`);
  flagCol = Boolean((r.rows[0] as { ok: boolean }).ok);
  return flagCol;
}

/** বিলে "কুরিয়ারে যাবে" বসানো (কলাম না থাকলে কিছুই করে না) — batch-এ দেওয়ার জন্য */
export async function courierFlagOps(saleId: number, on: boolean) {
  return (await courierFlagReady()) ? [db.execute(sql`update sales set courier = ${on} where id = ${saleId}`)] : [];
}

export async function courierFlagOf(saleId: number): Promise<boolean> {
  const r = await db.execute(sql`select coalesce((to_jsonb(s) ->> 'courier')::boolean, false) as c from sales s where s.id = ${saleId}`);
  return Boolean((r.rows[0] as { c?: boolean } | undefined)?.c);
}

/** "বুক বাকি": চালু বিল, এই সময়ের, "কুরিয়ারে যাবে" চিহ্ন দেওয়া (SQL না চালালে আগের মতো: ঠিকানা আছে এমন), আর চলমান পার্সেল নেই */
export async function pendingWhere(from: string) {
  const [ready, flag] = await Promise.all([courierReady(), courierFlagReady()]);
  return sql`s.status = 'posted' and s.doc_date >= ${from}
    and ${flag ? sql`s.courier is true` : sql`(coalesce(s.ship_address, '') <> '' or coalesce(s.ship_name, '') <> '' or coalesce(c.address, '') <> '')`}
    ${ready ? sql`and not exists (select 1 from courier_parcels p where p.sale_id = s.id and p.status not in ('failed', 'cancelled', 'cancelled_return_received', 'cancelled_return_proccessing', 'cancelled_return_rider_assigned'))` : sql``}`;
}

export type Parcel = {
  id: number; sale_id: number; invoice: string; consignment_id: string | null; tracking_code: string | null; cod_amount: string; status: string; message: string | null;
  recipient_name: string | null; recipient_phone: string | null; recipient_address: string | null; note: string | null; created_at: string; status_at: string | null; by: string | null;
};
const COLS = sql`p.id, p.sale_id, p.invoice, p.consignment_id::text, p.tracking_code, p.cod_amount::text, p.status, p.message, p.recipient_name, p.recipient_phone, p.recipient_address, p.note,
  p.created_at::text, p.status_at::text, u.full_name as by`;

export async function parcelsOf(saleId: number): Promise<Parcel[]> {
  if (!(await courierReady())) return [];
  const r = await db.execute(sql`select ${COLS} from courier_parcels p left join users u on u.id = p.created_by where p.sale_id = ${saleId} order by p.id desc`);
  return r.rows as Parcel[];
}

export type Draft = { courier: boolean; saleId: number; no: string; date: string; name: string; phone: string; address: string; cod: number; note: string; items: string; total: number; phoneOk: boolean; active: Parcel | null; status: string };
/** বিল থেকে পার্সেলের তথ্য: আলাদা ঠিকানা (ship_) থাকলে সেটা, না হলে কাস্টমারের */
export async function drafts(where: ReturnType<typeof sql>, limit = 300): Promise<Draft[]> {
  const r = await db.execute(sql`
    select s.id, s.legacy_no, s.doc_date::text as d, s.status, s.total::float as total, s.paid::float as paid, s.note,
           coalesce(nullif(s.ship_name, ''), c.name, '') as name, coalesce(nullif(s.ship_phone, ''), c.phone, '') as phone,
           coalesce(nullif(s.ship_address, ''), c.address, '') as address, coalesce(s.ship_note, '') as ship_note, coalesce((to_jsonb(s) ->> 'courier')::boolean, false) as courier,
           coalesce((select sum(r.total) from sale_returns r where r.sale_id = s.id), 0)::float as ret,
           (select string_agg(coalesce(nullif(i.name_bn, ''), i.name) || ' ×' || trim_scale(l.qty)::text, ', ' order by l.id) from sale_lines l join items i on i.id = l.item_id where l.sale_id = s.id) as items
    from sales s left join customers c on c.id = s.customer_id
    where ${where} order by s.doc_date desc, s.id desc limit ${limit}`);
  const rows = r.rows as { id: number; legacy_no: string | null; d: string; status: string; total: number; paid: number; note: string | null; name: string; phone: string; address: string; ship_note: string; courier: boolean; ret: number; items: string | null }[];
  const ps = rows.length && (await courierReady()) ? ((await db.execute(sql`select ${COLS} from courier_parcels p left join users u on u.id = p.created_by where p.sale_id in (${sql.join(rows.map((x) => sql`${x.id}`), sql`, `)}) order by p.id desc`)).rows as Parcel[]) : [];
  return rows.map((x) => {
    const active = ps.find((p) => p.sale_id === x.id && !REBOOK.includes(p.status)) ?? null;
    return {
      saleId: x.id,
      courier: Boolean(x.courier),
      no: docNo("S", x.id, x.legacy_no),
      date: x.d,
      name: x.name,
      phone: x.phone,
      address: x.address,
      // কুরিয়ার যা তুলবে: বিলের বাকি (ফেরত বাদে)
      cod: Math.max(0, Math.round((x.total - x.ret - x.paid) * 100) / 100),
      note: x.ship_note,
      items: (x.items ?? "").slice(0, 200),
      total: x.total,
      phoneOk: Boolean(bdPhone(x.phone)),
      active,
      status: x.status,
    };
  });
}

export type BookIn = { saleId: number; name: string; phone: string; address: string; cod: number; note: string };
export type BookOut = { saleId: number; ok: boolean; text: string };

/** বুক করা: আগে ডাটাবেসে "বুক হচ্ছে" লিখে রাখি (দুবার চাপলেও একটাই যায়), তারপর Steadfast-এ পাঠাই */
export async function bookSales(list: BookIn[], userId: number): Promise<BookOut[]> {
  if (await courierFlagReady()) await db.execute(sql`update sales set courier = true where id in (${sql.join(list.map((x) => sql`${Number(x.saleId)}`), sql`, `)}) and courier is not true`);
  const out: BookOut[] = [];
  const go: { p: BookIn; order: SfOrder; id: number }[] = [];
  const ds = await drafts(sql`s.id in (${sql.join(list.map((x) => sql`${x.saleId}`), sql`, `)})`, 600);
  for (const p of list) {
    const d = ds.find((x) => x.saleId === p.saleId);
    const phone = bdPhone(p.phone);
    const name = p.name.trim().slice(0, 100), address = p.address.trim().replace(/\s+/g, " ").slice(0, 490);
    const bad = !d ? "বিলটা পাওয়া যায়নি" : d.status !== "posted" ? "বাতিল বা খসড়া বিল পাঠানো যায় না" : d.active ? "এই বিল আগেই Steadfast-এ পাঠানো হয়েছে" : !name ? "নাম লিখুন" : !phone ? "মোবাইল নম্বর ঠিক নেই (০১ দিয়ে ১১ সংখ্যা)" : address.length < 10 ? "পুরো ঠিকানা লিখুন" : !(p.cod >= 0 && p.cod <= 10_000_000) ? "COD টাকার অঙ্ক ঠিক নেই" : "";
    if (bad) {
      out.push({ saleId: p.saleId, ok: false, text: bad });
      continue;
    }
    const n = Number((await db.execute(sql`select count(*)::int as n from courier_parcels where sale_id = ${p.saleId}`)).rows[0].n);
    const invoice = `${d!.no}${n ? `-R${n}` : ""}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 100);
    const cod = Math.round(p.cod * 100) / 100;
    const note = p.note.trim().slice(0, 480);
    try {
      const r = await db.execute(sql`insert into courier_parcels (sale_id, invoice, cod_amount, recipient_name, recipient_phone, recipient_address, note, status, created_by)
        values (${p.saleId}, ${invoice}, ${cod}, ${name}, ${phone}, ${address}, ${note || null}, 'booking', ${userId}) returning id`);
      go.push({ p, id: Number(r.rows[0].id), order: { invoice, recipient_name: name, recipient_phone: phone!, recipient_address: address, cod_amount: cod, ...(note ? { note } : {}), ...(d!.items ? { item_description: d!.items } : {}) } });
    } catch {
      out.push({ saleId: p.saleId, ok: false, text: "এই বিল এখন আরেকজন পাঠাচ্ছেন, একটু পরে দেখুন" });
    }
  }
  for (let i = 0; i < go.length; i += 100) {
    const part = go.slice(i, i + 100);
    const res = await book(part.map((x) => x.order));
    for (const x of part) {
      const r = res.find((y) => y.invoice === x.order.invoice)!;
      if (r.ok) {
        await db.execute(sql`update courier_parcels set consignment_id = ${r.consignment_id}, tracking_code = ${r.tracking_code}, status = ${r.status}, message = null, status_at = now(), updated_at = now() where id = ${x.id}`);
        out.push({ saleId: x.p.saleId, ok: true, text: `বুক হয়েছে, ট্র্যাকিং ${r.tracking_code}` });
      } else {
        await db.execute(sql`update courier_parcels set status = ${r.unsure ? "check" : "failed"}, message = ${r.error}, updated_at = now() where id = ${x.id}`);
        out.push({ saleId: x.p.saleId, ok: false, text: r.unsure ? `${r.error}। বুক হলো কি না পরে "অবস্থা দেখুন" চাপলে জানা যাবে।` : r.error });
      }
    }
  }
  return out;
}

/** চলমান পার্সেলের অবস্থা Steadfast থেকে আনা (একবারে ৪০টা, চাবি ভুল বা বেশি অনুরোধ হলে থেমে যায়) */
export async function refreshParcels(ids?: number[]): Promise<{ n: number; error?: string }> {
  const r = await db.execute(sql`select id, consignment_id::text as cid, invoice, status from courier_parcels
    where ${ids?.length ? sql`id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})` : sql`status not in (${sql.join(FINAL.map((x) => sql`${x}`), sql`, `)})`}
      and status not in (${sql.join(FINAL.map((x) => sql`${x}`), sql`, `)}) and (status <> 'booking' or updated_at < now() - interval '2 minutes')
    order by status_at nulls first limit 40`);
  let n = 0;
  for (const p of r.rows as { id: number; cid: string | null; invoice: string; status: string }[]) {
    const s = await statusOf(p.cid ? { cid: Number(p.cid) } : { invoice: p.invoice });
    if (s.status) {
      await db.execute(sql`update courier_parcels set status = ${s.status}, message = ${p.cid ? null : "বুক হয়েছে। ট্র্যাকিং কোড Steadfast-এর ড্যাশবোর্ডে দেখুন।"}, status_at = now(), updated_at = now() where id = ${p.id}`);
      n++;
    } else if (!p.cid && s.http === 404) {
      await db.execute(sql`update courier_parcels set status = 'failed', message = 'Steadfast-এ এই পার্সেল নেই, আবার পাঠাতে পারেন', updated_at = now() where id = ${p.id}`);
      n++;
    } else if (s.http === 401 || s.http === 403 || s.http === 429 || s.http <= 0) return { n, error: s.error };
  }
  return { n };
}

/** Steadfast-এর webhook: পুরোনো খবর এলে (updated_at আগের) উপেক্ষা */
export async function webhookUpdate(cid: number, status: string, at: Date) {
  // শুধু webhook-এর নিজের আগের খবরের সাথে তুলনা (আমাদের "অবস্থা দেখুন"-এর সময়ের সাথে নয়)
  await db.execute(sql`update courier_parcels set status = ${status}, hook_at = ${at.toISOString()}::timestamptz, status_at = now(), updated_at = now()
    where consignment_id = ${cid} and (hook_at is null or hook_at <= ${at.toISOString()}::timestamptz)`);
}
