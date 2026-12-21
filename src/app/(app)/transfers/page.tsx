import { WhatsAppButton } from "@/components/WhatsAppButton";
import { companyName, docImages, shortText } from "@/lib/share";
import { waQty } from "@/lib/wa";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Warehouse transfers" };

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

type Row = {
  id: number;
  doc_date: string;
  created_at: string;
  note: string | null;
  from_id: number;
  to_id: number;
  from_name: string;
  to_name: string;
  by: string | null;
  titles: number;
  qty: string;
  dmg: string;
  mrp: string;
  cost: string;
  status: string;
  received_date: string | null;
  rqty: string | null;
};

/**
 * ওয়্যারহাউস ট্রান্সফার তালিকা
 *  ?q= নং/বিবরণ/বইয়ের নাম/ওয়্যারহাউস · ?from=&to= তারিখ · ?wh= ওয়্যারহাউস · ?dir=out|in (ওয়্যারহাউসের দিক থেকে)
 */
export default async function Transfers({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; wh?: string; dir?: string; st?: string; ok?: string }>;
}) {
  const user = await requirePerm("transfers.manage");
  const { lang } = await getT();
  const bn = lang === "bn";
  const company = await companyName(lang);
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : addDays(today, -29);
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const myWh = await allowedWarehouses(user);
  const wh = myWh.some((w) => w.id === Number(sp.wh)) ? Number(sp.wh) : 0;
  const dir = wh && (sp.dir === "out" || sp.dir === "in") ? sp.dir : "all";
  const st = sp.st === "pending" || sp.st === "received" || sp.st === "cancelled" ? sp.st : "all";

  // সুপার-অ্যাডমিন সব দেখবে; অন্যরা যেসব ওয়্যারহাউসে অ্যাসাইন — সেগুলোর পাঠানো/আসা ট্রান্সফার
  const ids = myWh.map((w) => w.id);
  const scope = user.isSuperadmin
    ? sql`true`
    : ids.length
      ? sql`(t.from_warehouse_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) or t.to_warehouse_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}))`
      : sql`false`;
  const whCond =
    !wh ? sql`true` : dir === "out" ? sql`t.from_warehouse_id = ${wh}` : dir === "in" ? sql`t.to_warehouse_id = ${wh}` : sql`(t.from_warehouse_id = ${wh} or t.to_warehouse_id = ${wh})`;
  // "পথে আছে" দেখালে তারিখের সীমা ছাড়াই সব পুরনো পেন্ডিং
  const dateCond = st === "pending" ? sql`true` : sql`t.doc_date between ${from} and ${to}`;
  const stCond = st === "all" ? sql`true` : sql`t.status = ${st}`;
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const digits = q.replace(/\D/g, "");
  const qCond = !q
    ? sql`true`
    : sql`(t.note ilike ${like} or fw.name ilike ${like} or tw.name ilike ${like}
           ${digits ? sql`or t.id = ${Number(digits)}` : sql``}
           or exists (select 1 from transfer_lines l join items i on i.id = l.item_id
                      where l.transfer_id = t.id and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q})))`;

  const res = await db.execute(sql`
    select t.id, t.doc_date::text as doc_date, t.status, t.received_date::text as received_date, to_char(t.created_at at time zone 'Asia/Dhaka', 'HH12:MI AM') as created_at, t.note,
           t.from_warehouse_id as from_id, t.to_warehouse_id as to_id, fw.name as from_name, tw.name as to_name, u.full_name as by,
           coalesce(a.titles, 0)::int as titles, coalesce(a.qty, 0)::text as qty, coalesce(a.dmg, 0)::text as dmg,
           coalesce(a.mrp, 0)::text as mrp, coalesce(a.cost, 0)::text as cost, a.rqty::text as rqty
    from transfers t
    join warehouses fw on fw.id = t.from_warehouse_id
    join warehouses tw on tw.id = t.to_warehouse_id
    left join users u on u.id = t.created_by
    left join lateral (
      select count(distinct l.item_id) as titles, sum(l.qty) as qty,
             sum(case when l.condition = 'damaged' then l.qty else 0 end) as dmg,
             sum(l.qty * l.sale_price) as mrp, sum(l.qty * l.unit_cost) as cost, sum(l.received_qty) as rqty
      from transfer_lines l where l.transfer_id = t.id) a on true
    where ${dateCond} and ${stCond} and ${scope} and ${whCond} and ${qCond}
    order by t.doc_date desc, t.id desc
    limit 1000`);
  const rows = (res.rows as Row[]).map((r) => ({ ...r, id: Number(r.id), q: Number(r.qty), d: Number(r.dmg), m: Number(r.mrp), c: Number(r.cost) }));

  // সব পথে থাকা (তারিখ নির্বিশেষে) — কার্ডের জন্য
  const pend = await db.execute(sql`
    select count(*)::int as n, coalesce(sum(l.qty), 0)::text as q
    from transfers t join transfer_lines l on l.transfer_id = t.id
    where t.status = 'pending' and ${scope} and ${whCond}`);
  const pendN = await db.execute(sql`select count(*)::int as n from transfers t where t.status = 'pending' and ${scope} and ${whCond}`);
  const pending = { n: Number((pendN.rows[0] as { n: number }).n), q: Number((pend.rows[0] as { q: string }).q) };
  const tot = rows.filter((r) => r.status !== "cancelled").reduce((a, r) => ({ qty: a.qty + r.q, dmg: a.dmg + r.d, mrp: a.mrp + r.m, cost: a.cost + r.c }), { qty: 0, dmg: 0, mrp: 0, cost: 0 });
  // ওয়্যারহাউস বাছাই থাকলে: কত গেল / কত এল
  const outQty = wh ? rows.filter((r) => r.from_id === wh).reduce((a, r) => a + r.q, 0) : 0;
  const inQty = wh ? rows.filter((r) => r.to_id === wh).reduce((a, r) => a + r.q, 0) : 0;

  const link = (o: Record<string, string>) => {
    const p = new URLSearchParams({ from, to, ...(q ? { q } : {}), ...(wh ? { wh: String(wh) } : {}), ...(dir !== "all" ? { dir } : {}), ...(st !== "all" ? { st } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/transfers?${p}`;
  };
  const whName = myWh.find((w) => w.id === wh)?.name;
  const presets: [string, string, string][] = [
    [bn ? "আজ" : "Today", today, today],
    [bn ? "৭ দিন" : "7 days", addDays(today, -6), today],
    [bn ? "৩০ দিন" : "30 days", addDays(today, -29), today],
    [bn ? "এই মাস" : "This month", today.slice(0, 8) + "01", today],
  ];

  return (
    <div className="space-y-3">
      {sp.ok === "deleted" && <p className="no-print rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">✓ {bn ? "ট্রান্সফার মুছে ফেলা হয়েছে, স্টক আগের অবস্থায় ফিরেছে।" : "Transfer deleted — stock restored."}</p>}
      {/* শিরোনাম */}
      <div className="no-print flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold">{bn ? "ওয়্যারহাউস ট্রান্সফার" : "Warehouse transfers"}</h1>
          <p className="text-xs text-gray-500">{bn ? "এক ওয়্যারহাউস থেকে আরেক ওয়্যারহাউসে পাঠানো সব চালান" : "All stock movements between warehouses"}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "তালিকা প্রিন্ট" : "Print list"} />
          {user.perms.has("transfers.receive") && (
            <Link href="/transfers/receive" className="btn-outline">
              {bn ? "গ্রহণ (Receive)" : "Receive"}
              {pending.n > 0 && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{pending.n}</span>}
            </Link>
          )}
          <Link href="/transfers/new" className="btn-primary">
            + {bn ? "নতুন ট্রান্সফার" : "New transfer"}
          </Link>
        </div>
      </div>

      {/* ফিল্টার */}
      <form method="get" className="no-print card space-y-2 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.6fr_.9fr_.9fr_1.1fr_auto]">
          <div>
            <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
            <input name="q" defaultValue={q} className="input" placeholder={bn ? "নং, বিবরণ, বইয়ের নাম / বারকোড, ওয়্যারহাউস…" : "No, note, book / barcode, warehouse…"} />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ থেকে" : "From"}</label>
            <input type="date" name="from" defaultValue={from} className="input" />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ পর্যন্ত" : "To"}</label>
            <input type="date" name="to" defaultValue={to} className="input" />
          </div>
          <div>
            <label className="label">{bn ? "ওয়্যারহাউস" : "Warehouse"}</label>
            <select name="wh" defaultValue={wh || ""} className="input">
              <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
              {myWh.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            {dir !== "all" && <input type="hidden" name="dir" value={dir} />}
            {st !== "all" && <input type="hidden" name="st" value={st} />}
            <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
            {(q || wh || sp.from || sp.to) && (
              <Link href="/transfers" className="btn-outline">
                {bn ? "রিসেট" : "Reset"}
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {presets.map(([l, f, t]) => (
            <Link
              key={l}
              href={link({ from: f, to: t })}
              className={`rounded-full border px-2.5 py-0.5 ${from === f && to === t ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          <span className="mx-1 text-gray-300">|</span>
          {(
            [
              ["all", bn ? "সব অবস্থা" : "All status"],
              ["pending", bn ? "⏳ পথে আছে" : "⏳ In transit"],
              ["received", bn ? "✓ গৃহীত" : "✓ Received"],
              ["cancelled", bn ? "✕ বাতিল" : "✕ Cancelled"],
            ] as const
          ).map(([k, l]) => (
            <Link
              key={k}
              href={link({ st: k === "all" ? "" : k })}
              className={`rounded-full border px-2.5 py-0.5 ${st === k ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          {wh > 0 && (
            <>
              <span className="mx-1 text-gray-300">|</span>
              {(
                [
                  ["all", bn ? "সব" : "All"],
                  ["out", bn ? "↗ পাঠানো" : "↗ Sent"],
                  ["in", bn ? "↙ এসেছে" : "↙ Received"],
                ] as const
              ).map(([k, l]) => (
                <Link
                  key={k}
                  href={link({ dir: k === "all" ? "" : k })}
                  className={`rounded-full border px-2.5 py-0.5 ${dir === k ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
                >
                  {l}
                </Link>
              ))}
            </>
          )}
        </div>
      </form>

      {/* সারসংক্ষেপ কার্ড */}
      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-5">
        <Kpi k={bn ? "ট্রান্সফার" : "Transfers"} v={fq(rows.length)} sub={tot.dmg > 0 ? `${bn ? "ক্ষতিগ্রস্ত" : "Damaged"}: ${fq(tot.dmg)}` : undefined} color="#4f46e5" />
        {wh ? (
          <Kpi k={bn ? `${whName} — গেছে / এসেছে` : `${whName} — out / in`} v={`${fq(outQty)} / ${fq(inQty)}`} sub={bn ? "পরিমাণ (কপি)" : "Quantity"} color="#0891b2" />
        ) : (
          <Kpi k={bn ? "মোট পরিমাণ" : "Total quantity"} v={fq(tot.qty)} sub={bn ? "কপি" : "pcs"} color="#0891b2" />
        )}
        <Kpi k={bn ? "মুদ্রিত মূল্যে" : "Value at MRP"} v={`৳ ${fmt(tot.mrp)}`} color="#16a34a" />
        <Kpi k={bn ? "ক্রয়মূল্যে" : "Value at cost"} v={`৳ ${fmt(tot.cost)}`} color="#64748b" />
        <Link href={link({ st: "pending" })} className="block">
          <Kpi k={bn ? "⏳ এখন পথে আছে" : "⏳ In transit now"} v={fq(pending.n)} sub={`${fq(pending.q)} ${bn ? "কপি" : "pcs"}`} color="#d97706" />
        </Link>
      </div>

      {/* তালিকা */}
      <div className="card overflow-x-auto p-0 print:border-0 print:shadow-none">
        <div className="hidden px-1 pb-2 print:block">
          <div className="text-[14pt] font-bold">{bn ? "ওয়্যারহাউস ট্রান্সফার তালিকা" : "Warehouse transfer list"}</div>
          <div className="text-[9pt] text-gray-600">
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
            {whName ? ` · ${whName}${dir === "out" ? (bn ? " (পাঠানো)" : " (sent)") : dir === "in" ? (bn ? " (এসেছে)" : " (received)") : ""}` : ""}
            {q ? ` · "${q}"` : ""}
          </div>
        </div>
        <table className="w-full min-w-[980px] text-sm print:min-w-0 print:text-[8.5pt]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 print:border-y-2 print:border-gray-800 print:bg-white [&_th]:px-3 [&_th]:py-2.5">
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "চালান নং" : "Transfer no"}</th>
              <th>{bn ? "যেখান থেকে → যেখানে" : "Source → Destination"}</th>
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "টাইটেল" : "Titles"}</th>
              <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
              <th className="text-right">{bn ? "মূল্য (মুদ্রিত)" : "Value (MRP)"}</th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
              <th className="no-print text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="py-12 text-center text-gray-500">
                  {bn ? "এই সময়ে কোনো ট্রান্সফার পাওয়া যায়নি" : "No transfers found for this period"}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const out = wh && r.from_id === wh;
              const inn = wh && r.to_id === wh;
              return (
                <tr key={r.id} className="hover:bg-blue-50/40">
                  <td className="whitespace-nowrap">
                    <div>{fmtDate(r.doc_date, lang)}</div>
                    <div className="text-[11px] text-gray-400">{r.created_at}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    <Link href={`/transfers/${r.id}`} className="font-mono font-semibold text-brand hover:underline">
                      {docNo("T", r.id)}
                    </Link>
                    {wh > 0 && (
                      <div className="mt-0.5">
                        {out ? (
                          <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">{bn ? "↗ পাঠানো" : "↗ OUT"}</span>
                        ) : inn ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">{bn ? "↙ এসেছে" : "↙ IN"}</span>
                        ) : null}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[13px]">{r.from_name}</span>
                      <span className="text-gray-400">→</span>
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[13px] text-blue-800">{r.to_name}</span>
                    </div>
                  </td>
                  <td className="max-w-[260px]">
                    <div className="truncate text-gray-700" title={r.note ?? ""}>
                      {r.note || <span className="text-gray-300">—</span>}
                    </div>
                    {r.d > 0 && <span className="text-[11px] text-amber-700">{bn ? "ক্ষতিগ্রস্ত" : "Damaged"}: {fq(r.d)}</span>}
                  </td>
                  <td className="text-right tabular-nums">{r.titles}</td>
                  <td className="text-right font-semibold tabular-nums">{fq(r.q)}</td>
                  <td className="text-right tabular-nums">{fmt(r.m)}</td>
                  <td className="whitespace-nowrap">
                    {r.status === "pending" ? (
                      <Link href={`/transfers/${r.id}/receive`} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-200">
                        ⏳ {bn ? "পথে আছে" : "In transit"}
                      </Link>
                    ) : r.status === "cancelled" ? (
                      <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-600">✕ {bn ? "বাতিল" : "Cancelled"}</span>
                    ) : (
                      <span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">✓ {bn ? "গৃহীত" : "Received"}</span>
                        {r.rqty !== null && Number(r.rqty) < r.q - 1e-9 && <span className="ml-1 text-[11px] text-amber-700">{bn ? "ঘাটতি" : "short"}</span>}
                        {r.received_date && r.received_date !== r.doc_date && <div className="text-[11px] text-gray-400">{fmtDate(r.received_date, lang)}</div>}
                      </span>
                    )}
                  </td>
                  <td className="text-gray-600">{r.by ?? "—"}</td>
                  <td className="no-print whitespace-nowrap text-center">
                    <Link href={`/transfers/${r.id}`} title={bn ? "দেখুন" : "View"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      👁
                    </Link>
                    <a href={`/print/transfer/${r.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "প্রিন্ট (৮০ মিমি / A4 — পরের পেইজে বাছাই)" : "Print (80mm / A4 — choose next)"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      🖨
                    </a>
                    <WhatsAppButton
                      variant="icon"
                      lang={lang}
                      fileName={docNo("T", r.id)}
                      images={docImages("transfer", r.id, lang)}
                      text={shortText(
                        { company, title: bn ? "ট্রান্সফার চালান" : "Transfer", no: docNo("T", r.id), date: r.doc_date },
                        [
                          `${r.from_name} → ${r.to_name}`,
                          `${bn ? "বই" : "Titles"}: ${r.titles} · ${bn ? "কপি" : "Qty"}: ${waQty(r.q)}`,
                          r.status === "pending" ? (bn ? "অবস্থা: পথে আছে (গ্রহণের অপেক্ষায়)" : "Status: in transit") : r.status === "received" ? (bn ? "অবস্থা: গৃহীত" : "Status: received") : bn ? "অবস্থা: বাতিল" : "Status: cancelled",
                          r.note && `${bn ? "নোট" : "Note"}: ${r.note}`,
                        ],
                        lang,
                      )}
                      phones={[]}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold print:border-gray-800 print:bg-white [&_td]:px-3 [&_td]:py-2.5">
                <td colSpan={4} className="text-right">
                  {bn ? `মোট (${fq(rows.length)}টি ট্রান্সফার)` : `Total (${rows.length} transfers)`}
                </td>
                <td />
                <td className="text-right tabular-nums">{fq(tot.qty)}</td>
                <td className="text-right tabular-nums">{fmt(tot.mrp)}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
        {rows.length === 1000 && <p className="px-3 py-2 text-xs text-gray-500">{bn ? "প্রথম ১০০০টি দেখানো হচ্ছে — তারিখের সীমা ছোট করুন" : "Showing first 1000 — narrow the dates"}</p>}
      </div>
    </div>
  );
}

function Kpi({ k, v, sub, color }: { k: string; v: string; sub?: string; color: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="truncate text-[11px] text-gray-500">{k}</div>
      <div className="text-lg leading-tight font-bold tabular-nums">{v}</div>
      {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
