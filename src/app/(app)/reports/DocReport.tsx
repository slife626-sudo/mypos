import Link from "next/link";
import { SuggestInput } from "@/components/SuggestInput";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { prettyQty } from "@/lib/amount";
import { brandSql } from "@/lib/brand";
import { docNo, fmtDate } from "@/lib/docs";
import { Field, ReportHead } from "@/components/ReportHead";
import { fmt, fmtSigned, range } from "./params";

export type ReportSP = {
  mode?: string;
  from?: string;
  to?: string;
  item?: string;
  party?: string;
  pub?: string;
  /** হুবহু কোনটা: p12 = প্রকাশনী, b:নাম = ব্র্যান্ড, 0 = কিছু লেখা নেই, s = সার্ভিস */
  pub_id?: string;
  item_id?: string;
  party_id?: string;
  user?: string;
  user_id?: string;
  /** p = শুধু পণ্য, s = শুধু সার্ভিস, 0 = ক্যাটাগরি ছাড়া পণ্য, সংখ্যা = ওই ক্যাটাগরির পণ্য (ভেতরেরগুলোসহ) */
  cat?: string;
  /** পাতা নম্বর */
  p?: string;
  /** ফেরত কোন তারিখ ধরে: "sale" = বিক্রি/ক্রয়ের তারিখে (ওই সময়ে কিনে কত রেখেছেন), না হলে ফেরতের তারিখে */
  ret?: string;
};
type Mode = "item" | "cat" | "party" | "publisher" | "user" | "day" | "detail";
type Kind = "sale" | "purchase";
/** এক পাতায় কত সারি (যোগফল সব সময় সবগুলোর) */
const PAGE = 500;

/**
 * বিক্রয় / ক্রয় রিপোর্ট (একই কাঠামো)। ফেরত বাদ দিয়ে নিট।
 * হিসাবের খাতার (post_sale / post_sale_return / post_purchase …) সাথে মিলিয়ে:
 * - আইটেমের টাকা = বিলের মোট − বিলের ডেলিভারি/সার্ভিস চার্জ, লাইনের দাম অনুপাতে ভাগ (পয়সাসহ যোগফল বিলের সমান)
 * - বিলের চার্জ কোনো আইটেমের বিক্রি বা লাভ নয়, নিচে আলাদা সারিতে
 * - সার্ভিস আইটেম বিক্রি হিসেবে ধরা, কিন্তু পরিমাণ পণ্যের সাথে যোগ হয় না
 */
export async function DocReport({ kind, sp, lang }: { kind: Kind; sp: ReportSP; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const S = kind === "sale";
  const { from, to } = range(sp);
  const mode: Mode = (["item", "cat", "party", "publisher", "user", "day", "detail"] as const).includes(sp.mode as Mode) ? (sp.mode as Mode) : "item";
  const itemQ = (sp.item ?? "").trim().slice(0, 100);
  const partyQ = (sp.party ?? "").trim().slice(0, 100);
  const pubQ = (sp.pub ?? "").trim().slice(0, 100);
  const userQ = (sp.user ?? "").trim().slice(0, 100);
  const itemId = Number(sp.item_id) || 0;
  const pubId = /^(p\d{1,9}|b:.+|0|s)$/.test(sp.pub_id ?? "") ? sp.pub_id!.slice(0, 220) : "";
  const userId = /^\d{1,9}$/.test(sp.user_id ?? "") ? Number(sp.user_id) : null;
  const cat = /^(p|s|\d{1,9})$/.test(sp.cat ?? "") ? sp.cat! : "";
  const page = Math.min(100000, Math.max(1, /^\d{1,6}$/.test(sp.p ?? "") ? Number(sp.p) : 1));
  const partyId = sp.party_id === "0" ? 0 : Number(sp.party_id) || null;
  // কী দেখাবে: নিট (ফেরতের তারিখে বাদ) / শুধু বিক্রি / শুধু ফেরত / এই সময়ে কিনে কত রইল (ফেরত বিক্রির তারিখে)
  const show: "" | "sale" | "only" | "ret" = sp.ret === "sale" || sp.ret === "only" || sp.ret === "ret" ? sp.ret : "";
  const bySale = show === "sale";
  const lk = (s: string) => `%${s.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

  // লাইনভিত্তিক: ক্রয়/বিক্রয় (+) আর ফেরত (−)
  // প্রতিটা লাইনের টাকা এমনভাবে ভাগ যে যোগ করলে ঠিক বিলের পণ্যের টাকাই হয় (পয়সার গরমিল থাকে না)
  const share = (l: string, d: string) =>
    sql.raw(`case when sum(${l}.line_total) over (partition by ${d}.id) > 0 then
        round(sum(${l}.line_total) over (partition by ${d}.id order by ${l}.id) * (${d}.total - ${d}.service_charge) / sum(${l}.line_total) over (partition by ${d}.id), 2)
        - round((sum(${l}.line_total) over (partition by ${d}.id order by ${l}.id) - ${l}.line_total) * (${d}.total - ${d}.service_charge) / sum(${l}.line_total) over (partition by ${d}.id), 2)
      else 0 end`);
  const lines = S
    ? sql`
      select s.doc_date, s.id as doc_id, s.legacy_no, false as ret, s.customer_id as party_id, s.created_by as uid, sl.item_id, sl.qty,
             ${share("sl", "s")} as amount, sl.qty * sl.unit_cost as cost, null::date as rd
      from sale_lines sl join sales s on s.id = sl.sale_id
      where s.status = 'posted' and s.doc_date between ${from} and ${to}
      union all
      select ${bySale ? sql`s.doc_date` : sql`r.doc_date`}, s.id, s.legacy_no, true, s.customer_id, s.created_by, rl.item_id, -rl.qty, -rl.amount, -rl.qty * sl.unit_cost, r.doc_date
      from sale_return_lines rl join sale_returns r on r.id = rl.return_id
      join sale_lines sl on sl.id = rl.sale_line_id join sales s on s.id = r.sale_id
      -- বিক্রির তারিখ ধরলে: ওই সময়ের বিক্রির ফেরত, যখনই হোক (বাতিল বিলের ফেরত বাদ)
      where ${bySale ? sql`s.status = 'posted' and s.doc_date between ${from} and ${to}` : sql`r.doc_date between ${from} and ${to}`}`
    : sql`
      select p.doc_date, p.id as doc_id, p.legacy_no, false as ret, p.supplier_id as party_id, p.created_by as uid, pl.item_id, pl.qty,
             ${share("pl", "p")} as amount, 0::numeric as cost, null::date as rd
      from purchase_lines pl join purchases p on p.id = pl.purchase_id
      where p.status = 'posted' and p.doc_date between ${from} and ${to}
      union all
      select ${bySale ? sql`p.doc_date` : sql`r.doc_date`}, p.id, p.legacy_no, true, p.supplier_id, p.created_by, rl.item_id, -rl.qty, -rl.amount, 0, r.doc_date
      from purchase_return_lines rl join purchase_returns r on r.id = rl.return_id
      join purchases p on p.id = r.purchase_id
      where ${bySale ? sql`p.status = 'posted' and p.doc_date between ${from} and ${to}` : sql`r.doc_date between ${from} and ${to}`}`;
  const PT = sql.raw(S ? "customers" : "suppliers");

  const walk = S ? (bn ? "নগদ কাস্টমার" : "Walk-in") : bn ? "সাপ্লায়ার ছাড়া" : "No supplier";
  const NOPUB = bn ? "প্রকাশনী/ব্র্যান্ড লেখা নেই" : "No publisher/brand";
  const SVC = bn ? "সার্ভিস" : "Services";
  const NOCAT = bn ? "ক্যাটাগরি দেওয়া নেই" : "No category";
  const brand = await brandSql("i");

  const conds = [show === "only" ? sql`not y.ret` : show === "ret" ? sql`y.ret` : sql`true`];
  if (itemId) conds.push(sql`y.item_id = ${itemId}`);
  else if (itemQ) conds.push(sql`(y.name ilike ${lk(itemQ)} or y.name_bn ilike ${lk(itemQ)} or y.sku ilike ${lk(itemQ)} or y.barcode = ${itemQ})`);
  // কাস্টমার/সাপ্লায়ার আর ইউজার পুরো বিলের, তাই বিলের চার্জেও লাগে
  const docConds = [sql`true`];
  if (partyId !== null) docConds.push(partyId === 0 ? sql`y.party_id is null` : sql`y.party_id = ${partyId}`);
  else if (partyQ) docConds.push(sql`(y.party ilike ${lk(partyQ)} or y.phone ilike ${lk(partyQ)})`);
  if (userId !== null) docConds.push(userId === 0 ? sql`y.uid is null` : sql`y.uid = ${userId}`);
  else if (userQ)
    docConds.push(sql`(case when exists (select 1 from users where lower(username) = lower(${userQ}) or lower(full_name) = lower(${userQ}))
                         then lower(y.username) = lower(${userQ}) or lower(y.full_name) = lower(${userQ})
                         else (y.username ilike ${lk(userQ)} or y.full_name ilike ${lk(userQ)}) end)`);
  // নাম হুবহু মিললে শুধু ওটাই, না হলে আংশিক মিল
  if (pubId) conds.push(sql`y.gk = ${pubId}`);
  else if (pubQ)
    conds.push(sql`(case when exists (select 1 from publications where lower(name) = lower(${pubQ}) or lower(name_bn) = lower(${pubQ})) or exists (select 1 from items i where i.publication_id is null and lower(${brand}) = lower(${pubQ}))
                         then lower(y.pub) = lower(${pubQ}) or lower(y.pub_bn) = lower(${pubQ}) or (y.pub is null and lower(y.brand) = lower(${pubQ}))
                         else (y.pub ilike ${lk(pubQ)} or y.pub_bn ilike ${lk(pubQ)} or y.pub_short ilike ${lk(pubQ)} or (y.pub is null and y.brand ilike ${lk(pubQ)})) end)`);
  if (cat === "s") conds.push(sql`y.svc`);
  else if (cat === "p") conds.push(sql`not y.svc`);
  else if (cat === "0") conds.push(sql`not y.svc and y.path is null`);
  else if (cat) conds.push(sql`not y.svc and ${Number(cat)}::int = any(y.path)`);

  const cats = sql`cats as (
      select id, id as root, array[id] as path from item_categories where parent_id is null
      union all select c.id, k.root, k.path || c.id from item_categories c join cats k on c.parent_id = k.id)`;
  const base = sql`
    with recursive ${cats}, x as (${lines}), y as (
      select x.*, i.name, i.name_bn, i.sku, i.barcode, coalesce(i.item_type = 'service', false) as svc,
             pb.name as pub, pb.name_bn as pub_bn, pb.short_name as pub_short, ${brand} as brand, k.root, k.path,
             case when pb.id is not null then 'p' || pb.id when ${brand} is not null then 'b:' || lower(${brand}) when i.item_type = 'service' then 's' else '0' end as gk,
             coalesce(nullif(pb.name_bn, ''), pb.name, ${brand}) as glabel,
             pt.name as party, pt.phone, u.username, u.full_name
      from x join items i on i.id = x.item_id left join ${PT} pt on pt.id = x.party_id left join publications pb on pb.id = i.publication_id
      left join users u on u.id = x.uid left join cats k on k.id = i.category_id
    ), z as (select doc_date, rd, doc_id, legacy_no, ret, party_id, party, phone, uid, username, full_name, item_id, name, sku, svc, glabel, gk, root, qty, amount, cost from y where ${sql.join([...conds, ...docConds], sql` and `)})`;
  // পণ্য আর সার্ভিস আলাদা; বিলের সংখ্যায় শুধু ফেরত হওয়া আগের বিল ধরা হয় না
  const agg = sql`coalesce(sum(qty) filter (where not svc), 0)::float as qty, coalesce(sum(qty) filter (where svc), 0)::float as sqty,
      coalesce(sum(amount), 0)::float as amount, coalesce(sum(amount) filter (where svc), 0)::float as samount,
      coalesce(sum(cost), 0)::float as cost, coalesce(sum(cost) filter (where svc), 0)::float as scost,
      coalesce(sum(amount) filter (where cost = 0 and amount <> 0), 0)::float as nocost,
      count(distinct item_id) filter (where cost = 0 and amount <> 0 and not svc)::int as nc_p, count(distinct item_id) filter (where cost = 0 and amount <> 0 and svc)::int as nc_s,
      ${show === "ret" ? sql`count(distinct doc_id)` : sql`count(distinct doc_id) filter (where not ret)`}::int as n`;

  // sel = কী কী সারি, ord = কোন ক্রমে; হিসাব পুরোটাই ডাটাবেসে, পাতায় আসে শুধু এক পাতার সারি
  let sel;
  let ord = sql`amount desc, label`;
  if (mode === "item") sel = sql`select item_id::text as key, sku as code, name as label, glabel as sub, svc, ${agg} from z group by item_id, sku, name, glabel, svc`;
  else if (mode === "cat")
    sel = sql`select case when svc then 's' else coalesce(main, 0)::text end as key, '' as code,
        case when svc then ${SVC}::text else coalesce((select coalesce(nullif(c.name_bn, ''), c.name) from item_categories c where c.id = main), ${NOCAT}::text) end as label, null as sub, svc, ${agg}
      from (select z.*, case when svc then null else root end as main from z) w group by svc, main`;
  else if (mode === "publisher")
    sel = sql`select gk as key, '' as code, case gk when '0' then ${NOPUB}::text when 's' then ${SVC}::text else min(glabel) end as label, case when gk like 'b:%' then ${bn ? "ব্র্যান্ড" : "brand"}::text end as sub, gk = 's' as svc, ${agg}
      from z group by gk`;
  else if (mode === "party")
    sel = sql`select coalesce(party_id, 0)::text as key, coalesce(phone, '') as code, coalesce(party, ${walk}::text) as label, null as sub, false as svc, ${agg} from z group by party_id, phone, party`;
  else if (mode === "user")
    sel = sql`select coalesce(uid, 0)::text as key, coalesce(username, '') as code, coalesce(nullif(full_name, ''), username, '—') as label, null as sub, false as svc, ${agg} from z group by uid, username, full_name`;
  else if (mode === "day") {
    ord = sql`key`;
    sel = sql`select doc_date::text as key, '' as code, doc_date::text as label, null as sub, false as svc, ${agg} from z group by doc_date`;
  } else {
    ord = sql`d, doc_id, ret, rd, item, pub`;
    sel = sql`select doc_date::text as d, rd::text as rd, doc_id, legacy_no, ret, coalesce(party, ${walk}::text) as party, party_id as pid, item_id as iid, name as item, svc,
                  glabel as pub, coalesce(nullif(full_name, ''), username) as uname, sum(qty)::float as qty, sum(amount)::float as amount, sum(cost)::float as cost
           from z group by doc_date, rd, doc_id, legacy_no, ret, party, party_id, item_id, name, svc, glabel, full_name, username`;
  }
  const q = sql`${base}, g as (${sel}), t as (select ${agg}, coalesce(sum(cost) filter (where svc and sku = 'PRINT-JOB'), 0)::float as pcost from z),
    pg as (select g.*, row_number() over (order by ${ord})::int as rn, count(*) over ()::int as cnt from g order by rn limit ${PAGE} offset ${(page - 1) * PAGE})
    select row_to_json(t)::text as tot, pg.* from t left join pg on true order by pg.rn`;

  // বিলের ডেলিভারি/সার্ভিস চার্জ (ফেরত দেওয়া চার্জ বাদ) — কোনো একটা আইটেমের নয়, তাই আইটেম/প্রকাশনী/ক্যাটাগরি বাছলে দেখানো হয় না
  const lineFilter = !!(itemId || itemQ || pubId || pubQ || cat);
  const D = S ? { doc: sql.raw("sales"), ret: sql.raw("sale_returns"), fk: sql.raw("sale_id"), party: sql.raw("customer_id") } : { doc: sql.raw("purchases"), ret: sql.raw("purchase_returns"), fk: sql.raw("purchase_id"), party: sql.raw("supplier_id") };
  const chargeQ = sql`with c as (
      select d.id, d.service_charge as v, false as ret, d.${D.party} as party_id, d.created_by as uid from ${D.doc} d where d.status = 'posted' and d.doc_date between ${from} and ${to}
      union all
      select d.id, -r.charge_refund, true, d.${D.party}, d.created_by from ${D.ret} r join ${D.doc} d on d.id = r.${D.fk}
      where ${bySale ? sql`d.status = 'posted' and d.doc_date between ${from} and ${to}` : sql`r.doc_date between ${from} and ${to}`}
    ), y as (select c.*, pt.name as party, pt.phone, u.username, u.full_name from c left join ${PT} pt on pt.id = c.party_id left join users u on u.id = c.uid)
    select coalesce(sum(y.v), 0)::float as v from y where ${sql.join([show === "only" ? sql`not y.ret` : show === "ret" ? sql`y.ret` : sql`true`, ...docConds], sql` and `)}`;

  // হিসাবের খাতার সাথে মেলানো: কোনো ফিল্টার না থাকলে, নিট হিসাবে
  const canCheck = !lineFilter && show === "" && docConds.length === 1;
  const autoRefs = S ? sql`('sale', 'sale_return', 'production_sale')` : sql`('purchase', 'purchase_return')`;
  const ledgerQ = sql`select a.sys_key as k, (e.ref_type in ${autoRefs}) as auto, coalesce(sum(l.credit - l.debit), 0)::float as v
    from journal_lines l join journal_entries e on e.id = l.entry_id join accounts a on a.id = l.account_id
    where e.doc_date between ${from} and ${to} and a.sys_key in ${S ? sql`('sales', 'sales_return', 'sales_discount', 'service_charge', 'cogs')` : sql`('inventory', 'purchase_adjust', 'purchase_charge')`}
    group by 1, 2`;

  // বাছা বই/পার্টির নাম (সাজেস্টের ঘরে দেখানোর জন্য)
  const [res, chg, led, catRows, pubName, userName, itemName, partyName] = await Promise.all([
    db.execute(q),
    lineFilter ? null : db.execute(chargeQ),
    canCheck ? db.execute(ledgerQ) : null,
    db.execute(sql`with recursive ${cats} select c.id, coalesce(nullif(c.name_bn, ''), c.name) as name, array_length(k.path, 1) as depth
      from cats k join item_categories c on c.id = k.id order by (select array_agg((lpad(p.sort_order::text, 6, '0') || lpad(p.id::text, 8, '0')) order by o.n) from unnest(k.path) with ordinality o(id, n) join item_categories p on p.id = o.id)`),
    pubId.startsWith("p") ? db.execute(sql`select coalesce(nullif(name_bn, ''), name) as n from publications where id = ${Number(pubId.slice(1))}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(pubId === "0" ? NOPUB : pubId === "s" ? SVC : pubQ || pubId.slice(2)),
    userId ? db.execute(sql`select coalesce(nullif(full_name, ''), username) as n from users where id = ${userId}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(userId === 0 ? "—" : ""),
    itemId ? db.execute(sql`select coalesce(nullif(name_bn, ''), name) as n from items where id = ${itemId}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(""),
    partyId ? db.execute(sql`select name as n from ${PT} where id = ${partyId}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(""),
  ]);
  type A = { qty: number; sqty: number; amount: number; samount: number; cost: number; scost: number; nocost: number; nc_p: number; nc_s: number; n: number };
  type G = A & { key: string; code: string; label: string; sub: string | null; svc: boolean };
  type Dt = { d: string; rd: string | null; doc_id: number; legacy_no: string | null; ret: boolean; party: string; pid: number | null; iid: number; item: string; pub: string | null; uname: string | null; svc: boolean };
  const all = res.rows as (G & Dt & { tot: string; rn: number | null; cnt: number })[];
  const rows = all.filter((r) => r.rn !== null);
  const T = JSON.parse(all[0].tot) as A & { pcost: number };
  const count = Number(rows[0]?.cnt ?? 0);
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const charge = chg ? Number((chg.rows[0] as { v: number }).v) : 0;
  const hasSvc = Math.abs(T.sqty) > 0.0005 || Math.abs(T.samount) > 0.004;
  const hasProd = Math.abs(T.qty) > 0.0005 || Math.abs(T.amount - T.samount) > 0.004;
  const hasCharge = Math.abs(charge) > 0.004;
  const catName = cat === "s" ? (bn ? "শুধু সার্ভিস" : "Services only") : cat === "p" ? (bn ? "শুধু পণ্য" : "Products only") : cat === "0" ? NOCAT : ((catRows.rows as { id: number; name: string }[]).find((c) => c.id === Number(cat))?.name ?? "");

  // খাতার সংখ্যা: চিহ্ন এমন যে বিক্রি/চার্জ/খরচ সব ধনাত্মক
  const lv = (keys: string[], auto: boolean) => ((led?.rows ?? []) as { k: string; auto: boolean; v: number }[]).filter((r) => keys.includes(r.k) && r.auto === auto).reduce((a, r) => a + Number(r.v), 0);
  const GOODS = S ? ["sales", "sales_return", "sales_discount"] : ["inventory", "purchase_adjust"];
  const sg = S ? 1 : -1;
  const check: { label: string; rep: number; led: number; tol: number }[] = canCheck
    ? [
        { label: S ? (bn ? "মোট বিক্রি (ছাড় ও ফেরত বাদ)" : "Net sales") : bn ? "মোট ক্রয় (ছাড় ও ফেরত বাদ)" : "Net purchases", rep: T.amount, led: sg * lv(GOODS, true), tol: 0.01 },
        { label: bn ? "বিলের ডেলিভারি/সার্ভিস চার্জ" : "Bill charges", rep: charge, led: sg * lv([S ? "service_charge" : "purchase_charge"], true), tol: 0.01 },
        // সার্ভিসের খরচ খাতায় "বিক্রিত পণ্যের খরচ" হিসেবে বসে না (ছাপার কাজ বাদে)
        ...(S ? [{ label: bn ? "বিক্রি হওয়া পণ্যের ক্রয়মূল্য" : "Cost of goods sold", rep: T.cost - T.scost + T.pcost, led: -lv(["cogs"], true), tol: 1 }] : []),
      ]
    : [];
  const bad = check.filter((c) => Math.abs(c.rep - c.led) > c.tol);
  // গরমিল থাকলে কোন কোন বিলে, সেটা খুঁজে দেখানো
  const badDocs = bad.length ? await mismatches(S, from, to) : [];
  const otherSales = S && canCheck ? lv(GOODS, false) : 0;
  const svcCostOnly = T.scost - T.pcost;

  const partyWord = S ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier";
  const MODES: [Mode, string][] = [
    ["item", bn ? "আইটেমভিত্তিক" : "By item"],
    ["cat", bn ? "ক্যাটাগরিভিত্তিক" : "By category"],
    ["party", bn ? `${partyWord}ভিত্তিক` : `By ${partyWord.toLowerCase()}`],
    ["publisher", bn ? "প্রকাশনী / ব্র্যান্ডভিত্তিক" : "By publisher / brand"],
    ["user", bn ? "ইউজারভিত্তিক" : "By user"],
    ["day", bn ? "দিনভিত্তিক" : "By day"],
    ["detail", bn ? "ইনভয়েস ধরে বিস্তারিত" : "Invoice detail"],
  ];
  const base_ = S ? "/reports/sales" : "/reports/purchases";
  const href = (o: Partial<ReportSP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, from, to, p: "", ...o })) if (v !== undefined && v !== "") p.set(k, String(v));
    return `${base_}?${p}`;
  };
  const filterNote = [
    itemId ? `${bn ? "আইটেম" : "Item"}: ${itemName || `#${itemId}`}` : itemQ && `${bn ? "আইটেম" : "Item"}: ${itemQ}`,
    partyId !== null ? `${partyWord}: ${partyId ? partyName || `#${partyId}` : walk}` : partyQ && `${partyWord}: ${partyQ}`,
    cat && catName,
    (pubId || pubQ) && `${bn ? "প্রকাশনী/ব্র্যান্ড" : "Publisher/brand"}: ${pubId ? pubName : pubQ}`,
    (userId !== null || userQ) && `${bn ? "ইউজার" : "User"}: ${userId !== null ? userName : userQ}`,
    show && (bn ? { only: `শুধু ${S ? "বিক্রি" : "ক্রয়"}`, ret: "শুধু ফেরত", sale: `এই সময়ে ${S ? "কিনে" : "কেনা"} কত রইল` }[show] : show),
  ].filter(Boolean);
  const showProfit = S;
  const title = S ? (bn ? "বিক্রয় রিপোর্ট" : "Sales report") : bn ? "ক্রয় রিপোর্ট" : "Purchase report";
  const amountLabel = show === "ret" ? (bn ? "ফেরত" : "Returns") : show === "only" ? (S ? (bn ? "বিক্রয়" : "Sales") : bn ? "ক্রয়" : "Purchases") : S ? (bn ? "নিট বিক্রয়" : "Net sales") : bn ? "নিট ক্রয়" : "Net purchase";
  const tag = (t: string, c: string) => <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${c}`}>{t}</span>;
  const svcTag = tag(bn ? "সার্ভিস" : "service", "bg-violet-100 text-violet-700");
  const noCostTag = (svc: boolean) => tag(bn ? (svc ? "খরচ লেখা নেই" : "ক্রয়মূল্য লেখা নেই") : "no cost", "bg-amber-100 text-amber-800");
  const svcQty = (v: number) => <span className="block text-[11px] font-normal text-violet-700">{bn ? "সার্ভিস" : "service"} {prettyQty(v)}</span>;

  // নিচের যোগফল: পণ্য + সার্ভিস = মোট; + চার্জ = বিলের মোট
  const what = show === "ret" ? (bn ? "ফেরত" : "returns") : S ? (bn ? "বিক্রি" : "sales") : bn ? "ক্রয়" : "purchases";
  const foot = (lead: number, withRate: boolean, withCost: boolean, tail: boolean) => {
    const line = (key: string, label: React.ReactNode, a: { qty: number | null; amount: number; cost: number | null }, cls: string) => (
      <tr key={key} className={`${cls} [&_td]:px-3 [&_td]:py-2`}>
        <td colSpan={lead}>{label}</td>
        <td className="text-right tabular-nums">{a.qty === null ? "" : prettyQty(a.qty)}</td>
        {withRate && <td className="text-right tabular-nums">{a.qty && a.amount / a.qty >= 0 ? fmt(a.amount / a.qty) : ""}</td>}
        <td className="text-right tabular-nums">{fmtSigned(a.amount)}</td>
        {withCost && <td className="text-right tabular-nums">{a.cost === null ? "" : fmtSigned(a.cost)}</td>}
        {showProfit && <td className="text-right tabular-nums">{a.cost === null ? "" : fmtSigned(a.amount - a.cost)}</td>}
        {withCost && <td className="text-right tabular-nums">{a.cost === null || !a.amount ? "" : (((a.amount - a.cost) / a.amount) * 100).toFixed(1)}</td>}
        {tail && <td className="no-print" />}
      </tr>
    );
    const split = hasSvc && hasProd;
    const top = "[&_td]:border-t-2";
    return (
      <tfoot>
        {split && line("p", bn ? `পণ্য ${what}` : `Product ${what}`, { qty: T.qty, amount: T.amount - T.samount, cost: T.cost - T.scost }, top)}
        {split && line("s", bn ? `সার্ভিস ${what}` : `Service ${what}`, { qty: T.sqty, amount: T.samount, cost: T.scost }, "")}
        {line("t", bn ? (hasSvc || hasCharge ? `মোট ${what}` : "মোট") : "Total", { qty: split ? null : hasSvc ? T.sqty : T.qty, amount: T.amount, cost: T.cost }, `font-bold ${top}`)}
        {hasCharge && line("c", <>{bn ? "+ বিলের ডেলিভারি/সার্ভিস চার্জ" : "+ Bill delivery/service charge"} {S && <span className="text-xs text-gray-500">({bn ? "আলাদা আয়, ওপরের লাভে ধরা নেই" : "separate income, not in profit"})</span>}</>, { qty: null, amount: charge, cost: null }, "text-gray-700")}
        {hasCharge && line("b", bn ? (show === "ret" ? "সব ফেরতের মোট" : "সব বিলের মোট") : "Bill total", { qty: null, amount: T.amount + charge, cost: null }, "font-bold [&_td]:border-t")}
      </tfoot>
    );
  };

  return (
    <div className="space-y-4">
      <ReportHead title={title} sub={`${MODES.find((m) => m[0] === mode)![1]} · ${fmtDate(from, lang)} — ${fmtDate(to, lang)}${filterNote.length ? " · " + filterNote.join(" · ") : ""}`} action={base_} lang={lang} rows>
        {/* সারি ১: কী আর কবের; সারি ২: কোন বই/কে — দুই সারির ঘর একই মাপে সারিবদ্ধ */}
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-5">
  <Field label={bn ? "ধরন" : "Group by"}>
            <select name="mode" defaultValue={mode} className="input w-full">
              {MODES.map(([m, l]) => (
                <option key={m} value={m}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
  <Field label={bn ? "থেকে" : "From"}>
            <input type="date" name="from" defaultValue={from} className="input w-full" />
          </Field>
  <Field label={bn ? "পর্যন্ত" : "To"}>
            <input type="date" name="to" defaultValue={to} className="input w-full" />
          </Field>
  <Field label={bn ? "কী দেখবেন" : "Show"}>
    <select name="ret" defaultValue={show} className="input w-full">
      <option value="">{bn ? `নিট ${S ? "বিক্রি" : "ক্রয়"} (ফেরত বাদ)` : "Net (less returns)"}</option>
      <option value="only">{bn ? `শুধু ${S ? "বিক্রি" : "ক্রয়"}` : S ? "Sales only" : "Purchases only"}</option>
      <option value="ret">{bn ? "শুধু ফেরত" : "Returns only"}</option>
      <option value="sale">{bn ? `এই সময়ে ${S ? "কিনে" : "কেনা"} কত কপি রইল` : "Kept from this period"}</option>
    </select>
  </Field>
          <Field label={bn ? "পণ্য / সার্ভিস / ক্যাটাগরি" : "Type / category"}>
            <select name="cat" defaultValue={cat} className="input w-full">
              <option value="">{bn ? "সব" : "All"}</option>
              <option value="p">{bn ? "শুধু পণ্য" : "Products only"}</option>
              <option value="s">{bn ? "শুধু সার্ভিস" : "Services only"}</option>
              <optgroup label={bn ? "পণ্যের ক্যাটাগরি" : "Product category"}>
                {(catRows.rows as { id: number; name: string; depth: number }[]).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {"\u00a0\u00a0".repeat(c.depth - 1) + c.name}
                  </option>
                ))}
                <option value="0">{NOCAT}</option>
              </optgroup>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-5">
  <Field label={bn ? "আইটেম (নাম / কোড)" : "Item (name / code)"}>
            <SuggestInput kind="item" name="item" idName="item_id" defaultText={itemId ? itemName : itemQ} defaultId={itemId || null} className="w-full" placeholder={bn ? "সব আইটেম" : "All items"} />
          </Field>
  <Field label={bn ? `${partyWord} (নাম / মোবাইল)` : `${partyWord} (name / phone)`}>
            <SuggestInput kind={S ? "customer" : "supplier"} name="party" idName="party_id" defaultText={partyId ? partyName : partyQ} defaultId={partyId || null} className="w-full" placeholder={bn ? "সবাই" : "All"} />
          </Field>
  <Field label={bn ? "প্রকাশনী / ব্র্যান্ড" : "Publisher / brand"}>
            <SuggestInput kind="pub" name="pub" idName="pub_id" defaultText={pubId ? pubName : pubQ} defaultId={pubId || null} className="w-full" placeholder={bn ? "সব" : "All"} />
          </Field>
  <Field label={bn ? "ইউজার (এন্ট্রি যার)" : "User (entered by)"}>
            <SuggestInput kind="user" name="user" idName="user_id" defaultText={userId ? userName : userQ} defaultId={userId || null} className="w-full" placeholder={bn ? "সব ইউজার" : "All users"} />
          </Field>
          <button className="btn-primary col-span-2 h-10 w-full justify-center text-center md:col-span-1">{bn ? "দেখুন" : "Show"}</button>
        </div>
        {userId === 0 && <input type="hidden" name="user_id" value={0} />}
        {partyId === 0 && <input type="hidden" name="party_id" value={0} />}
      </ReportHead>

      {(itemId > 0 || partyId !== null || pubId || userId !== null) && (
        <p className="no-print text-sm">
          <Link href={href({ item_id: "", party_id: "", item: "", party: "", pub: "", pub_id: "", user: "", user_id: "" })} className="text-brand hover:underline">
            ✕ {bn ? "বাছাই করা ফিল্টার তুলে দিন" : "Clear item/party filter"}
          </Link>
        </p>
      )}

      {showProfit && show !== "ret" && T.nc_p + T.nc_s > 0 && Math.abs(T.nocost) > 0.004 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {bn
            ? `${[T.nc_p ? `${T.nc_p}টি পণ্যের ক্রয়মূল্য` : "", T.nc_s ? `${T.nc_s}টি সার্ভিসের খরচ` : ""].filter(Boolean).join(" ও ")} লেখা ছিল না (বিক্রি ৳ ${fmt(T.nocost)})। ওগুলোর পুরো দামটাই লাভ দেখাচ্ছে, তাই আসল লাভ কম হতে পারে।`
            : `Cost missing on ${T.nc_p + T.nc_s} item(s) (sales ${fmt(T.nocost)}); profit may be overstated.`}
        </p>
      )}

      <div className="card overflow-x-auto p-0">
        {mode === "detail" ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>{bn ? "তারিখ" : "Date"}</th>
                <th>{bn ? "ইনভয়েস" : "Invoice"}</th>
                <th>{partyWord}</th>
                <th>{bn ? "আইটেম" : "Item"}</th>
                <th>{bn ? "ইউজার" : "User"}</th>
                <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
                <th className="text-right">{bn ? "গড় দর" : "Avg rate"}</th>
                <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
                {showProfit && <th className="text-right">{bn ? "লাভ" : "Profit"}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-gray-500">
                    {bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}
                  </td>
                </tr>
              )}
              {rows.map((r, i) => (
                <tr key={i} className={r.ret ? "bg-red-50/50" : ""}>
                  <td className="whitespace-nowrap">{fmtDate(r.d, lang)}</td>
                  <td className="whitespace-nowrap">
                    <Link href={`/${S ? "sales" : "purchases"}/${r.doc_id}`} className="font-mono text-brand hover:underline">
                      {docNo(S ? "S" : "P", Number(r.doc_id), r.legacy_no)}
                    </Link>
                    {r.ret && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-700">{bn ? "ফেরত" : "return"}{bySale && r.rd && r.rd !== r.d ? ` ${fmtDate(r.rd, lang)}` : ""}</span>}
                  </td>
                  <td>
                    <Link href={href({ party_id: String(r.pid ?? 0), party: "" })} className="hover:text-brand hover:underline">
                      {r.party}
                    </Link>
                  </td>
                  <td>
                    <Link href={href({ item_id: String(r.iid), item: "" })} className="hover:text-brand hover:underline">
                      {r.item}
                    </Link>
                    {r.pub && <span className="ml-1 text-xs text-gray-500">({r.pub})</span>}
                    {r.svc && svcTag}
                    {showProfit && Number(r.cost) === 0 && Number(r.amount) !== 0 && noCostTag(r.svc)}
                  </td>
                  <td className="text-xs text-gray-600">{r.uname ?? "—"}</td>
                  <td className="text-right font-semibold tabular-nums">{prettyQty(r.qty)}</td>
                  <td className="text-right text-gray-600 tabular-nums">{Number(r.qty) ? fmt(Number(r.amount) / Number(r.qty)) : "—"}</td>
                  <td className="text-right tabular-nums">{fmtSigned(Number(r.amount))}</td>
                  {showProfit && <td className="text-right tabular-nums">{fmtSigned(Number(r.amount) - Number(r.cost))}</td>}
                </tr>
              ))}
            </tbody>
            {foot(5, true, false, false)}
          </table>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                {mode === "item" && <th>{bn ? "কোড" : "Code"}</th>}
                {mode === "party" && <th>{bn ? "মোবাইল" : "Phone"}</th>}
                {mode === "user" && <th>{bn ? "ইউজারনেম" : "Username"}</th>}
                <th>{MODES.find((m) => m[0] === mode)![1].replace(/ভিত্তিক$/, "")}</th>
                <th className="text-right">{S ? (bn ? "ইনভয়েস" : "Invoices") : bn ? "ক্রয়" : "Purchases"}</th>
                <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
                {!S && <th className="text-right">{bn ? "গড় দর" : "Avg rate"}</th>}
                <th className="text-right">{amountLabel}</th>
                {showProfit && (
                  <>
                    <th className="text-right">{bn ? "ক্রয়মূল্য" : "Cost"}</th>
                    <th className="text-right">{bn ? "লাভ" : "Profit"}</th>
                    <th className="text-right">%</th>
                  </>
                )}
                <th className="no-print" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-gray-500">
                    {S ? (bn ? "এই সময়ে কোনো বিক্রয় নেই" : "No sales in this period") : bn ? "এই সময়ে কোনো ক্রয় নেই" : "No purchases in this period"}
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const profit = Number(r.amount) - Number(r.cost);
                const pct = Number(r.amount) ? (profit / Number(r.amount)) * 100 : 0;
                const drill: Partial<ReportSP> =
                  mode === "item"
                    ? { mode: "detail", item_id: String(r.key), item: "" }
                    : mode === "party"
                      ? { mode: "detail", party_id: String(r.key), party: "" }
                      : mode === "user"
                        ? { mode: "detail", user_id: r.key, user: "" }
                        : mode === "publisher"
                        ? { mode: "item", pub_id: r.key, pub: r.key.startsWith("b:") ? r.label : "" }
                        : mode === "cat"
                        ? { mode: "item", cat: r.key }
                        : { mode: "detail", from: String(r.key), to: String(r.key) };
                return (
                  <tr key={String(r.key)}>
                    <td className="text-gray-400">{r.rn}</td>
                    {mode === "item" && <td className="font-mono text-xs text-gray-500">{r.code}</td>}
                    {mode === "party" && <td className="text-xs text-gray-500">{r.code}</td>}
                    {mode === "user" && <td className="font-mono text-xs text-gray-500">{r.code}</td>}
                    <td>
                      {mode === "day" ? (
                        fmtDate(String(r.key), lang)
                      ) : mode === "party" && Number(r.key) ? (
                        <Link href={`/reports/ledger?type=${S ? "customer" : "supplier"}&id=${r.key}`} className="hover:text-brand hover:underline">
                          {r.label}
                        </Link>
                      ) : mode === "item" ? (
                        <>
                          <Link href={`/inventory/${r.key}`} className="hover:text-brand hover:underline">
                            {r.label}
                          </Link>
                          {r.sub && <span className="ml-1 text-xs text-gray-500">({r.sub})</span>}
                          {r.svc && svcTag}
                          {showProfit && Number(r.cost) === 0 && Number(r.amount) !== 0 && noCostTag(r.svc)}
                        </>
                      ) : (
                        <>
                          {r.label}
                          {r.sub && <span className="ml-1 text-xs text-gray-500">({r.sub})</span>}
                        </>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{r.n}</td>
                    <td className="text-right font-semibold tabular-nums">
                      {r.svc ? svcQty(r.sqty) : (
                        <>
                          {prettyQty(r.qty)}
                          {Number(r.sqty) !== 0 && svcQty(r.sqty)}
                        </>
                      )}
                    </td>
                    {!S && <td className="text-right text-gray-600 tabular-nums">{r.svc ? (Number(r.sqty) ? fmt(r.samount / r.sqty) : "—") : Number(r.qty) && (r.amount - r.samount) / r.qty >= 0 ? fmt((r.amount - r.samount) / r.qty) : "—"}</td>}
                    <td className="text-right tabular-nums">{fmtSigned(Number(r.amount))}</td>
                    {showProfit && (
                      <>
                        <td className="text-right text-gray-600 tabular-nums">{fmtSigned(Number(r.cost))}</td>
                        <td className={`text-right font-medium tabular-nums ${profit < 0 ? "text-red-600" : "text-green-700"}`}>{fmtSigned(profit)}</td>
                        <td className="text-right text-gray-500 tabular-nums">{Number(r.amount) && Number(r.cost) ? pct.toFixed(1) : "—"}</td>
                      </>
                    )}
                    <td className="no-print text-right">
                      <Link href={href(drill)} className="text-xs text-brand hover:underline" title={bn ? "বিস্তারিত" : "Details"}>
                        🔍
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {foot(mode === "item" || mode === "party" || mode === "user" ? 4 : 3, !S, S, true)}
          </table>
        )}
      </div>
      {(pages > 1 || page > 1) && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          {page > 1 && (
            <Link href={href({ p: String(Math.min(page - 1, pages)) })} className="btn-outline no-print">
              ← {bn ? "আগের পাতা" : "Previous"}
            </Link>
          )}
          <span className="text-gray-600">
            {rows.length ? (bn ? `${rows[0].rn}–${rows[rows.length - 1].rn} নম্বর, মোট ${count}টি সারি (ওপরের যোগফল সবগুলোর)` : `${rows[0].rn}–${rows[rows.length - 1].rn} of ${count} rows (totals cover all)`) : bn ? "এই পাতায় কিছু নেই" : "Nothing on this page"}
          </span>
          {page < pages && (
            <Link href={href({ p: String(page + 1) })} className="btn-outline no-print">
              {bn ? "পরের পাতা" : "Next"} →
            </Link>
          )}
        </div>
      )}

      {check.length > 0 && (
        <details className={`no-print rounded-lg border px-3 py-2 text-sm ${bad.length ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
          <summary className={`cursor-pointer font-medium ${bad.length ? "text-red-800" : "text-emerald-800"}`}>
            {bad.length ? (bn ? "⚠ হিসাবের খাতার সাথে পার্থক্য আছে" : "Differs from the ledger") : bn ? "✓ হিসাবের খাতার সাথে মিলেছে" : "Matches the ledger"}
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full max-w-2xl text-sm [&_td]:py-1 [&_th]:py-1">
              <thead className="text-xs text-gray-600">
                <tr>
                  <th className="text-left" />
                  <th className="text-right">{bn ? "এই রিপোর্ট" : "Report"}</th>
                  <th className="text-right">{bn ? "হিসাবের খাতা" : "Ledger"}</th>
                  <th className="text-right">{bn ? "পার্থক্য" : "Difference"}</th>
                </tr>
              </thead>
              <tbody>
                {check.map((c) => (
                  <tr key={c.label}>
                    <td>{c.label}</td>
                    <td className="text-right tabular-nums">{fmtSigned(c.rep)}</td>
                    <td className="text-right tabular-nums">{fmtSigned(c.led)}</td>
                    <td className="text-right tabular-nums">{fmtSigned(c.rep - c.led)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {badDocs.length > 0 && (
            <p className="mt-2 text-red-900">
              {bn ? "যেখানে মিলছে না: " : "Mismatched: "}
              {badDocs.map((d, i) => (
                <span key={i}>
                  {i > 0 && ", "}
                  {d.doc ? (
                    <Link href={`/${S ? "sales" : "purchases"}/${d.doc}`} className="font-mono underline">
                      {docNo(S ? "S" : "P", d.doc, d.legacy)}
                    </Link>
                  ) : (
                    <span>{bn ? `মুছে যাওয়া ${d.ret ? "ফেরত" : "বিল"} #${d.id}` : `deleted #${d.id}`}</span>
                  )}
                  {d.doc && d.ret ? (bn ? " (ফেরত)" : " (return)") : ""}
                </span>
              ))}
            </p>
          )}
          {bn && Math.abs(otherSales) > 0.004 && <p className="mt-1 text-xs text-gray-700">লাভ-ক্ষতি রিপোর্টের বিক্রিতে এর বাইরে আরও ৳ {fmtSigned(otherSales)} আছে: বাকি আদায়ে দেওয়া ছাড় আর হাতে লেখা জার্নাল, যা কোনো বিলের আইটেমের নয়।</p>}
          {bn && S && Math.abs(svcCostOnly) > 0.004 && <p className="mt-1 text-xs text-gray-700">সার্ভিসের লেখা খরচ ৳ {fmtSigned(svcCostOnly)} শুধু এই রিপোর্টের লাভে বাদ গেছে। খাতায় ওটা বসে তখনই, যখন আসল খরচটা ভাউচারে তোলেন।</p>}
        </details>
      )}
      <p className="no-print text-xs text-gray-500">
        {bn
          ? `🔍 চাপলে ভেঙে দেখা যায় — আইটেম → কোন কোন ইনভয়েসে, ${partyWord} → কী কী আইটেম। যেমন: "আইটেম" ঘরে বইয়ের নাম আর "${partyWord}" ঘরে নাম লিখে খুঁজলে ওই ${partyWord.toLowerCase()}কে ওই বই কত কপি ${S ? "বিক্রি" : "থেকে কেনা"} হয়েছে দেখাবে।`
          : "Net of returns. 🔍 drills down."}
        {S && (bn ? " ক্রয়মূল্য = বিক্রির সময়ের আইটেমের ক্রয়মূল্য। বিলের ছাড় প্রতিটা আইটেমে দাম অনুপাতে ভাগ হয়েছে। সার্ভিসের পরিমাণ পণ্যের পরিমাণে যোগ হয় না।" : " Cost = purchase price at time of sale.")}
        {lineFilter && (bn ? " আইটেম, প্রকাশনী/ব্র্যান্ড বা ক্যাটাগরি বাছলে বিলের ডেলিভারি/সার্ভিস চার্জ দেখানো হয় না, কারণ ওটা পুরো বিলের।" : "")}
        {bn &&
          {
            "": ` নিট: এই সময়ে হওয়া ${S ? "বিক্রি" : "ক্রয়"} থেকে এই সময়ে হওয়া ফেরত বাদ (মাসের ${S ? "বিক্রি ও লাভের" : "ক্রয়ের"} হিসাবে এটাই ঠিক)।`,
            only: ` শুধু ${S ? "বিক্রি" : "ক্রয়"}, ফেরত বাদ দেওয়া হয়নি।`,
            ret: " শুধু এই সময়ে হওয়া ফেরত।",
            sale: ` এই সময়ে ${S ? "বিক্রি" : "কেনা"} বইয়ের যত ফেরত আজ পর্যন্ত হয়েছে সব বাদ, আগের ${S ? "বিক্রির" : "কেনার"} ফেরত এখানে নেই। কাউকে কপি ধরে ছাড় দিতে এটাই দেখুন।`,
          }[show]}
      </p>
    </div>
  );
}

/** যে বিল বা ফেরতের টাকা/ক্রয়মূল্য হিসাবের খাতার এন্ট্রির সাথে মেলে না (প্রথম ২০টা) */
async function mismatches(S: boolean, from: string, to: string) {
  const r = await db.execute(
    S
      ? sql`with rep as (
          select 'sale' as t, s.id, case when coalesce(sum(sl.line_total), 0) > 0 then s.total - s.service_charge else 0 end as g,
                 coalesce(sum(sl.qty * sl.unit_cost) filter (where i.item_type <> 'service' or i.sku = 'PRINT-JOB'), 0) as c, s.service_charge as h
          from sales s left join sale_lines sl on sl.sale_id = s.id left join items i on i.id = sl.item_id where s.status = 'posted' and s.doc_date between ${from} and ${to} group by s.id
          union all
          select 'sale_return', r.id, -coalesce(sum(rl.amount), 0), -coalesce(sum(rl.qty * sl.unit_cost) filter (where i.item_type <> 'service' or i.sku = 'PRINT-JOB'), 0), -r.charge_refund
          from sale_returns r left join sale_return_lines rl on rl.return_id = r.id left join sale_lines sl on sl.id = rl.sale_line_id left join items i on i.id = rl.item_id where r.doc_date between ${from} and ${to} group by r.id
        ), led as (
          select case when e.ref_type = 'production_sale' then 'sale' else e.ref_type end as t, coalesce(d.sale_id, e.ref_id) as id,
                 sum(l.credit - l.debit) filter (where a.sys_key in ('sales', 'sales_return', 'sales_discount')) as g, sum(l.debit - l.credit) filter (where a.sys_key = 'cogs') as c, sum(l.credit - l.debit) filter (where a.sys_key = 'service_charge') as h
          from journal_entries e join journal_lines l on l.entry_id = e.id join accounts a on a.id = l.account_id left join production_deliveries d on e.ref_type = 'production_sale' and d.id = e.ref_id
          where e.doc_date between ${from} and ${to} and e.ref_type in ('sale', 'sale_return', 'production_sale') group by 1, 2
        )
        select t, id, case when t = 'sale' then (select s.id from sales s where s.id = m.id) else (select r.sale_id from sale_returns r where r.id = m.id) end as doc,
               (select s.legacy_no from sales s where s.id = case when t = 'sale' then m.id else (select r.sale_id from sale_returns r where r.id = m.id) end) as legacy
        from (select t, id, coalesce(rep.g, 0) - coalesce(led.g, 0) as g, coalesce(rep.c, 0) - coalesce(led.c, 0) as c, coalesce(rep.h, 0) - coalesce(led.h, 0) as h from rep full join led using (t, id)) m
        where abs(g) > 0.005 or abs(h) > 0.005 or abs(c) > 0.05 order by t, id limit 20`
      : sql`with rep as (
          select 'purchase' as t, p.id, case when coalesce(sum(pl.line_total), 0) > 0 then p.total - p.service_charge else 0 end as g, p.service_charge as h
          from purchases p left join purchase_lines pl on pl.purchase_id = p.id where p.status = 'posted' and p.doc_date between ${from} and ${to} group by p.id
          union all
          select 'purchase_return', r.id, -coalesce(sum(rl.amount), 0), -r.charge_refund from purchase_returns r left join purchase_return_lines rl on rl.return_id = r.id where r.doc_date between ${from} and ${to} group by r.id
        ), led as (
          select e.ref_type as t, e.ref_id as id, sum(l.debit - l.credit) filter (where a.sys_key in ('inventory', 'purchase_adjust')) as g, sum(l.debit - l.credit) filter (where a.sys_key = 'purchase_charge') as h
          from journal_entries e join journal_lines l on l.entry_id = e.id join accounts a on a.id = l.account_id
          where e.doc_date between ${from} and ${to} and e.ref_type in ('purchase', 'purchase_return') group by 1, 2
        )
        select t, id, case when t = 'purchase' then (select p.id from purchases p where p.id = m.id) else (select r.purchase_id from purchase_returns r where r.id = m.id) end as doc,
               (select p.legacy_no from purchases p where p.id = case when t = 'purchase' then m.id else (select r.purchase_id from purchase_returns r where r.id = m.id) end) as legacy
        from (select t, id, coalesce(rep.g, 0) - coalesce(led.g, 0) as g, coalesce(rep.h, 0) - coalesce(led.h, 0) as h from rep full join led using (t, id)) m
        where abs(g) > 0.005 or abs(h) > 0.005 order by t, id limit 20`,
  );
  return (r.rows as { t: string; id: number; doc: number | null; legacy: string | null }[]).map((x) => ({ id: Number(x.id), doc: x.doc === null ? null : Number(x.doc), legacy: x.legacy, ret: x.t.endsWith("_return") }));
}
