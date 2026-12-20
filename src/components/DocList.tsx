import Link from "next/link";
import { attachReady } from "@/lib/attachments";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { PrintButton } from "@/components/PrintButton";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { docImages, saleImages, shortDocText } from "@/lib/share";
import { phoneList } from "@/lib/wa";

const PAGE = 50;
const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Row = {
  bills?: number;
  id: number;
  legacy_no: string | null;
  doc_date: string;
  tm: string;
  party: string | null;
  phone: string | null;
  ref: string | null;
  note: string | null;
  subtotal: string;
  discount: string;
  charge: string;
  total: string;
  paid: string;
  status: string;
  by: string | null;
  ship_name: string | null;
  ship_phone: string | null;
  ship_address: string | null;
};
export type DocListSP = { from?: string; to?: string; q?: string; page?: string; st?: string; void?: string };

/**
 * বিক্রয় / ক্রয় তালিকা
 * কলাম: নং, তারিখ, পার্টি, মোবাইল, বিবরণ, সাবটোটাল, অতিরিক্ত ছাড়, সার্ভিস চার্জ, মোট, পরিশোধ, বাকি
 */
export async function DocList({ kind, searchParams }: { kind: "sale" | "purchase"; searchParams: Promise<DocListSP> }) {
  const isSale = kind === "sale";
  const user = await requirePerm(isSale ? "sales.view" : "purchases.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : today.slice(0, 8) + "01";
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const st = sp.st === "due" || sp.st === "paid" || sp.st === "disc" ? sp.st : "all";
  const showVoid = sp.void === "1";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const base = isSale ? "/sales" : "/purchases";
  const prefix = isSale ? "S" : "P";

  const T = sql.raw(isSale ? "sales" : "purchases");
  const partyJoin = isSale ? sql.raw("left join customers p on p.id = d.customer_id") : sql.raw("left join suppliers p on p.id = d.supplier_id");
  const refCol = isSale ? sql.raw("null::text") : sql.raw("d.supplier_ref");
  const shipCols = isSale ? sql.raw("d.ship_name, d.ship_phone, d.ship_address") : sql.raw("null::text as ship_name, null::text as ship_phone, null::text as ship_address");

  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const idFromNo = Number(q.replace(new RegExp(`^${prefix}-0*`, "i"), ""));
  const qCond = !q
    ? sql`true`
    : sql`(p.name ilike ${like} or p.phone ilike ${like} or d.note ilike ${like} or d.legacy_no = ${q}
           ${isSale ? sql`or d.ship_name ilike ${like} or d.ship_phone ilike ${like}` : sql`or d.supplier_ref ilike ${like}`}
           ${Number.isInteger(idFromNo) && idFromNo > 0 && idFromNo < 1e9 ? sql`or d.id = ${idFromNo}` : sql``})`;
  const stCond =
    st === "due" ? sql`d.total - d.paid > 0.004` : st === "paid" ? sql`d.total - d.paid <= 0.004` : st === "disc" ? sql`d.discount > 0` : sql`true`;
  const where = sql`d.doc_date between ${from} and ${to} and ${qCond}`;

  const [res, sumRes] = await Promise.all([
    db.execute(sql`
      select d.id, d.legacy_no, d.doc_date::text as doc_date, to_char(d.created_at at time zone 'Asia/Dhaka', 'HH12:MI AM') as tm,
             p.name as party, p.phone, ${refCol} as ref, d.note,
             d.subtotal::text as subtotal, d.discount::text as discount, d.service_charge::text as charge,
             d.total::text as total, d.paid::text as paid, d.status, u.full_name as by, ${shipCols},
             ${!isSale && (await attachReady()) ? sql`(select count(*)::int from doc_attachments x where x.ref_type = 'purchase' and x.ref_id = d.id)` : sql`0`} as bills
      from ${T} d ${partyJoin} left join users u on u.id = d.created_by
      where ${where} and ${stCond} ${showVoid ? sql`` : sql`and d.status = 'posted'`}
      order by d.doc_date desc, d.id desc
      limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`
      select count(*)::int as n,
             coalesce(sum(d.subtotal), 0)::text as subtotal, coalesce(sum(d.discount), 0)::text as discount,
             count(*) filter (where d.discount > 0)::int as disc_n,
             coalesce(sum(d.service_charge), 0)::text as charge,
             coalesce(sum(d.total), 0)::text as total, coalesce(sum(d.paid), 0)::text as paid,
             count(*) filter (where d.total - d.paid > 0.004)::int as due_n
      from ${T} d ${partyJoin}
      where ${where} and d.status = 'posted'`),
  ]);
  const coRes = await db.execute(sql`select name, name_bn from companies where active order by id limit 1`);
  const coRow = coRes.rows[0] as { name: string; name_bn: string | null } | undefined;
  const company = coRow ? (bn && coRow.name_bn ? coRow.name_bn : coRow.name) : "";
  const rows = (res.rows as Row[]).map((r) => ({
    ...r,
    id: Number(r.id),
    sub: Number(r.subtotal),
    disc: Number(r.discount),
    chg: Number(r.charge),
    tot: Number(r.total),
    pd: Number(r.paid),
  }));
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const s = sumRes.rows[0] as { n: number; subtotal: string; discount: string; disc_n: number; charge: string; total: string; paid: string; due_n: number };
  const sum = { n: Number(s.n), sub: Number(s.subtotal), disc: Number(s.discount), discN: Number(s.disc_n), chg: Number(s.charge), tot: Number(s.total), pd: Number(s.paid), dueN: Number(s.due_n) };
  const discPct = sum.sub > 0 ? (sum.disc / sum.sub) * 100 : 0;
  const pageSum = list.filter((r) => r.status === "posted").reduce(
    (a, r) => ({ sub: a.sub + r.sub, disc: a.disc + r.disc, chg: a.chg + r.chg, tot: a.tot + r.tot, pd: a.pd + r.pd }),
    { sub: 0, disc: 0, chg: 0, tot: 0, pd: 0 },
  );

  const link = (o: Record<string, string>) => {
    const b: Record<string, string> = { from, to };
    if (q) b.q = q;
    if (st !== "all") b.st = st;
    if (showVoid) b.void = "1";
    const p = new URLSearchParams({ ...b, ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `${base}?${p}`;
  };
  const presets: [string, string, string][] = [
    [bn ? "আজ" : "Today", today, today],
    [bn ? "গতকাল" : "Yesterday", addDays(today, -1), addDays(today, -1)],
    [bn ? "৭ দিন" : "7 days", addDays(today, -6), today],
    [bn ? "৩০ দিন" : "30 days", addDays(today, -29), today],
    [bn ? "এই মাস" : "This month", today.slice(0, 8) + "01", today],
  ];
  const stChips: [string, string][] = [
    ["all", bn ? "সব" : "All"],
    ["due", isSale ? (bn ? "বাকি আছে" : "With due") : bn ? "দেনা আছে" : "With payable"],
    ["paid", bn ? "পরিশোধিত" : "Fully paid"],
    ["disc", bn ? "ছাড় দেওয়া" : "With discount"],
  ];
  const canCreate = user.perms.has(isSale ? "sales.create" : "purchases.create");
  const partyLabel = isSale ? (bn ? "কাস্টমার" : "Customer") : bn ? "সাপ্লায়ার" : "Supplier";
  const walkIn = isSale ? (bn ? "নগদ কাস্টমার" : "Walk-in") : "—";
  const color = isSale ? "#059669" : "#2563eb";

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full" style={{ background: color }} />
        <div>
          <h1 className="text-xl leading-tight font-bold">{isSale ? (bn ? "বিক্রয় তালিকা" : "Sales") : bn ? "ক্রয় তালিকা" : "Purchases"}</h1>
          <p className="text-xs text-gray-500">
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
          {canCreate && (
            <Link href={`${base}/new`} className="btn-primary" style={{ background: color, borderColor: color }}>
              ＋ {isSale ? (bn ? "নতুন বিক্রয়" : "New sale") : bn ? "নতুন ক্রয়" : "New purchase"}
            </Link>
          )}
        </div>
      </div>

      {/* ফিল্টার */}
      <form method="get" action={base} className="no-print card space-y-2 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.8fr_.9fr_.9fr_auto]">
          <div>
            <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
            <input
              name="q"
              defaultValue={q}
              className="input"
              placeholder={
                isSale
                  ? bn ? "ইনভয়েস নং, কাস্টমারের নাম, মোবাইল, বিবরণ…" : "Invoice no, customer, phone, description…"
                  : bn ? "ক্রয় নং, সাপ্লায়ার, মোবাইল, চালান নং, বিবরণ…" : "Purchase no, supplier, phone, ref, description…"
              }
            />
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
            {st !== "all" && <input type="hidden" name="st" value={st} />}
            {showVoid && <input type="hidden" name="void" value="1" />}
            <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
            {(q || st !== "all" || sp.from || sp.to) && (
              <Link href={base} className="btn-outline">
                {bn ? "রিসেট" : "Reset"}
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {presets.map(([l, f, t]) => (
            <Link
              key={l}
              href={link({ from: f, to: t, page: "" })}
              className={`rounded-full border px-2.5 py-0.5 ${from === f && to === t ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          <span className="mx-1 text-gray-300">|</span>
          {stChips.map(([k, l]) => (
            <Link
              key={k}
              href={link({ st: k === "all" ? "" : k, page: "" })}
              className={`rounded-full border px-2.5 py-0.5 ${st === k ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          <span className="ml-auto" />
          <Link href={link({ void: showVoid ? "" : "1", page: "" })} className={`rounded-full border px-2.5 py-0.5 ${showVoid ? "border-red-400 bg-red-50 text-red-700" : "border-gray-300 text-gray-500 hover:bg-gray-50"}`}>
            {showVoid ? "✓ " : ""}
            {bn ? "বাতিলগুলোও দেখাও" : "Show voided"}
          </Link>
        </div>
      </form>

      {/* সারসংক্ষেপ */}
      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        <Kpi k={isSale ? (bn ? "ইনভয়েস" : "Invoices") : bn ? "ক্রয়" : "Purchases"} v={String(sum.n)} sub={sum.dueN ? `${sum.dueN} ${isSale ? (bn ? "টিতে বাকি" : "with due") : bn ? "টিতে দেনা" : "with payable"}` : undefined} color="#64748b" />
        <Kpi k={isSale ? (bn ? "মোট বিক্রয়" : "Total sales") : bn ? "মোট ক্রয়" : "Total purchases"} v={`৳ ${fmt(sum.tot)}`} sub={`${bn ? "ছাড়ের আগে" : "Before discount"}: ৳ ${fmt(sum.sub)}`} color={color} big />
        <Link href={link({ st: st === "disc" ? "" : "disc", page: "" })} className="block">
          <Kpi
            k={isSale ? (bn ? "মোট অতিরিক্ত ছাড়" : "Total extra discount") : bn ? "সাপ্লায়ারের অতিরিক্ত ছাড়" : "Extra discount received"}
            v={`৳ ${fmt(sum.disc)}`}
            sub={`${sum.discN} ${bn ? "টিতে" : "bills"} · ${discPct.toFixed(1)}%${sum.chg > 0 ? ` · ${bn ? "সার্ভিস চার্জ" : "Charge"} ৳ ${fmt(sum.chg)}` : ""}`}
            color="#ea580c"
          />
        </Link>
        <Kpi k={isSale ? (bn ? "আদায়" : "Collected") : bn ? "পরিশোধ" : "Paid"} v={`৳ ${fmt(sum.pd)}`} color="#16a34a" />
        <Link href={link({ st: st === "due" ? "" : "due", page: "" })} className="block">
          <Kpi k={isSale ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable"} v={`৳ ${fmt(sum.tot - sum.pd)}`} color="#dc2626" red />
        </Link>
      </div>

      {/* তালিকা */}
      <div className="card overflow-x-auto p-0 print:border-0 print:shadow-none">
        <div className="hidden px-1 pb-2 print:block">
          <div className="text-[14pt] font-bold">{isSale ? (bn ? "বিক্রয় তালিকা" : "Sales list") : bn ? "ক্রয় তালিকা" : "Purchase list"}</div>
          <div className="text-[9pt] text-gray-600">
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
            {q ? ` · "${q}"` : ""}
          </div>
        </div>
        <table className="w-full min-w-[1100px] text-sm print:min-w-0 print:text-[8pt]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 print:border-y-2 print:border-gray-800 print:bg-white [&_th]:px-2.5 [&_th]:py-2.5">
              <th>{isSale ? (bn ? "ইনভয়েস" : "Invoice") : bn ? "ক্রয় নং" : "No"}</th>
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{partyLabel}</th>
              <th>{bn ? "মোবাইল" : "Mobile"}</th>
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "সাবটোটাল" : "Subtotal"}</th>
              <th className="text-right">{bn ? "অতিরিক্ত ছাড়" : "Extra disc."}</th>
              <th className="text-right">{bn ? "মোট" : "Total"}</th>
              <th className="text-right">{isSale ? (bn ? "আদায়" : "Paid") : bn ? "পরিশোধ" : "Paid"}</th>
              <th className="text-right">{isSale ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable"}</th>
              <th className="no-print text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-2.5 [&_td]:py-2">
            {list.length === 0 && (
              <tr>
                <td colSpan={11} className="py-12 text-center text-gray-500">
                  {isSale ? (bn ? "এই সময়ে কোনো বিক্রয় নেই" : "No sales in this period") : bn ? "এই সময়ে কোনো ক্রয় নেই" : "No purchases in this period"}
                </td>
              </tr>
            )}
            {list.map((r) => {
              const due = r.tot - r.pd;
              const voided = r.status !== "posted";
              const discPctRow = r.sub > 0 ? (r.disc / r.sub) * 100 : 0;
              return (
                <tr key={r.id} className={voided ? "bg-gray-50 text-gray-400" : "hover:bg-blue-50/40"}>
                  <td className="whitespace-nowrap">
                    <Link href={`${base}/${r.id}`} className={`font-mono font-semibold hover:underline ${voided ? "line-through" : "text-brand"}`}>
                      {docNo(prefix, r.id, r.legacy_no)}
                    </Link>
                    {voided && <div className="text-[10px] font-bold text-red-600">{bn ? "বাতিল" : "VOID"}</div>}
                    {r.ref && <div className="text-[11px] text-gray-500">{bn ? "চালান: " : "Ref: "}{r.ref}</div>}
                  </td>
                  <td className="whitespace-nowrap">
                    <div>{fmtDate(r.doc_date, lang)}</div>
                    <div className="text-[11px] text-gray-400">{r.tm}</div>
                  </td>
                  <td className="max-w-[200px]">
                    <div className="truncate font-medium">{r.party ?? <span className="text-gray-500">{walkIn}</span>}</div>
                    {(r.ship_name || r.ship_phone) && (
                      <div className="truncate text-[11px] text-teal-700" title={[r.ship_name, r.ship_phone, r.ship_address].filter(Boolean).join(", ")}>
                        🚚 {[r.ship_name, r.ship_phone].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-gray-600">
                    {r.phone ? (
                      <a href={`tel:${r.phone}`} className="hover:text-brand hover:underline">
                        {r.phone}
                      </a>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="max-w-[240px]">
                    <div className="line-clamp-2 text-gray-700" title={r.note ?? ""}>
                      {r.note || <span className="text-gray-300">—</span>}
                    </div>
                  </td>
                  <td className="text-right tabular-nums text-gray-600">{fmt(r.sub)}</td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {r.disc > 0 ? (
                      <span className="font-medium text-orange-600">
                        − {fmt(r.disc)}
                        <div className="text-[10px] font-normal text-gray-400">{discPctRow.toFixed(1)}%</div>
                      </span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                    {r.chg > 0 && <div className="text-[10px] text-gray-500">+ {bn ? "চার্জ" : "chg"} {fmt(r.chg)}</div>}
                  </td>
                  <td className={`text-right font-semibold tabular-nums ${voided ? "line-through" : ""}`}>{fmt(r.tot)}</td>
                  <td className="text-right tabular-nums">{fmt(r.pd)}</td>
                  <td className={`text-right tabular-nums ${due > 0.004 && !voided ? "font-semibold text-red-600" : "text-gray-400"}`}>{due > 0.004 ? fmt(due) : "—"}</td>
                  <td className="no-print text-center whitespace-nowrap">
                    <Link href={`${base}/${r.id}`} title={bn ? "দেখুন" : "View"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      👁
                    </Link>
                    {Number(r.bills) > 0 && (
                      <Link href={`${base}/${r.id}#bills`} title={bn ? `বিলের ছবি (${r.bills}টা)` : `Bill photos (${r.bills})`} className="relative inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        🧾
                        {Number(r.bills) > 1 && <span className="absolute -top-1 -right-1 rounded-full bg-amber-500 px-1 text-[10px] leading-4 font-bold text-white">{r.bills}</span>}
                      </Link>
                    )}
                    {!voided && (
                      <a href={`${isSale ? "/print/sale" : "/print/purchase"}/${r.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "রিসিট প্রিন্ট" : "Print receipt"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        🖨
                      </a>
                    )}
                    {!voided && isSale && (r.ship_name || r.ship_phone || r.ship_address) && (
                      <a href={`/print/sale/${r.id}?size=challan`} target="_blank" rel="noreferrer" title={bn ? "ডেলিভারি চালান" : "Delivery challan"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        🚚
                      </a>
                    )}
                    {!voided && (
                      <WhatsAppButton
                        variant="icon"
                        lang={lang}
                        fileName={docNo(prefix, r.id, r.legacy_no)}
                        images={isSale ? saleImages(r.id, lang, Boolean(r.ship_name || r.ship_phone || r.ship_address), false) : docImages("purchase", r.id, lang)}
                        text={shortDocText(
                          {
                            company,
                            title: isSale ? (bn ? "ইনভয়েস" : "Invoice") : bn ? "ক্রয়" : "Purchase",
                            no: docNo(prefix, r.id, r.legacy_no),
                            date: r.doc_date,
                            party: r.party,
                            total: r.tot,
                            paid: r.pd,
                            dueWord: isSale ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable",
                            ship: [r.ship_name, r.ship_phone, r.ship_address].filter(Boolean).join(", ") || null,
                          },
                          lang,
                        )}
                        phones={phoneList([
                          { label: partyLabel, phone: r.phone },
                          { label: bn ? "প্রাপক" : "Recipient", phone: r.ship_phone },
                        ])}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold print:border-gray-800 print:bg-white [&_td]:px-2.5 [&_td]:py-2.5">
                <td colSpan={5} className="text-right">
                  {hasNext || page > 1 ? (bn ? `এই পাতার মোট (${list.length}টি)` : `Page total (${list.length})`) : bn ? `মোট (${list.length}টি)` : `Total (${list.length})`}
                </td>
                <td className="text-right tabular-nums">{fmt(pageSum.sub)}</td>
                <td className="text-right tabular-nums text-orange-600">{pageSum.disc > 0 ? `− ${fmt(pageSum.disc)}` : "—"}</td>
                <td className="text-right tabular-nums">{fmt(pageSum.tot)}</td>
                <td className="text-right tabular-nums">{fmt(pageSum.pd)}</td>
                <td className="text-right tabular-nums text-red-600">{fmt(pageSum.tot - pageSum.pd)}</td>
                <td className="no-print" />
              </tr>
            </tfoot>
          )}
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
    </div>
  );
}

function Kpi({ k, v, sub, color, big, red }: { k: string; v: string; sub?: string; color: string; big?: boolean; red?: boolean }) {
  return (
    <div className="h-full rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className={`leading-tight font-bold tabular-nums ${big ? "text-xl" : "text-lg"} ${red ? "text-red-600" : ""}`} style={big ? { color } : undefined}>
        {v}
      </div>
      {sub && <div className="truncate text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
