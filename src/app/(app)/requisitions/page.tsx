import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { REQ_STATES, reqNo, reqSummarySql, fq, type ReqRow, type ReqState } from "@/lib/requisition";
import { companyName, docImages, shortText } from "@/lib/share";
import { PrintButton } from "@/components/PrintButton";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { redirect } from "next/navigation";

export const metadata = { title: "Requisitions" };

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/**
 * রিকুইজিশন (চাহিদাপত্র) তালিকা
 *  box=out → আমার শাখা যা চেয়েছে · box=in → আমার শাখার কাছে যা চাওয়া হয়েছে (আগত) · box=all
 */
export default async function RequisitionsPage({ searchParams }: { searchParams: Promise<{ box?: string; st?: string; q?: string; from?: string; to?: string }> }) {
  const user = await requireUser();
  const canCreate = user.perms.has("requisitions.create");
  const canApprove = user.perms.has("requisitions.approve");
  if (!canCreate && !canApprove) redirect("/dashboard?denied=1");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : addDays(today, -59);
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const box = sp.box === "in" || sp.box === "all" ? sp.box : sp.box === "out" ? "out" : canCreate ? "out" : "in";
  const st = (Object.keys(REQ_STATES) as ReqState[]).includes(sp.st as ReqState) ? (sp.st as ReqState) : sp.st === "active" ? "active" : "";

  const whs = await allowedWarehouses(user);
  const my = whs.map((w) => w.id);
  const myList = my.length ? sql.join(my.map((x) => sql`${x}`), sql`, `) : sql`0`;
  const boxCond =
    box === "in" ? sql`r.supply_warehouse_id in (${myList})` : box === "out" ? sql`r.req_warehouse_id in (${myList})` : sql`(r.supply_warehouse_id in (${myList}) or r.req_warehouse_id in (${myList}))`;
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const idFromNo = Number(q.replace(/^RQ-0*/i, ""));
  const qCond = q
    ? sql`(r.note ilike ${like} or rw.name ilike ${like} or sw.name ilike ${like} or u.full_name ilike ${like}
          or exists (select 1 from requisition_lines l join items i on i.id = l.item_id where l.requisition_id = r.id and (i.name ilike ${like} or i.sku ilike ${like}))
          ${Number.isInteger(idFromNo) && idFromNo > 0 && idFromNo < 1e9 ? sql`or r.id = ${idFromNo}` : sql``})`
    : sql`true`;
  // অপেক্ষমাণ/আংশিক চাহিদা তারিখ যাই হোক দেখায় — যাতে পুরনো কাজ হারিয়ে না যায়
  const where = sql`${boxCond} and ${qCond} and (r.doc_date between ${from} and ${to} or r.status = 'open')`;
  const res = await db.execute(sql`select * from (${reqSummarySql(where)}) y order by (y.state in ('pending','partial'))::int desc, y.priority = 'urgent' desc, y.doc_date desc, y.id desc limit 300`);
  const all = (res.rows as ReqRow[]).map((r) => ({ ...r, id: Number(r.id) }));
  const count = (s: ReqState) => all.filter((r) => r.state === s).length;
  const list = st === "active" ? all.filter((r) => r.state === "pending" || r.state === "partial" || r.state === "transit") : st ? all.filter((r) => r.state === st) : all;
  const company = await companyName(lang);

  const link = (o: Record<string, string>) => {
    const b: Record<string, string> = { box };
    if (q) b.q = q;
    if (st) b.st = st;
    if (sp.from) b.from = from;
    if (sp.to) b.to = to;
    const p = new URLSearchParams({ ...b, ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/requisitions?${p}`;
  };
  const tabs: [string, string, string][] = [
    ["out", bn ? "📤 আমার চাহিদা" : "📤 My requests", bn ? "আমার শাখা যা চেয়েছে" : "What my branch asked for"],
    ["in", bn ? "📥 আগত চাহিদা" : "📥 Incoming", bn ? "আমার শাখার কাছে যা চাওয়া হয়েছে" : "Asked from my branch"],
    ["all", bn ? "সব" : "All", ""],
  ];
  const color = box === "in" ? "#7c3aed" : "#0d9488";

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full" style={{ background: color }} />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "রিকুইজিশন (চাহিদাপত্র)" : "Requisitions"}</h1>
          <p className="text-xs text-gray-500">{bn ? "এক শাখা আরেক শাখার কাছে বই চায় → সে পাঠায় (ট্রান্সফার) → গ্রহণ" : "Request → send (transfer) → receive"}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <PrintButton label={bn ? "তালিকা প্রিন্ট" : "Print list"} />
          {canCreate && (
            <Link href="/requisitions/new" className="btn-primary" style={{ background: "#0d9488", borderColor: "#0d9488" }}>
              ＋ {bn ? "নতুন রিকুইজিশন" : "New requisition"}
            </Link>
          )}
        </div>
      </div>

      {/* ট্যাব */}
      <div className="no-print flex flex-wrap gap-1 border-b border-gray-200">
        {tabs.map(([k, l, sub]) => (
          <Link
            key={k}
            href={`/requisitions?box=${k}`}
            title={sub}
            className={`-mb-px rounded-t-lg border px-4 py-2 text-sm font-semibold ${box === k ? "border-gray-200 border-b-white bg-white text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}
          >
            {l}
          </Link>
        ))}
      </div>

      <form method="get" action="/requisitions" className="no-print card grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[1.8fr_.9fr_.9fr_auto]">
        <input type="hidden" name="box" value={box} />
        {st && <input type="hidden" name="st" value={st} />}
        <div>
          <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
          <input name="q" defaultValue={q} className="input" placeholder={bn ? "RQ নং, বইয়ের নাম/কোড, শাখা, বিবরণ…" : "RQ no, book, branch, note…"} />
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
          <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
          {(q || st || sp.from || sp.to) && (
            <Link href={`/requisitions?box=${box}`} className="btn-outline">
              {bn ? "রিসেট" : "Reset"}
            </Link>
          )}
        </div>
      </form>

      {/* অবস্থা অনুযায়ী কার্ড — ক্লিক করলে ফিল্টার */}
      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
        {(["pending", "partial", "transit", "fulfilled", "closed", "rejected", "cancelled"] as ReqState[]).map((s) => (
          <Link
            key={s}
            href={link({ st: st === s ? "" : s })}
            className={`rounded-lg border bg-white px-3 py-2 ${st === s ? "" : "hover:border-gray-300"}`}
            style={{ borderLeft: `3px solid ${REQ_STATES[s].dot}`, boxShadow: st === s ? `0 0 0 2px ${REQ_STATES[s].dot}` : undefined }}
          >
            <div className="text-[11px] text-gray-500">{bn ? REQ_STATES[s].bn : REQ_STATES[s].en}</div>
            <div className="text-xl leading-tight font-bold tabular-nums" style={{ color: REQ_STATES[s].dot }}>
              {count(s)}
            </div>
          </Link>
        ))}
      </div>

      <div className="card overflow-x-auto p-0 print:border-0 print:shadow-none">
        <div className="hidden px-1 pb-2 print:block">
          <div className="text-[14pt] font-bold">{bn ? "রিকুইজিশন তালিকা" : "Requisitions"}</div>
          <div className="text-[9pt] text-gray-600">
            {tabs.find((t) => t[0] === box)?.[1]} · {fmtDate(from, lang)} – {fmtDate(to, lang)}
          </div>
        </div>
        <table className="w-full min-w-[1050px] text-sm print:min-w-0 print:text-[8pt]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 print:bg-white [&_th]:px-2.5 [&_th]:py-2.5">
              <th>{bn ? "নং · তারিখ" : "No · date"}</th>
              <th>{bn ? "শাখা (চাইছে → যার কাছে)" : "Branch (from → to)"}</th>
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "বই · কপি" : "Titles · qty"}</th>
              <th className="w-44">{bn ? "পাঠানো / গৃহীত" : "Sent / received"}</th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
              <th className="no-print text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-2.5 [&_td]:py-2">
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="py-12 text-center text-gray-500">
                  {box === "in" ? (bn ? "আপনার শাখার কাছে কোনো চাহিদা নেই" : "No incoming requisitions") : bn ? "কোনো রিকুইজিশন নেই" : "No requisitions"}
                </td>
              </tr>
            )}
            {list.map((r) => {
              const meta = REQ_STATES[r.state];
              const pct = r.req_qty > 0 ? Math.min(100, (r.covered / r.req_qty) * 100) : 0;
              const rpct = r.req_qty > 0 ? Math.min(100, (r.recv_qty / r.req_qty) * 100) : 0;
              const overdue = r.needed_by && r.needed_by < today && (r.state === "pending" || r.state === "partial");
              const canSend = canApprove && my.includes(r.supply_warehouse_id) && (r.state === "pending" || r.state === "partial");
              return (
                <tr key={r.id} className={r.priority === "urgent" && (r.state === "pending" || r.state === "partial") ? "bg-red-50/40 hover:bg-red-50" : "hover:bg-blue-50/40"}>
                  <td className="whitespace-nowrap">
                    <Link href={`/requisitions/${r.id}`} className="font-mono font-semibold text-brand hover:underline">
                      {reqNo(r.id)}
                    </Link>
                    {r.priority === "urgent" && <span className="ml-1 rounded bg-red-600 px-1 text-[10px] font-bold text-white">{bn ? "জরুরি" : "URGENT"}</span>}
                    <div className="text-[11px] text-gray-500">
                      {fmtDate(r.doc_date, lang)} · {r.tm}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="font-medium">{r.req_wh}</div>
                    <div className="text-[12px] text-gray-500">← {r.sup_wh}</div>
                  </td>
                  <td className="max-w-[280px]">
                    <div className="line-clamp-2 text-gray-700" title={r.note ?? ""}>
                      {r.note || <span className="text-gray-300">—</span>}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {r.by ?? ""}
                      {r.needed_by && (
                        <span className={overdue ? "font-semibold text-red-600" : "text-amber-700"}>
                          {" · "}
                          {bn ? "লাগবে" : "Need by"} {fmtDate(r.needed_by, lang)}
                          {overdue ? (bn ? " (সময় পার)" : " (overdue)") : ""}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {r.titles} · <b>{fq(r.req_qty)}</b>
                  </td>
                  <td>
                    <div className="relative h-2 overflow-hidden rounded-full bg-gray-100" title={`${fq(r.covered)} / ${fq(r.req_qty)}`}>
                      <div className="absolute inset-y-0 left-0 bg-sky-300" style={{ width: `${pct}%` }} />
                      <div className="absolute inset-y-0 left-0 bg-emerald-500" style={{ width: `${rpct}%` }} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
                      {bn ? "পাঠানো" : "Sent"} {fq(r.sent_qty)} · {bn ? "গৃহীত" : "Recv"} {fq(r.recv_qty)}
                      {r.pend_n > 0 && <span className="text-indigo-600"> · {r.pend_n} {bn ? "টি পথে" : "in transit"}</span>}
                    </div>
                  </td>
                  <td>
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.cls}`}>{bn ? meta.bn : meta.en}</span>
                  </td>
                  <td className="no-print text-center whitespace-nowrap">
                    {canSend && (
                      <Link href={`/transfers/new?req=${r.id}`} className="btn-primary mr-1 bg-violet-600 px-2.5 py-1 text-xs hover:bg-violet-700">
                        📦 {bn ? "পাঠান" : "Send"}
                      </Link>
                    )}
                    <Link href={`/requisitions/${r.id}`} title={bn ? "দেখুন" : "View"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      👁
                    </Link>
                    <a href={`/print/requisition/${r.id}?size=a4`} target="_blank" rel="noreferrer" title={bn ? "প্রিন্ট" : "Print"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      🖨
                    </a>
                    <WhatsAppButton
                      variant="icon"
                      lang={lang}
                      fileName={reqNo(r.id)}
                      images={docImages("requisition", r.id, lang)}
                      text={shortText(
                        { company, title: bn ? "রিকুইজিশন" : "Requisition", no: reqNo(r.id), date: r.doc_date },
                        [
                          `${r.req_wh} ← ${r.sup_wh}`,
                          `${bn ? "বই" : "Titles"}: ${r.titles} · ${bn ? "কপি" : "Qty"}: ${fq(r.req_qty)}`,
                          r.needed_by && `${bn ? "লাগবে" : "Needed by"}: ${fmtDate(r.needed_by, "en")}`,
                          r.priority === "urgent" && (bn ? "⚠ জরুরি" : "⚠ Urgent"),
                          `${bn ? "অবস্থা" : "Status"}: ${bn ? meta.bn : meta.en}`,
                          r.note && `${bn ? "বিবরণ" : "Note"}: ${r.note}`,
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
        </table>
      </div>
      <p className="no-print text-xs text-gray-500">
        {bn
          ? "অপেক্ষমাণ ও আংশিক চাহিদা তারিখ যাই হোক উপরে থাকে। নীল দাগ = পাঠানো, সবুজ = গৃহীত। \"পাঠান\" চাপলে চাওয়া বইগুলো দিয়ে ট্রান্সফার তৈরি হয় — কম-বেশি করে পাঠানো যায়।"
          : "Pending/partial requests always show first. Blue = sent, green = received."}
      </p>
    </div>
  );
}
