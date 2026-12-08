import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { saleImages, shortDocText } from "@/lib/share";
import { phoneList } from "@/lib/wa";
import { PrintButton } from "@/components/PrintButton";
import { WhatsAppButton } from "@/components/WhatsAppButton";

export const metadata = { title: "Challans" };

const PAGE = 50;
const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

type Row = {
  id: number;
  legacy_no: string | null;
  doc_date: string;
  tm: string;
  customer: string | null;
  phone: string | null;
  address: string | null;
  ship_name: string | null;
  ship_phone: string | null;
  ship_address: string | null;
  ship_date: string | null;
  ship_note: string | null;
  wh: string;
  titles: number;
  qty: string;
  total: string;
  paid: string;
};

/**
 * চালান — প্রতিটা বিক্রয়ের ইনভয়েস, ডেলিভারি চালান ও ৮০ মিমি রিসিট এক জায়গায়।
 * ভিন্ন ঠিকানায় পাঠানো (🚚) বিক্রয় আলাদা করে দেখা ও প্রাপকের তথ্য বদলানো যায়।
 */
export default async function ChallansPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string; f?: string; page?: string }> }) {
  const user = await requirePerm("sales.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : addDays(today, -6);
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const f = sp.f === "ship" || sp.f === "pending" ? sp.f : "all";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const canEdit = user.perms.has("sales.create") || user.perms.has("sales.modify");

  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const idFromNo = Number(q.replace(/^S-0*/i, ""));
  const qCond = !q
    ? sql`true`
    : sql`(c.name ilike ${like} or c.phone ilike ${like} or s.ship_name ilike ${like} or s.ship_phone ilike ${like}
           or s.ship_address ilike ${like} or s.note ilike ${like} or s.legacy_no = ${q}
           ${Number.isInteger(idFromNo) && idFromNo > 0 && idFromNo < 1e9 ? sql`or s.id = ${idFromNo}` : sql``})`;
  const shipCond = sql`(s.ship_name is not null or s.ship_phone is not null or s.ship_address is not null)`;
  const fCond = f === "ship" ? shipCond : f === "pending" ? sql`${shipCond} and (s.ship_date is null or s.ship_date >= ${today})` : sql`true`;
  const where = sql`s.status = 'posted' and s.doc_date between ${from} and ${to} and ${qCond}`;

  const [res, sumRes, [co]] = await Promise.all([
    db.execute(sql`
      select s.id, s.legacy_no, s.doc_date::text as doc_date, to_char(s.created_at at time zone 'Asia/Dhaka', 'HH12:MI AM') as tm,
             c.name as customer, c.phone, c.address,
             s.ship_name, s.ship_phone, s.ship_address, s.ship_date::text as ship_date, s.ship_note, w.name as wh,
             (select count(*) from sale_lines l where l.sale_id = s.id)::int as titles,
             (select coalesce(sum(l.qty), 0) from sale_lines l where l.sale_id = s.id)::text as qty,
             s.total::text as total, s.paid::text as paid
      from sales s left join customers c on c.id = s.customer_id join warehouses w on w.id = s.warehouse_id
      where ${where} and ${fCond}
      order by s.doc_date desc, s.id desc
      limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`
      select count(*)::int as n,
             count(*) filter (where ${shipCond})::int as ship_n,
             count(*) filter (where ${shipCond} and (s.ship_date is null or s.ship_date >= ${today}))::int as pending_n,
             coalesce(sum((select coalesce(sum(l.qty), 0) from sale_lines l where l.sale_id = s.id)), 0)::text as qty,
             coalesce(sum(s.total), 0)::text as total
      from sales s left join customers c on c.id = s.customer_id
      where ${where}`),
    db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1),
  ]);
  const rows = res.rows as Row[];
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE).map((r) => ({ ...r, id: Number(r.id) }));
  const sm = sumRes.rows[0] as { n: number; ship_n: number; pending_n: number; qty: string; total: string };
  const company = co ? (bn && co.nameBn ? co.nameBn : co.name) : "";

  const link = (o: Record<string, string>) => {
    const b: Record<string, string> = { from, to };
    if (q) b.q = q;
    if (f !== "all") b.f = f;
    const p = new URLSearchParams({ ...b, ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/challans?${p}`;
  };
  const presets: [string, string, string][] = [
    [bn ? "আজ" : "Today", today, today],
    [bn ? "গতকাল" : "Yesterday", addDays(today, -1), addDays(today, -1)],
    [bn ? "৭ দিন" : "7 days", addDays(today, -6), today],
    [bn ? "৩০ দিন" : "30 days", addDays(today, -29), today],
    [bn ? "এই মাস" : "This month", today.slice(0, 8) + "01", today],
  ];
  const chips: [string, string][] = [
    ["all", bn ? "সব চালান" : "All"],
    ["ship", bn ? "🚚 ভিন্ন ঠিকানায়" : "🚚 Ship to other"],
    ["pending", bn ? "⏳ ডেলিভারি বাকি / আজ" : "⏳ Delivery pending"],
  ];
  const color = "#0d9488";
  const walkIn = bn ? "নগদ কাস্টমার" : "Walk-in";
  const pbtn = "inline-block rounded px-1.5 py-0.5 hover:bg-gray-100";

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full" style={{ background: color }} />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "চালান" : "Challans"}</h1>
          <p className="text-xs text-gray-500">
            {bn ? "ইনভয়েস · ডেলিভারি চালান · ৮০ মিমি রিসিট — " : "Invoice · delivery challan · 80mm receipt — "}
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "তালিকা প্রিন্ট" : "Print list"} />
          {user.perms.has("sales.create") && (
            <Link href="/sales/new" className="btn-primary" style={{ background: color, borderColor: color }}>
              ＋ {bn ? "নতুন বিক্রয়" : "New sale"}
            </Link>
          )}
        </div>
      </div>

      <form method="get" action="/challans" className="no-print card space-y-2 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.8fr_.9fr_.9fr_auto]">
          <div>
            <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
            <input name="q" defaultValue={q} className="input" placeholder={bn ? "ইনভয়েস নং, কাস্টমার, প্রাপকের নাম / মোবাইল / ঠিকানা…" : "Invoice no, customer, recipient name / phone / address…"} />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ থেকে" : "From"}</label>
            <input type="date" name="from" defaultValue={from} className="input" />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ পর্যন্ত" : "To"}</label>
            <input type="date" name="to" defaultValue={to} className="input" />
          </div>
          <div className="flex items-end gap-2">
            {f !== "all" && <input type="hidden" name="f" value={f} />}
            <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
            {(q || f !== "all" || sp.from || sp.to) && (
              <Link href="/challans" className="btn-outline">
                {bn ? "রিসেট" : "Reset"}
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {presets.map(([l, a, b]) => (
            <Link
              key={l}
              href={link({ from: a, to: b, page: "" })}
              className={`rounded-full border px-2.5 py-0.5 ${from === a && to === b ? "border-teal-600 bg-teal-50 text-teal-800" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          <span className="mx-1 text-gray-300">|</span>
          {chips.map(([k, l]) => (
            <Link
              key={k}
              href={link({ f: k === "all" ? "" : k, page: "" })}
              className={`rounded-full border px-2.5 py-0.5 ${f === k ? "border-teal-600 bg-teal-50 text-teal-800" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
        </div>
      </form>

      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-4">
        <Kpi k={bn ? "মোট চালান" : "Challans"} v={String(sm.n)} color="#64748b" />
        <Link href={link({ f: f === "ship" ? "" : "ship", page: "" })} className="block">
          <Kpi k={bn ? "🚚 ভিন্ন ঠিকানায়" : "🚚 Ship to other"} v={String(sm.ship_n)} sub={bn ? "ক্লিক করে শুধু এগুলো দেখুন" : "Click to filter"} color={color} big />
        </Link>
        <Link href={link({ f: f === "pending" ? "" : "pending", page: "" })} className="block">
          <Kpi k={bn ? "⏳ ডেলিভারি বাকি / আজ" : "⏳ Delivery pending"} v={String(sm.pending_n)} sub={bn ? "ডেলিভারি তারিখ আজ বা পরে / খালি" : "Delivery date today, later or blank"} color="#d97706" />
        </Link>
        <Kpi k={bn ? "মোট কপি · টাকা" : "Copies · amount"} v={fq(Number(sm.qty))} sub={`৳ ${fmt(Number(sm.total))}`} color="#2563eb" />
      </div>

      <div className="card overflow-x-auto p-0 print:border-0 print:shadow-none">
        <div className="hidden px-1 pb-2 print:block">
          <div className="text-[14pt] font-bold">{bn ? "চালান তালিকা" : "Challan list"}</div>
          <div className="text-[9pt] text-gray-600">
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
            {f === "ship" ? (bn ? " · ভিন্ন ঠিকানায়" : " · ship to other") : ""}
            {q ? ` · "${q}"` : ""}
          </div>
        </div>
        <table className="w-full min-w-[1050px] text-sm print:min-w-0 print:text-[8pt]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 print:border-y-2 print:border-gray-800 print:bg-white [&_th]:px-2.5 [&_th]:py-2.5">
              <th>{bn ? "চালান নং" : "Challan"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "বিল প্রাপক (কাস্টমার)" : "Bill to"}</th>
              <th>{bn ? "শিপিং / প্রাপক" : "Ship to"}</th>
              <th className="text-right">{bn ? "বই · কপি" : "Titles · qty"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
              <th className="no-print text-center">{bn ? "প্রিন্ট ও পাঠানো" : "Print & send"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-2.5 [&_td]:py-2">
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="py-12 text-center text-gray-500">
                  {bn ? "এই সময়ে কোনো চালান নেই" : "No challans in this period"}
                </td>
              </tr>
            )}
            {list.map((r) => {
              const no = docNo("S", r.id, r.legacy_no);
              const shipOn = Boolean(r.ship_name || r.ship_phone || r.ship_address);
              const shipLine = [r.ship_name, r.ship_phone, r.ship_address].filter(Boolean).join(", ");
              const tot = Number(r.total), pd = Number(r.paid);
              const late = shipOn && r.ship_date && r.ship_date < today;
              return (
                <tr key={r.id} className={shipOn ? "bg-teal-50/30 hover:bg-teal-50" : "hover:bg-blue-50/40"}>
                  <td className="whitespace-nowrap">
                    <Link href={`/sales/${r.id}`} className="font-mono font-semibold text-brand hover:underline">
                      {no}
                    </Link>
                    <div className="text-[11px] text-gray-400">{r.wh}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    <div>{fmtDate(r.doc_date, lang)}</div>
                    <div className="text-[11px] text-gray-400">{r.tm}</div>
                  </td>
                  <td className="max-w-[210px]">
                    <div className="truncate font-medium">{r.customer ?? <span className="text-gray-500">{walkIn}</span>}</div>
                    {r.phone && <div className="text-[12px] text-gray-500">{r.phone}</div>}
                  </td>
                  <td className="max-w-[300px]">
                    {shipOn ? (
                      <>
                        <div className="font-medium text-teal-900">
                          🚚 {r.ship_name}
                          {r.ship_phone && <span className="font-normal text-gray-600"> · {r.ship_phone}</span>}
                        </div>
                        {r.ship_address && <div className="line-clamp-2 text-[12px] text-gray-600">{r.ship_address}</div>}
                        {(r.ship_date || r.ship_note) && (
                          <div className={`text-[11px] ${late ? "text-gray-400" : "text-amber-700"}`}>
                            {r.ship_date ? `${bn ? "ডেলিভারি" : "Delivery"}: ${fmtDate(r.ship_date, lang)}` : ""}
                            {r.ship_date && r.ship_note ? " · " : ""}
                            {r.ship_note}
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="text-[12px] text-gray-400">{bn ? "— কাস্টমারের ঠিকানাতেই" : "— same as customer"}</span>
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {r.titles} · <b>{fq(Number(r.qty))}</b>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    <div className="font-semibold">{fmt(tot)}</div>
                    {tot - pd > 0.004 && <div className="text-[11px] text-red-600">{bn ? "বাকি" : "Due"} {fmt(tot - pd)}</div>}
                  </td>
                  <td className="no-print text-center whitespace-nowrap">
                    <a href={`/print/sale/${r.id}?size=a4`} target="_blank" rel="noreferrer" title={bn ? "ইনভয়েস (A4)" : "Invoice (A4)"} className={pbtn}>
                      📄
                    </a>
                    <a href={`/print/sale/${r.id}?size=challan`} target="_blank" rel="noreferrer" title={bn ? "ডেলিভারি চালান" : "Delivery challan"} className={`${pbtn} ${shipOn ? "bg-teal-100" : ""}`}>
                      🚚
                    </a>
                    <a href={`/print/sale/${r.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "রিসিট (৮০ মিমি)" : "Receipt (80mm)"} className={pbtn}>
                      🧾
                    </a>
                    <WhatsAppButton
                      variant="icon"
                      lang={lang}
                      fileName={no}
                      images={saleImages(r.id, lang, shipOn, false)}
                      text={shortDocText(
                        { company, title: bn ? "ইনভয়েস" : "Invoice", no, date: r.doc_date, party: r.customer, total: tot, paid: pd, dueWord: bn ? "বাকি" : "Due", ship: shipOn ? shipLine : null },
                        lang,
                      )}
                      phones={phoneList([
                        { label: bn ? "কাস্টমার" : "Customer", phone: r.phone },
                        { label: bn ? "প্রাপক" : "Recipient", phone: r.ship_phone },
                      ])}
                    />
                    {canEdit && (
                      <Link href={`/challans/${r.id}`} title={bn ? "প্রাপক / প্রেরক বদলান" : "Edit shipping"} className={pbtn}>
                        ✏️
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="no-print flex items-center justify-between">
        {page > 1 ? (
          <Link className="btn-outline" href={link({ page: String(page - 1) })}>
            ← {bn ? "আগের" : "Previous"}
          </Link>
        ) : (
          <span />
        )}
        {(hasNext || page > 1) && <span className="text-xs text-gray-500">{bn ? `পাতা ${page}` : `Page ${page}`}</span>}
        {hasNext ? (
          <Link className="btn-outline" href={link({ page: String(page + 1) })}>
            {bn ? "পরের" : "Next"} →
          </Link>
        ) : (
          <span />
        )}
      </div>
      <p className="no-print text-xs text-gray-500">
        {bn
          ? "📄 ইনভয়েস (দামসহ) · 🚚 ডেলিভারি চালান (দাম ছাড়া, প্রেরক ও প্রাপকসহ) · 🧾 ৮০ মিমি রিসিট · সবুজ আইকন = WhatsApp · ✏️ = প্রাপক/প্রেরক বদলান (হিসাবে প্রভাব নেই)"
          : "📄 Invoice · 🚚 Delivery challan · 🧾 80mm receipt · green = WhatsApp · ✏️ edit shipping (no accounting effect)"}
      </p>
    </div>
  );
}

function Kpi({ k, v, sub, color, big }: { k: string; v: string; sub?: string; color: string; big?: boolean }) {
  return (
    <div className="h-full rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className={`leading-tight font-bold tabular-nums ${big ? "text-xl" : "text-lg"}`} style={big ? { color } : undefined}>
        {v}
      </div>
      {sub && <div className="truncate text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
