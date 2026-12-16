import { CostAlert } from "@/components/CostAlert";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { refLink } from "@/lib/accounting";
import { docNo, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { TxnTable, type TxnRow } from "./TxnTable";

export const metadata = { title: "Transactions" };

/** লেনদেনের ধরন — চিপ, ব্যাজের রং ও আইকন */
const TXN_TYPES: { key: string; en: string; bn: string; tone: string; icon: string }[] = [
  { key: "sale", en: "Sale", bn: "বিক্রয়", tone: "bg-[#e8f1fe] text-[#1a6fd8]", icon: "M4 4h16v16H4zM8 9h8M8 13h8M8 17h5" },
  { key: "sale_return", en: "Sale Return", bn: "বিক্রয় ফেরত", tone: "bg-[#fdf0e7] text-[#b4561b]", icon: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" },
  { key: "purchase", en: "Purchase", bn: "ক্রয়", tone: "bg-[#f1ecfe] text-[#6741d9]", icon: "M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0" },
  { key: "purchase_return", en: "Purchase Return", bn: "ক্রয় ফেরত", tone: "bg-[#fdf0e7] text-[#b4561b]", icon: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" },
  { key: "production", en: "Production", bn: "প্রোডাকশন", tone: "bg-[#fff1e6] text-[#b83c00]", icon: "M3 21V9l6 4V9l6 4V4h6v17zM7 17h2M12 17h2M17 17h1" },
  { key: "receive", en: "Receive", bn: "আদায়", tone: "bg-[#e7f6ec] text-[#0f6b25]", icon: "M12 3v12M7 10l5 5 5-5M4 21h16" },
  { key: "payment", en: "Payment", bn: "পরিশোধ", tone: "bg-[#fdecec] text-[#a52121]", icon: "M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6" },
  { key: "expense", en: "Expense", bn: "খরচ", tone: "bg-[#fdecec] text-[#a52121]", icon: "M3 7h18v12H3zM3 7l2-3h14l2 3" },
  { key: "income", en: "Income", bn: "অন্যান্য আয়", tone: "bg-[#e7f6ec] text-[#0f6b25]", icon: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6" },
  { key: "transfer", en: "Transfer", bn: "ট্রান্সফার", tone: "bg-[#eceef1] text-[#4a5562]", icon: "M4 8h14l-4-4M20 16H6l4 4" },
  { key: "loan", en: "Loan", bn: "ঋণ", tone: "bg-[#fff4dc] text-[#7a4e00]", icon: "M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z" },
  { key: "collect_discount", en: "Collection discount", bn: "আদায়ে ছাড়", tone: "bg-[#fdf2f8] text-[#be185d]", icon: "M19 5 5 19M7 7h.01M17 17h.01" },
  { key: "commission", en: "Supplier commission", bn: "সাপ্লায়ার কমিশন", tone: "bg-[#e6f4f1] text-[#0f766e]", icon: "M19 5 5 19M7 7h.01M17 17h.01" },
  { key: "refund", en: "Refund", bn: "রিফান্ড", tone: "bg-[#e6f7f7] text-[#0b7285]", icon: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" },
  { key: "writeoff", en: "Write-off", bn: "রাইট-অফ", tone: "bg-[#eceef1] text-[#4a5562]", icon: "M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" },
  { key: "adjust", en: "Stock adjust", bn: "স্টক সমন্বয়", tone: "bg-[#eceef1] text-[#4a5562]", icon: "M12 3v18M5 8l7-5 7 5M3 14l4-6 4 6a4 4 0 0 1-8 0M13 14l4-6 4 6a4 4 0 0 1-8 0" },
  { key: "journal", en: "Journal", bn: "জার্নাল", tone: "bg-[#eef0ff] text-[#4f46e5]", icon: "M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2zM9 8h6M9 12h6M9 16h4" },
  { key: "opening", en: "Opening", bn: "প্রারম্ভিক", tone: "bg-[#eef0ff] text-[#4f46e5]", icon: "M12 2v20M2 12h20" },
];

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

const TKEY = sql.raw(`case
  when e.ref_type = 'voucher' then case when v.kind like 'loan%' then 'loan' when v.kind like 'refund%' then 'refund' else v.kind end
  when e.ref_type = 'manual' then 'journal'
  when e.ref_type like 'opening%' then 'opening'
  when e.ref_type like 'production%' then 'production'
  else e.ref_type end`);

const BASE = sql.raw(`
  from journal_entries e
  left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
  left join sales s on e.ref_type = 'sale' and s.id = e.ref_id
  left join sale_returns sr on e.ref_type = 'sale_return' and sr.id = e.ref_id
  left join sales s2 on s2.id = sr.sale_id
  left join purchases p on e.ref_type = 'purchase' and p.id = e.ref_id
  left join purchase_returns pr on e.ref_type = 'purchase_return' and pr.id = e.ref_id
  left join purchases p2 on p2.id = pr.purchase_id
  left join manual_journals mj on e.ref_type = 'manual' and mj.id = e.ref_id
  left join accounts ca on ca.id = v.counter_account_id
  left join customers c on c.id = case
      when e.ref_type = 'sale' then s.customer_id
      when e.ref_type = 'sale_return' then s2.customer_id
      when e.ref_type = 'voucher' and v.party_type = 'customer' then v.party_id
      when e.ref_type = 'opening_customer' then e.ref_id end
  left join suppliers su on su.id = case
      when e.ref_type = 'purchase' then p.supplier_id
      when e.ref_type = 'purchase_return' then p2.supplier_id
      when e.ref_type = 'voucher' and v.party_type = 'supplier' then v.party_id
      when e.ref_type = 'production_cost' then (select l.party_id from journal_lines l where l.entry_id = e.id and l.party_type = 'supplier' limit 1)
      when e.ref_type = 'opening_supplier' then e.ref_id end`);

export default async function Transactions({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; type?: string; ok?: string; err?: string }> }) {
  const user = await requirePerm("transactions.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : addDays(today, -29);
  const to = isDate(sp.to) ? sp.to : today;
  const type = TXN_TYPES.some((t) => t.key === sp.type) ? sp.type! : "all";
  const can = (p: string) => user.perms.has(p);
  const manage = can("transactions.manage");
  const EDIT: Record<string, (id: number) => string> = {
    sale: (id) => `/sales/${id}/edit`,
    purchase: (id) => `/purchases/${id}/edit`,
    voucher: (id) => `/vouchers/${id}/edit`,
    manual: (id) => `/journals/${id}/edit`,
  };
  const DELETABLE = new Set(["sale", "purchase", "sale_return", "purchase_return", "adjust", "voucher", "manual"]);

  const monthStart = today.slice(0, 8) + "01";
  const lastMonthEnd = addDays(monthStart, -1);
  const QUICK = [
    { en: "Today", bn: "আজ", from: today, to: today },
    { en: "Last 7 days", bn: "শেষ ৭ দিন", from: addDays(today, -6), to: today },
    { en: "Last 30 days", bn: "শেষ ৩০ দিন", from: addDays(today, -29), to: today },
    { en: "This month", bn: "এই মাস", from: monthStart, to: today },
    { en: "Last month", bn: "গত মাস", from: lastMonthEnd.slice(0, 8) + "01", to: lastMonthEnd },
    { en: "This year", bn: "এই বছর", from: today.slice(0, 5) + "01-01", to: today },
  ];

  const [listRes, countRes, cashRes] = await Promise.all([
    db.execute(sql`
      select * from (
        select e.id, e.doc_date::text as d, e.ref_type, e.ref_id, e.memo, ${TKEY} as tkey,
               coalesce(s.total, sr.total, p.total, pr.total, v.amount,
                 (select sum(l.debit) filter (where not (e.ref_type = 'production_cost' and l.party_type is not null)) from journal_lines l where l.entry_id = e.id), 0)::float as amt,
               v.kind, v.note as vnote, s.legacy_no, sr.sale_id, pr.purchase_id, mj.memo as jmemo,
               coalesce(c.name, su.name) as party, coalesce(c.phone, su.phone) as phone, c.address,
               coalesce(ca.name_bn, ca.name) as counter
        ${BASE}
        where e.doc_date between ${from} and ${to}
      ) x
      ${type === "all" ? sql`` : sql`where x.tkey = ${type}`}
      order by x.d desc, x.id desc
      limit 3000`),
    db.execute(sql`select ${TKEY} as tkey, count(*)::int as n,
        sum(coalesce(s.total, sr.total, p.total, pr.total, v.amount, (select sum(l.debit) filter (where not (e.ref_type = 'production_cost' and l.party_type is not null)) from journal_lines l where l.entry_id = e.id), 0))::float as amt
      ${BASE} where e.doc_date between ${from} and ${to} group by 1`),
    // নগদ/ব্যাংকে টাকা আসা-যাওয়া (একই হিসাবের মধ্যে ট্রান্সফার বাদে)
    db.execute(sql`
      select coalesce(sum(greatest(net, 0)), 0)::float as cin, coalesce(sum(greatest(-net, 0)), 0)::float as cout
      from (select e.id, sum(l.debit - l.credit) as net
            from journal_lines l join accounts a on a.id = l.account_id and a.is_cash join journal_entries e on e.id = l.entry_id
            where e.doc_date between ${from} and ${to} group by e.id) t`),
  ]);

  const counts = new Map((countRes.rows as { tkey: string; n: number }[]).map((r) => [r.tkey, Number(r.n)]));
  const sums = new Map((countRes.rows as { tkey: string; amt: number }[]).map((r) => [r.tkey, Number(r.amt)]));
  const cash = cashRes.rows[0] as { cin: number; cout: number };
  const sum = (k: string) => sums.get(k) ?? 0;
  const totalCount = [...counts.values()].reduce((a, b) => a + b, 0);

  type Raw = {
    id: number; d: string; ref_type: string; ref_id: number; memo: string | null; tkey: string; amt: number; kind: string | null; vnote: string | null;
    legacy_no: string | null; sale_id: number | null; purchase_id: number | null; jmemo: string | null; party: string | null; phone: string | null; address: string | null; counter: string | null;
  };
  const viewPerm: Record<string, string> = {
    sale: "sales.view", sale_return: "sales.view", purchase: "purchases.view", purchase_return: "purchases.view",
    production: "production.view", adjust: "inventory.adjust", journal: "journals.manage", opening: "",
  };
  const rows: TxnRow[] = (listRes.rows as Raw[]).map((r) => {
    const link = refLink(r.ref_type, Number(r.ref_id), { saleId: r.sale_id, purchaseId: r.purchase_id, kind: r.kind });
    const ref = r.ref_type === "sale" ? docNo("S", Number(r.ref_id), r.legacy_no) : r.ref_type.startsWith("opening") ? (bn ? "প্রারম্ভিক" : "Opening") : link.no;
    const desc =
      r.ref_type === "sale"
        ? [r.party ?? (bn ? "নগদ কাস্টমার" : "Walk-in customer"), r.phone, r.address].filter(Boolean).join(", ")
        : r.ref_type === "manual"
          ? (r.jmemo ?? r.memo ?? "")
          : r.ref_type === "voucher"
            ? [r.party ?? r.counter, r.vnote].filter(Boolean).join(" — ")
            : r.ref_type.startsWith("production")
              ? [r.party, r.memo].filter(Boolean).join(" — ")
            : r.party
              ? [r.party, r.phone].filter(Boolean).join(", ")
              : (r.memo ?? "");
    const perm = viewPerm[r.tkey] ?? "vouchers.view";
    return {
      id: Number(r.id),
      date: r.d,
      type: r.tkey,
      ref,
      desc,
      amount: Number(r.amt),
      href: link.href !== "#" && perm && can(perm) ? link.href : null,
      // এডিট/মুছে ফেলা শুধু "লেনদেন — এডিট / মুছে ফেলা" অনুমতি থাকলে (অ্যাডমিন); কর্মচারী শুধু দেখবে
      editHref: manage ? (EDIT[r.ref_type]?.(Number(r.ref_id)) ?? null) : null,
      refType: r.ref_type,
      refId: Number(r.ref_id),
      canDelete: manage && DELETABLE.has(r.ref_type),
    };
  });

  const qs = (o: { from?: string; to?: string; type?: string }) => {
    const p = new URLSearchParams({ from: o.from ?? from, to: o.to ?? to });
    const t = o.type ?? type;
    if (t !== "all") p.set("type", t);
    return `/transactions?${p}`;
  };
  const chipOn = "border-[#4f46e5] bg-[#4f46e5] text-white shadow-[0_2px_6px_rgba(79,70,229,.35)]";
  const chipOff = "border-[#e5e7eb] bg-white text-[#374151] hover:border-[#c7c9f9] hover:bg-[#f5f5ff]";
  const box = "rounded-2xl border border-[#eceef2] bg-white shadow-[0_1px_3px_rgba(16,24,40,.05)]";

  return (
    <div className="space-y-3">
      <CostAlert />
      {/* হেডার + তারিখ (এক কার্ডে, ঘন করে) */}
      <div className={`${box} space-y-2.5 border-t-[3px] border-t-[#4f46e5] px-4 py-3 print:hidden`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="flex items-center gap-1.5 text-[1.1rem] font-bold text-[#111827]">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]">
              <path d="M7 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 7h6M9 11h6M9 15h4M3 7h3M3 11h3M3 15h3" />
            </svg>
            {bn ? "লেনদেন (General Journal)" : "General Journal"}
          </h1>
          <span className="hidden text-[.78rem] text-[#9ca3af] md:inline">{bn ? "সব জার্নাল ও লেজার এন্ট্রি" : "Every journal & ledger entry"}</span>
          {(sp.ok === "deleted" || sp.err) && (
            <span className={`rounded-md px-2 py-0.5 text-[.75rem] ${sp.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
              {sp.ok
                ? bn
                  ? "✓ মুছে ফেলা হয়েছে — হিসাব ও স্টক থেকে উঠে গেছে"
                  : "✓ Deleted — removed from accounts and stock"
                : sp.err === "returns"
                  ? bn
                    ? "এই ইনভয়েসে ফেরত আছে — আগে ফেরতটা মুছুন"
                    : "This document has returns — delete the return first"
                  : bn
                    ? "মুছে ফেলা যায়নি (আগেই মুছে গেছে বা অনুমতি নেই)"
                    : "Could not delete (already gone or not allowed)"}
            </span>
          )}
          {can("journals.manage") && (
            <Link href="/journals/new" className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#4f46e5] px-3 py-1.5 text-[.85rem] font-semibold text-white hover:bg-[#4338ca]">
              <span className="leading-none">+</span> {bn ? "নতুন জার্নাল এন্ট্রি" : "New Journal Entry"}
            </Link>
          )}
        </div>
        <form action="/transactions" className="flex flex-wrap items-center gap-1.5">
          {type !== "all" && <input type="hidden" name="type" value={type} />}
          {QUICK.map((q) => (
            <Link key={q.en} href={qs({ from: q.from, to: q.to })} className={`rounded-full border px-2.5 py-1 text-[.75rem] font-medium whitespace-nowrap ${q.from === from && q.to === to ? chipOn : chipOff}`}>
              {bn ? q.bn : q.en}
            </Link>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-[#e5e7eb] sm:inline-block" />
          <input type="date" name="from" defaultValue={from} aria-label={bn ? "শুরুর তারিখ" : "Start date"} className="rounded-md border border-[#d1d5db] px-2 py-1 text-[.85rem] focus:border-[#4f46e5] focus:outline-none" />
          <span className="text-[.8rem] text-[#9ca3af]">—</span>
          <input type="date" name="to" defaultValue={to} aria-label={bn ? "শেষ তারিখ" : "End date"} className="rounded-md border border-[#d1d5db] px-2 py-1 text-[.85rem] focus:border-[#4f46e5] focus:outline-none" />
          <button className="inline-flex items-center gap-1 rounded-md bg-[#4f46e5] px-3 py-1 text-[.85rem] font-semibold text-white hover:bg-[#4338ca]">
            <svg viewBox="0 0 24 24" className="h-[1em] w-[1em] fill-none stroke-current [stroke-linecap:round] [stroke-width:2]">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            {bn ? "খুঁজুন" : "Search"}
          </button>
        </form>
      </div>

      {/* সারাংশ */}
      {(() => {
        const BN = "০১২৩৪৫৬৭৮৯";
        const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
        const tk = (v: number) => "৳ " + dig(Math.round(v).toLocaleString("en-IN"));
        const netSale = sum("sale") - sum("sale_return");
        const netBuy = sum("purchase") - sum("purchase_return");
        const netCash = Number(cash.cin) - Number(cash.cout);
        const kpis = [
          { k: "sale", label: bn ? "নিট বিক্রয়" : "Net sales", v: netSale, sub: `${bn ? "বিক্রয়" : "Sales"} ${tk(sum("sale"))} − ${bn ? "ফেরত" : "returns"} ${tk(sum("sale_return"))}`, tone: "text-[#1a6fd8]", bar: "bg-[#1a6fd8]" },
          { k: "purchase", label: bn ? "নিট ক্রয়" : "Net purchases", v: netBuy, sub: `${bn ? "ক্রয়" : "Purchases"} ${tk(sum("purchase"))} − ${bn ? "ফেরত" : "returns"} ${tk(sum("purchase_return"))}`, tone: "text-[#6741d9]", bar: "bg-[#6741d9]" },
          { k: "expense", label: bn ? "খরচ" : "Expenses", v: sum("expense"), sub: `${dig(String(counts.get("expense") ?? 0))} ${bn ? "টি ভাউচার" : "vouchers"}`, tone: "text-[#a52121]", bar: "bg-[#a52121]" },
          {
            k: "",
            label: bn ? "নগদ ও ব্যাংকে নিট" : "Net cash flow",
            v: netCash,
            sub: `${bn ? "এলো" : "In"} ${tk(Number(cash.cin))} · ${bn ? "গেল" : "Out"} ${tk(Number(cash.cout))}`,
            tone: netCash >= 0 ? "text-[#0f6b25]" : "text-[#a52121]",
            bar: netCash >= 0 ? "bg-[#0f6b25]" : "bg-[#a52121]",
          },
        ];
        const tiles = TXN_TYPES.filter((t) => counts.get(t.key));
        return (
          <div className="space-y-2 print:hidden">
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              {kpis.map((c) => {
                const body = (
                  <>
                    <span className={`absolute inset-y-0 left-0 w-[3px] ${c.bar}`} />
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[.72rem] font-semibold text-[#6b7280]">{c.label}</span>
                      <span className={`text-[1.05rem] font-bold tabular-nums ${c.tone}`}>
                        {c.v < 0 ? "−" : ""}
                        {tk(Math.abs(c.v))}
                      </span>
                    </div>
                    <div className="truncate text-[.7rem] text-[#9ca3af]" title={c.sub}>{c.sub}</div>
                  </>
                );
                const cls = "relative block overflow-hidden rounded-lg border border-[#eceef2] bg-white py-1.5 pr-3 pl-4";
                return c.k ? (
                  <Link key={c.label} href={qs({ type: c.k })} className={`${cls} hover:border-[#c7c9f9]`}>
                    {body}
                  </Link>
                ) : (
                  <div key={c.label} className={cls}>
                    {body}
                  </div>
                );
              })}
            </div>
            {tiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <Link
                  href={qs({ type: "all" })}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[.75rem] font-semibold ${type === "all" ? "border-[#4f46e5] bg-[#4f46e5] text-white" : "border-[#eceef2] bg-white text-[#374151] hover:border-[#c7c9f9]"}`}
                >
                  {bn ? "সব ধরন" : "All types"} <span className="opacity-70">{dig(String(totalCount))}</span>
                </Link>
                {tiles.map((t) => (
                  <Link
                    key={t.key}
                    href={qs({ type: type === t.key ? "all" : t.key })}
                    title={`${bn ? t.bn : t.en}: ${dig(String(counts.get(t.key) ?? 0))} ${bn ? "টি" : "entries"}`}
                    className={`inline-flex items-center gap-1.5 rounded-md border bg-white px-2 py-1 text-[.75rem] ${type === t.key ? "border-[#4f46e5] ring-1 ring-[#4f46e5]/30" : "border-[#eceef2] hover:border-[#c7c9f9]"}`}
                  >
                    <span className={`inline-flex h-5 w-5 items-center justify-center rounded ${t.tone}`}>
                      <svg viewBox="0 0 24 24" className="h-3 w-3 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                        <path d={t.icon} />
                      </svg>
                    </span>
                    <span className="text-[#6b7280]">
                      {bn ? t.bn : t.en} <span className="text-[#9ca3af]">{dig(String(counts.get(t.key) ?? 0))}</span>
                    </span>
                    <b className="text-[#111827] tabular-nums">{tk(sum(t.key))}</b>
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ধরন + তালিকা */}
      <div className={`${box} px-4 py-3`}>
        <TxnTable
          rows={rows}
          lang={lang}
          types={Object.fromEntries(TXN_TYPES.map((t) => [t.key, { label: bn ? t.bn : t.en, tone: t.tone, icon: t.icon }]))}
          title={`${bn ? "লেনদেন" : "Transactions"} ${from} — ${to}`}
          capped={rows.length >= 3000}
          back={qs({})}
          manage={manage}
        />
      </div>
    </div>
  );
}
