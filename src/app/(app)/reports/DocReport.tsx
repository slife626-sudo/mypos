import Link from "next/link";
import { SuggestInput } from "@/components/SuggestInput";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { prettyQty } from "@/lib/amount";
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
  item_id?: string;
  party_id?: string;
  user?: string;
  /** ফেরত কোন তারিখ ধরে: "sale" = বিক্রি/ক্রয়ের তারিখে (ওই সময়ে কিনে কত রেখেছেন), না হলে ফেরতের তারিখে */
  ret?: string;
};
type Mode = "item" | "party" | "publisher" | "user" | "day" | "detail";
type Kind = "sale" | "purchase";

/**
 * বিক্রয় / ক্রয় রিপোর্ট (একই কাঠামো) — আইটেম, কাস্টমার/সাপ্লায়ার, প্রকাশনী, দিন, বা প্রতিটা ইনভয়েস ধরে।
 * ফিল্টার: বই, কাস্টমার/সাপ্লায়ার, প্রকাশনী — যেমন "এই বইটা এই কাস্টমারের কাছে এই সময়ে কত কপি"।
 * ফেরত বাদ দিয়ে নিট।
 */
export async function DocReport({ kind, sp, lang }: { kind: Kind; sp: ReportSP; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const S = kind === "sale";
  const { from, to } = range(sp);
  const mode: Mode = (["item", "party", "publisher", "user", "day", "detail"] as const).includes(sp.mode as Mode) ? (sp.mode as Mode) : "item";
  const itemQ = (sp.item ?? "").trim().slice(0, 100);
  const partyQ = (sp.party ?? "").trim().slice(0, 100);
  const pubQ = (sp.pub ?? "").trim().slice(0, 100);
  const userQ = (sp.user ?? "").trim().slice(0, 100);
  const itemId = Number(sp.item_id) || 0;
  const partyId = sp.party_id === "0" ? 0 : Number(sp.party_id) || null;
  // কী দেখাবে: নিট (ফেরতের তারিখে বাদ) / শুধু বিক্রি / শুধু ফেরত / এই সময়ে কিনে কত রইল (ফেরত বিক্রির তারিখে)
  const show: "" | "sale" | "only" | "ret" = sp.ret === "sale" || sp.ret === "only" || sp.ret === "ret" ? sp.ret : "";
  const bySale = show === "sale";
  const lk = (s: string) => `%${s.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

  // লাইনভিত্তিক: ক্রয়/বিক্রয় (+) আর ফেরত (−)
  const base = S
    ? sql`
    with x as (
      select s.doc_date, s.id as doc_id, s.legacy_no, false as ret, s.customer_id as party_id, s.created_by as uid, sl.item_id, sl.qty,
             case when s.subtotal > 0 then sl.line_total * s.total / s.subtotal else 0 end as amount,
             sl.qty * sl.unit_cost as cost, null::date as rd
      from sale_lines sl join sales s on s.id = sl.sale_id
      where s.status = 'posted' and s.doc_date between ${from} and ${to}
      union all
      select ${bySale ? sql`s.doc_date` : sql`r.doc_date`}, s.id, s.legacy_no, true, s.customer_id, s.created_by, rl.item_id, -rl.qty, -rl.amount, -rl.qty * sl.unit_cost, r.doc_date
      from sale_return_lines rl join sale_returns r on r.id = rl.return_id
      join sale_lines sl on sl.id = rl.sale_line_id join sales s on s.id = r.sale_id
      -- বিক্রির তারিখ ধরলে: ওই সময়ের বিক্রির ফেরত, যখনই হোক (বাতিল বিলের ফেরত বাদ)
      where ${bySale ? sql`s.status = 'posted' and s.doc_date between ${from} and ${to}` : sql`r.doc_date between ${from} and ${to}`}
    )`
    : sql`
    with x as (
      select p.doc_date, p.id as doc_id, p.legacy_no, false as ret, p.supplier_id as party_id, p.created_by as uid, pl.item_id, pl.qty,
             case when p.subtotal > 0 then pl.line_total * (p.subtotal - p.discount) / p.subtotal else 0 end as amount,
             0::numeric as cost, null::date as rd
      from purchase_lines pl join purchases p on p.id = pl.purchase_id
      where p.status = 'posted' and p.doc_date between ${from} and ${to}
      union all
      select ${bySale ? sql`p.doc_date` : sql`r.doc_date`}, p.id, p.legacy_no, true, p.supplier_id, p.created_by, rl.item_id, -rl.qty, -rl.amount, 0, r.doc_date
      from purchase_return_lines rl join purchase_returns r on r.id = rl.return_id
      join purchases p on p.id = r.purchase_id
      where ${bySale ? sql`p.status = 'posted' and p.doc_date between ${from} and ${to}` : sql`r.doc_date between ${from} and ${to}`}
    )`;
  const PT = sql.raw(S ? "customers" : "suppliers");

  const conds = [show === "only" ? sql`not x.ret` : show === "ret" ? sql`x.ret` : sql`true`];
  if (itemId) conds.push(sql`x.item_id = ${itemId}`);
  else if (itemQ) conds.push(sql`(i.name ilike ${lk(itemQ)} or i.sku ilike ${lk(itemQ)} or i.barcode = ${itemQ})`);
  if (partyId !== null) conds.push(partyId === 0 ? sql`x.party_id is null` : sql`x.party_id = ${partyId}`);
  else if (partyQ) conds.push(sql`(pt.name ilike ${lk(partyQ)} or pt.phone ilike ${lk(partyQ)})`);
  // নাম হুবহু মিললে শুধু ওটাই, না হলে আংশিক মিল
  if (pubQ)
    conds.push(sql`(case when exists (select 1 from publications where lower(name) = lower(${pubQ}) or lower(name_bn) = lower(${pubQ}))
                         then lower(pb.name) = lower(${pubQ}) or lower(pb.name_bn) = lower(${pubQ})
                         else (pb.name ilike ${lk(pubQ)} or pb.name_bn ilike ${lk(pubQ)} or pb.short_name ilike ${lk(pubQ)}) end)`);
  if (userQ)
    conds.push(sql`(case when exists (select 1 from users where lower(username) = lower(${userQ}) or lower(full_name) = lower(${userQ}))
                         then lower(u.username) = lower(${userQ}) or lower(u.full_name) = lower(${userQ})
                         else (u.username ilike ${lk(userQ)} or u.full_name ilike ${lk(userQ)}) end)`);
  const where = sql.join(conds, sql` and `);
  const from_ = sql`from x join items i on i.id = x.item_id left join ${PT} pt on pt.id = x.party_id left join publications pb on pb.id = i.publication_id left join users u on u.id = x.uid where ${where}`;
  const agg = sql`sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost, count(distinct x.doc_id)::int as n`;
  const walk = S ? (bn ? "নগদ কাস্টমার" : "Walk-in") : bn ? "সাপ্লায়ার ছাড়া" : "No supplier";

  let q;
  if (mode === "item") q = sql`${base} select i.id as key, i.sku as code, i.name as label, coalesce(pb.name_bn, pb.name) as sub, ${agg} ${from_} group by i.id, pb.id order by amount desc`;
  else if (mode === "publisher")
    q = sql`${base} select coalesce(pb.id, 0) as key, '' as code, coalesce(pb.name_bn, pb.name, '—') as label, null as sub, ${agg} ${from_} group by pb.id order by amount desc`;
  else if (mode === "party")
    q = sql`${base} select coalesce(pt.id, 0) as key, coalesce(pt.phone, '') as code, coalesce(pt.name, ${walk}) as label, null as sub, ${agg} ${from_} group by pt.id order by amount desc`;
  else if (mode === "user")
    q = sql`${base} select coalesce(u.id, 0) as key, coalesce(u.username, '') as code, coalesce(nullif(u.full_name, ''), u.username, '—') as label, null as sub, ${agg} ${from_} group by u.id order by amount desc`;
  else if (mode === "day") q = sql`${base} select x.doc_date::text as key, '' as code, x.doc_date::text as label, null as sub, ${agg} ${from_} group by x.doc_date order by x.doc_date`;
  else
    q = sql`${base} select x.doc_date::text as d, x.rd::text as rd, x.doc_id, x.legacy_no, x.ret, coalesce(pt.name, ${walk}) as party, pt.id as pid, i.id as iid, i.name as item,
                  coalesce(pb.name_bn, pb.name) as pub, coalesce(nullif(u.full_name, ''), u.username) as uname, sum(x.qty)::float as qty, sum(x.amount)::float as amount, sum(x.cost)::float as cost
           ${from_} group by x.doc_date, x.rd, x.doc_id, x.legacy_no, x.ret, pt.id, i.id, pb.id, u.id order by x.doc_date, x.doc_id, x.ret, x.rd limit 2000`;

  // বাছা বই/পার্টির নাম (সাজেস্টের ঘরে দেখানোর জন্য)
  const [res, itemName, partyName] = await Promise.all([
    db.execute(q),
    itemId ? db.execute(sql`select coalesce(nullif(name_bn, ''), name) as n from items where id = ${itemId}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(""),
    partyId ? db.execute(sql`select name as n from ${PT} where id = ${partyId}`).then((r) => (r.rows[0] as { n: string } | undefined)?.n ?? "") : Promise.resolve(""),
  ]);
  type G = { key: string | number; code: string; label: string; sub: string | null; qty: number; amount: number; cost: number; n: number };
  type D = { d: string; rd: string | null; doc_id: number; legacy_no: string | null; ret: boolean; party: string; pid: number | null; iid: number; item: string; pub: string | null; uname: string | null; qty: number; amount: number; cost: number };
  const rows = res.rows as (G & D)[];
  const T = rows.reduce((a, r) => ({ qty: a.qty + Number(r.qty), amount: a.amount + Number(r.amount), cost: a.cost + Number(r.cost) }), { qty: 0, amount: 0, cost: 0 });

  const partyWord = S ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier";
  const MODES: [Mode, string][] = [
    ["item", bn ? "আইটেমভিত্তিক" : "By item"],
    ["party", bn ? `${partyWord}ভিত্তিক` : `By ${partyWord.toLowerCase()}`],
    ["publisher", bn ? "প্রকাশনীভিত্তিক" : "By publisher"],
    ["user", bn ? "ইউজারভিত্তিক" : "By user"],
    ["day", bn ? "দিনভিত্তিক" : "By day"],
    ["detail", bn ? "ইনভয়েস ধরে বিস্তারিত" : "Invoice detail"],
  ];
  const base_ = S ? "/reports/sales" : "/reports/purchases";
  const href = (o: Partial<ReportSP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, from, to, ...o })) if (v !== undefined && v !== "") p.set(k, String(v));
    return `${base_}?${p}`;
  };
  const filterNote = [
    itemId ? `${bn ? "বই" : "Item"}: ${itemName || `#${itemId}`}` : itemQ && `${bn ? "বই" : "Item"}: ${itemQ}`,
    partyId !== null ? `${partyWord}: ${partyId ? partyName || `#${partyId}` : walk}` : partyQ && `${partyWord}: ${partyQ}`,
    pubQ && `${bn ? "প্রকাশনী" : "Publisher"}: ${pubQ}`,
    userQ && `${bn ? "ইউজার" : "User"}: ${userQ}`,
    show && (bn ? { only: `শুধু ${S ? "বিক্রি" : "ক্রয়"}`, ret: "শুধু ফেরত", sale: `এই সময়ে ${S ? "কিনে" : "কেনা"} কত রইল` }[show] : show),
  ].filter(Boolean);
  const showProfit = S;
  const title = S ? (bn ? "বিক্রয় রিপোর্ট" : "Sales report") : bn ? "ক্রয় রিপোর্ট" : "Purchase report";
  const amountLabel = S ? (bn ? "নিট বিক্রয়" : "Net sales") : bn ? "নিট ক্রয়" : "Net purchase";

  return (
    <div className="space-y-4">
      <ReportHead title={title} sub={`${MODES.find((m) => m[0] === mode)![1]} · ${fmtDate(from, lang)} — ${fmtDate(to, lang)}${filterNote.length ? " · " + filterNote.join(" · ") : ""}`} action={base_} lang={lang} rows>
        {/* সারি ১: কী আর কবের; সারি ২: কোন বই/কে — দুই সারির ঘর একই মাপে সারিবদ্ধ */}
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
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
          <span className="hidden w-24 md:block" aria-hidden />
        </div>
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
  <Field label={bn ? "বই (নাম / কোড / বারকোড)" : "Item (name / code / barcode)"}>
            <SuggestInput kind="item" name="item" idName="item_id" defaultText={itemId ? itemName : itemQ} defaultId={itemId || null} className="w-full" placeholder={bn ? "সব বই" : "All items"} />
          </Field>
  <Field label={bn ? `${partyWord} (নাম / মোবাইল)` : `${partyWord} (name / phone)`}>
            <SuggestInput kind={S ? "customer" : "supplier"} name="party" idName="party_id" defaultText={partyId ? partyName : partyQ} defaultId={partyId || null} className="w-full" placeholder={bn ? "সবাই" : "All"} />
          </Field>
  <Field label={bn ? "প্রকাশনী" : "Publisher"}>
            <SuggestInput kind="pub" name="pub" defaultText={pubQ} className="w-full" placeholder={bn ? "সব প্রকাশনী" : "All publishers"} />
          </Field>
  <Field label={bn ? "ইউজার (কে এন্ট্রি দিয়েছে)" : "User (entered by)"}>
            <SuggestInput kind="user" name="user" defaultText={userQ} className="w-full" placeholder={bn ? "সব ইউজার" : "All users"} />
          </Field>
          <button className="btn-primary col-span-2 h-10 justify-center text-center md:col-span-1 md:w-24">{bn ? "দেখুন" : "Show"}</button>
        </div>
        {partyId === 0 && <input type="hidden" name="party_id" value={0} />}
      </ReportHead>

      {(itemId > 0 || partyId !== null) && (
        <p className="no-print text-sm">
          <Link href={href({ item_id: "", party_id: "", item: "", party: "" })} className="text-brand hover:underline">
            ✕ {bn ? "নির্দিষ্ট বই/পার্টির ফিল্টার তুলে দিন" : "Clear item/party filter"}
          </Link>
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
                <th>{bn ? "বই" : "Item"}</th>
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
                  </td>
                  <td className="text-xs text-gray-600">{r.uname ?? "—"}</td>
                  <td className="text-right font-semibold tabular-nums">{prettyQty(r.qty)}</td>
                  <td className="text-right text-gray-600 tabular-nums">{Number(r.qty) ? fmt(Number(r.amount) / Number(r.qty)) : "—"}</td>
                  <td className="text-right tabular-nums">{fmtSigned(Number(r.amount))}</td>
                  {showProfit && <td className="text-right tabular-nums">{fmtSigned(Number(r.amount) - Number(r.cost))}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
                <td colSpan={5}>
                  {bn ? "মোট" : "Total"} {rows.length >= 2000 && <span className="text-xs font-normal text-amber-700">({bn ? "প্রথম ২০০০ সারি — তারিখ বা ফিল্টার ছোট করুন" : "first 2000 rows"})</span>}
                </td>
                <td className="text-right tabular-nums">{prettyQty(T.qty)}</td>
                <td className="text-right tabular-nums">{T.qty ? fmt(T.amount / T.qty) : ""}</td>
                <td className="text-right tabular-nums">{fmt(T.amount)}</td>
                {showProfit && <td className="text-right tabular-nums">{fmtSigned(T.amount - T.cost)}</td>}
              </tr>
            </tfoot>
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
              {rows.map((r, i) => {
                const profit = Number(r.amount) - Number(r.cost);
                const pct = Number(r.amount) ? (profit / Number(r.amount)) * 100 : 0;
                const drill: Partial<ReportSP> =
                  mode === "item"
                    ? { mode: "detail", item_id: String(r.key), item: "" }
                    : mode === "party"
                      ? { mode: "detail", party_id: String(r.key), party: "" }
                      : mode === "user"
                        ? { mode: "detail", user: Number(r.key) ? r.label : "" }
                        : mode === "publisher"
                        ? { mode: "item", pub: Number(r.key) ? r.label : "" }
                        : { mode: "detail", from: String(r.key), to: String(r.key) };
                return (
                  <tr key={String(r.key)}>
                    <td className="text-gray-400">{i + 1}</td>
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
                        </>
                      ) : (
                        r.label
                      )}
                    </td>
                    <td className="text-right tabular-nums">{r.n}</td>
                    <td className="text-right font-semibold tabular-nums">{prettyQty(r.qty)}</td>
                    {!S && <td className="text-right text-gray-600 tabular-nums">{Number(r.qty) ? fmt(Number(r.amount) / Number(r.qty)) : "—"}</td>}
                    <td className="text-right tabular-nums">{fmtSigned(Number(r.amount))}</td>
                    {showProfit && (
                      <>
                        <td className="text-right text-gray-600 tabular-nums">{fmtSigned(Number(r.cost))}</td>
                        <td className={`text-right font-medium tabular-nums ${profit < 0 ? "text-red-600" : "text-green-700"}`}>{fmtSigned(profit)}</td>
                        <td className="text-right text-gray-500 tabular-nums">{pct.toFixed(1)}</td>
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
            <tfoot>
              <tr className="font-bold [&_td]:border-t-2 [&_td]:px-3 [&_td]:py-2">
                <td colSpan={mode === "item" || mode === "party" || mode === "user" ? 4 : 3}>{bn ? "মোট" : "Total"}</td>
                <td className="text-right tabular-nums">{prettyQty(T.qty)}</td>
                {!S && <td className="text-right tabular-nums">{T.qty ? fmt(T.amount / T.qty) : ""}</td>}
                <td className="text-right tabular-nums">{fmt(T.amount)}</td>
                {showProfit && (
                  <>
                    <td className="text-right tabular-nums">{fmt(T.cost)}</td>
                    <td className="text-right tabular-nums">{fmtSigned(T.amount - T.cost)}</td>
                    <td className="text-right tabular-nums">{T.amount ? (((T.amount - T.cost) / T.amount) * 100).toFixed(1) : "0.0"}</td>
                  </>
                )}
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <p className="no-print text-xs text-gray-500">
        {bn
          ? `🔍 চাপলে ভেঙে দেখা যায় — বই → কোন কোন ইনভয়েসে, ${partyWord} → কী কী বই। যেমন: "বই" ঘরে বইয়ের নাম আর "${partyWord}" ঘরে নাম লিখে খুঁজলে ওই ${partyWord.toLowerCase()}কে ওই বই কত কপি ${S ? "বিক্রি" : "থেকে কেনা"} হয়েছে দেখাবে।`
          : "Net of returns. 🔍 drills down."}
        {S && (bn ? " ক্রয়মূল্য = বিক্রির সময়ের আইটেমের ক্রয়মূল্য।" : " Cost = purchase price at time of sale.")}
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
