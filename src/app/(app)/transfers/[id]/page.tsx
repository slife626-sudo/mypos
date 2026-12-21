import { reqNo } from "@/lib/requisition";
import { transferShare } from "@/lib/share";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { companies, transferLines, transfers, users, warehouses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { cancelTransfer, deleteTransfer } from "../actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { prettyQty } from "@/lib/amount";
import { canUseWarehouse, docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { PrintButton } from "@/components/PrintButton";
import { TransferPrintActions } from "@/components/print/TransferPrintActions";

const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fq = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

export default async function TransferView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; book?: string }> }) {
  const user = await requireUser();
  if (!["transfers.manage", "transfers.receive", "requisitions.approve", "requisitions.create"].some((p) => user.perms.has(p))) redirect("/dashboard?denied=1");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const fromW = alias(warehouses, "from_w");
  const toW = alias(warehouses, "to_w");

  const [row] = await db
    .select({ t: transfers, from: fromW.name, to: toW.name, by: users.fullName, rby: sql<string | null>`(select full_name from users where id = ${transfers.receivedBy})` })
    .from(transfers)
    .innerJoin(fromW, eq(fromW.id, transfers.fromWarehouseId))
    .innerJoin(toW, eq(toW.id, transfers.toWarehouseId))
    .leftJoin(users, eq(users.id, transfers.createdBy))
    .where(eq(transfers.id, id));
  if (!row) notFound();

  const res = await db.execute(sql`
    select tl.id, tl.qty::text as qty, tl.received_qty::text as rqty, tl.condition, tl.sale_price::text as price, tl.unit_cost::text as cost,
           i.sku, i.name, i.unit,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher,
           (select nullif(btrim(v.description), '') from item_variants v where v.item_id = i.id and v.barcode = tl.barcode
             and (select count(*) from item_variants vv where vv.item_id = i.id) > 1 limit 1) as vdesc,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author
    from ${transferLines} tl join items i on i.id = tl.item_id
    where tl.transfer_id = ${id}
    order by tl.id`);
  const lines = (res.rows as { id: number; qty: string; rqty: string | null; condition: string; price: string; cost: string; sku: string; name: string; unit: string; publisher: string | null; author: string | null; vdesc: string | null }[]).map(
    (r) => ({ ...r, q: Number(r.qty), rq: r.rqty === null ? null : Number(r.rqty), p: Number(r.price), c: Number(r.cost) }),
  );
  const tot = lines.reduce(
    (a, l) => ({ qty: a.qty + l.q, dmg: a.dmg + (l.condition === "damaged" ? l.q : 0), mrp: a.mrp + l.q * l.p, cost: a.cost + l.q * l.c }),
    { qty: 0, dmg: 0, mrp: 0, cost: 0 },
  );

  const st = row.t.status as "pending" | "received" | "cancelled";
  const recTot = lines.reduce((a, l) => a + (l.rq ?? 0), 0);
  const hasShort = st === "received" && lines.some((l) => l.rq !== null && l.rq < l.q - 1e-9);
  const canRecv = st === "pending" && (user.perms.has("transfers.receive") || user.perms.has("transfers.manage")) && (await canUseWarehouse(user, row.t.toWarehouseId));
  const canCancel = st === "pending" && user.perms.has("transfers.manage") && (await canUseWarehouse(user, row.t.fromWarehouseId));
  const STATUS = {
    pending: { t: bn ? "⏳ পথে আছে — গ্রহণের অপেক্ষায়" : "⏳ In transit — awaiting receipt", c: "bg-amber-100 text-amber-800 border-amber-300" },
    received: { t: bn ? "✓ গৃহীত" : "✓ Received", c: "bg-emerald-100 text-emerald-800 border-emerald-300" },
    cancelled: { t: bn ? "✕ বাতিল" : "✕ Cancelled", c: "bg-gray-200 text-gray-700 border-gray-300" },
  }[st] ?? { t: st, c: "bg-gray-100" };
  const flash =
    sp.ok === "received" ? (bn ? "গ্রহণ সম্পন্ন — মাল গন্তব্যের স্টকে যোগ হয়েছে" : "Received — stock added at destination")
    : sp.ok === "cancelled" ? (bn ? "ট্রান্সফার বাতিল হয়েছে — স্টক প্রেরকের কাছে ফেরত গেছে" : "Transfer cancelled — stock returned to sender")
    : null;
  const errMsg = sp.err === "perm" ? (bn ? "এই কাজের অনুমতি আপনার নেই" : "Not allowed") : sp.err === "state" ? (bn ? "এই ট্রান্সফার এখন আর পথে নেই" : "Transfer is no longer in transit")
    : sp.err === "fair" ? (bn ? "এটা একটা বন্ধ হওয়া বইমেলার হিসাবের অংশ (বিক্রি এর উপর ভিত্তি করে হয়েছে), তাই মোছা যাবে না। দরকার হলে আগে মেলাটা মুছুন।" : "Part of a closed book fair — cannot delete")
    : sp.err === "used" ? (bn ? `গন্তব্যে এই ট্রান্সফারের বই আর পুরোটা নেই (বিক্রি বা অন্য কোথাও পাঠানো হয়েছে): ${sp.book ?? ""}। আগে সেগুলো ঠিক করুন, তারপর মুছুন।` : `Books from this transfer are no longer all at the destination: ${sp.book ?? ""}`)
    : null;

  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const coName = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const printedAt = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const no = docNo("T", id);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href="/transfers" className="text-sm text-brand hover:underline">
          ← {bn ? "ট্রান্সফার তালিকা" : "Transfers"}
        </Link>
        <div className="ml-auto flex gap-2">
          <Link href="/transfers/new" className="btn-outline">
            + {bn ? "নতুন ট্রান্সফার" : "New transfer"}
          </Link>
          <PrintButton label={bn ? "এই পেইজ প্রিন্ট" : "Print page"} />
        </div>
      </div>
      {flash && <p className="no-print rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">✓ {flash}</p>}
      {errMsg && <p className="no-print rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errMsg}</p>}
      {st !== "cancelled" && <TransferPrintActions id={id} lang={lang} justSaved={sp.ok === "saved"} share={await transferShare(id, lang)} />}
      {st === "pending" && (canRecv || canCancel) && (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <span className="text-sm text-amber-900">
            {bn ? `মাল "${row.to}"-এ পৌঁছালে গ্রহণ করুন — তখনই সেখানে স্টকে যোগ হবে।` : `Receive when goods reach "${row.to}" — stock is added then.`}
          </span>
          <div className="ml-auto flex gap-2">
            {canRecv && (
              <Link href={`/transfers/${id}/receive`} className="btn-primary">
                ✓ {bn ? "গ্রহণ করুন" : "Receive"}
              </Link>
            )}
            {canCancel && (
              <form action={cancelTransfer}>
                <input type="hidden" name="id" value={id} />
                <button className="btn-danger" title={bn ? "স্টক প্রেরকের কাছে ফেরত যাবে" : "Stock returns to sender"}>
                  {bn ? "ট্রান্সফার বাতিল" : "Cancel transfer"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {user.isSuperadmin && (
        <form action={deleteTransfer} className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50/60 p-3">
          <input type="hidden" name="id" value={id} />
          <span className="text-sm text-red-900">
            {bn
              ? "ভুল বা পরীক্ষার ট্রান্সফার মুছে ফেলতে পারেন। দুই দিকের স্টক আগের অবস্থায় ফিরবে, যেন ট্রান্সফারটা হয়ইনি।"
              : "Delete a wrong or test transfer. Stock on both sides goes back as if it never happened."}
          </span>
          <ConfirmButton
            message={bn ? `${no} পুরোপুরি মুছে ফেলবেন? ${st === "received" ? `"${row.to}"-এর স্টক থেকে বইগুলো কমে "${row.from}"-এ ফিরবে।` : st === "pending" ? `বইগুলো "${row.from}"-এর স্টকে ফিরবে।` : "বাতিল ট্রান্সফার, স্টকে কোনো বদল হবে না।"} এটা আর ফেরানো যাবে না।` : `Delete ${no} permanently?`}
            className="btn-danger ml-auto"
          >
            🗑 {bn ? "ট্রান্সফার মুছুন" : "Delete transfer"}
          </ConfirmButton>
          <span className="w-full text-xs text-gray-600">{bn ? "শুধু সুপার অ্যাডমিন দেখতে পান" : "Superadmin only"}</span>
        </form>
      )}

      <div className="rounded-[10px] border border-gray-200 bg-white p-5 print:rounded-none print:border-0 print:p-0">
        {/* লেটারহেড (প্রিন্ট) */}
        <div className="hidden print:block">
          <div className="flex items-end justify-between gap-6 border-b-2 border-gray-900 pb-2">
            <div>
              <div className="text-[20pt] leading-tight font-bold tracking-wide text-gray-900">{coName}</div>
              {(co?.address || co?.phone) && <div className="mt-0.5 text-[9pt] text-gray-600">{[co?.address, co?.phone].filter(Boolean).join(" · ")}</div>}
            </div>
            <div className="text-right">
              <div className="text-[14pt] font-bold tracking-[.15em] text-gray-900 uppercase">{bn ? "ট্রান্সফার চালান" : "Transfer note"}</div>
              <div className="text-[8.5pt] text-gray-500">{bn ? "ওয়্যারহাউস স্থানান্তর" : "Stock transfer between warehouses"}</div>
            </div>
          </div>
        </div>

        {/* হেডার */}
        <div className="flex flex-wrap items-start justify-between gap-3 print:mt-3">
          <div>
            <div className="text-xs tracking-wide text-gray-500 uppercase">{bn ? "ট্রান্সফার নং" : "Transfer no."}</div>
            <div className="text-xl font-bold">{no}</div>
            <span className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS.c}`}>{STATUS.t}</span>
          </div>
          <div className="text-right text-sm">
            <div>
              <span className="text-gray-500">{bn ? "তারিখ: " : "Date: "}</span>
              <b>{fmtDate(row.t.docDate, lang)}</b>
            </div>
            {row.by && (
              <div>
                <span className="text-gray-500">{bn ? "তৈরি করেছেন: " : "By: "}</span>
                {row.by}
              </div>
            )}
          </div>
        </div>

        {/* থেকে → যাবে */}
        <div className="mt-4 grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg border border-red-200 bg-red-50/60 px-4 py-3 print:bg-white">
            <div className="text-[11px] font-semibold tracking-wide text-red-700 uppercase">{bn ? "যেখান থেকে (স্টক কমেছে)" : "From (stock out)"}</div>
            <div className="text-base font-bold text-gray-900">{row.from}</div>
          </div>
          <div className="flex items-center justify-center text-2xl text-gray-400">→</div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 print:bg-white">
            <div className="text-[11px] font-semibold tracking-wide text-emerald-700 uppercase">{st === "received" ? (bn ? "যেখানে গেছে (স্টক বেড়েছে)" : "To (stock in)") : bn ? "যেখানে যাবে" : "To"}</div>
            <div className="text-base font-bold text-gray-900">{row.to}</div>
          </div>
        </div>

        {st === "received" && row.t.receivedDate && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/50 px-4 py-2 text-sm print:bg-white">
            <b>{bn ? "গ্রহণ: " : "Received: "}</b>
            {fmtDate(row.t.receivedDate, lang)}
            {row.rby ? ` · ${row.rby}` : ""}
            {hasShort && <span className="ml-2 font-semibold text-amber-700">· {bn ? `ঘাটতি ${fq(tot.qty - recTot)} কপি (প্রেরকের স্টকে ফেরত)` : `short ${fq(tot.qty - recTot)} (returned to sender)`}</span>}
            {row.t.receiveNote && <div className="text-gray-600">{bn ? "নোট: " : "Note: "}{row.t.receiveNote}</div>}
          </div>
        )}

        {/* সারসংক্ষেপ */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
          <Stat k={bn ? "টাইটেল" : "Titles"} v={fq(new Set(lines.map((l) => l.sku)).size)} />
          <Stat k={bn ? "মোট পরিমাণ" : "Total qty"} v={fq(tot.qty)} sub={tot.dmg > 0 ? `${bn ? "ক্ষতিগ্রস্ত" : "Damaged"}: ${fq(tot.dmg)}` : undefined} />
          <Stat k={bn ? "মুদ্রিত মূল্যে" : "At MRP"} v={`৳ ${fmt(tot.mrp)}`} />
          <Stat k={bn ? "ক্রয়মূল্যে" : "At cost"} v={`৳ ${fmt(tot.cost)}`} />
        </div>

        {/* লাইন */}
        <div className="mt-4 overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[760px] text-sm print:min-w-0 print:text-[9pt]">
            <thead>
              <tr className="border-y border-gray-300 bg-gray-50 text-xs font-semibold text-gray-600 print:border-y-2 print:border-gray-800 print:bg-white print:text-gray-900 [&_th]:px-2 [&_th]:py-2">
                <th className="w-8 text-center">#</th>
                <th className="text-left">{bn ? "বই / আইটেম" : "Book / item"}</th>
                <th className="text-right">{bn ? "পাঠানো" : "Sent"}</th>
                {hasShort && <th className="text-right">{bn ? "পাওয়া" : "Received"}</th>}
                <th className="text-center">{bn ? "অবস্থা" : "Condition"}</th>
                <th className="text-right">{bn ? "মুদ্রিত মূল্য" : "MRP"}</th>
                <th className="text-right">{bn ? "মোট" : "Total"}</th>
                <th className="text-right">{bn ? "ক্রয়মূল্য" : "Cost"}</th>
                <th className="text-right">{bn ? "মোট" : "Total"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 [&_td]:px-2 [&_td]:py-1.5">
              {lines.map((l, i) => (
                <tr key={l.id}>
                  <td className="text-center text-gray-500">{i + 1}</td>
                  <td>
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-gray-500">{[l.vdesc && `【${l.vdesc}】`, l.sku, l.publisher, l.author].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="text-right tabular-nums">
                    {prettyQty(l.qty)} <span className="text-xs text-gray-500">{l.unit}</span>
                  </td>
                  {hasShort && (
                    <td className={`text-right tabular-nums ${l.rq !== null && l.rq < l.q - 1e-9 ? "font-semibold text-amber-700" : ""}`}>{fq(l.rq ?? 0)}</td>
                  )}
                  <td className="text-center">
                    {l.condition === "damaged" ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 print:bg-white">{bn ? "ক্ষতিগ্রস্ত" : "Damaged"}</span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 print:bg-white">{bn ? "ভালো" : "Good"}</span>
                    )}
                  </td>
                  <td className="text-right tabular-nums text-gray-600">{fmt(l.p)}</td>
                  <td className="text-right tabular-nums">{fmt(l.q * l.p)}</td>
                  <td className="text-right tabular-nums text-gray-600">{fmt(l.c)}</td>
                  <td className="text-right font-medium tabular-nums">{fmt(l.q * l.c)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-300 font-semibold print:border-gray-800 [&_td]:px-2 [&_td]:py-2">
                <td colSpan={2} className="text-right">
                  {bn ? "সর্বমোট" : "Grand total"}
                </td>
                <td className="text-right tabular-nums">{fq(tot.qty)}</td>
                {hasShort && <td className="text-right tabular-nums text-amber-700">{fq(recTot)}</td>}
                <td />
                <td />
                <td className="text-right tabular-nums">{fmt(tot.mrp)}</td>
                <td />
                <td className="text-right tabular-nums">{fmt(tot.cost)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {row.t.requisitionId && (
          <div className="no-print mt-4 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm">
            📋 {bn ? "এই ট্রান্সফার রিকুইজিশন " : "Sent for requisition "}
            <Link href={`/requisitions/${row.t.requisitionId}`} className="font-mono font-semibold text-violet-800 hover:underline">
              {reqNo(row.t.requisitionId)}
            </Link>
            {bn ? " অনুযায়ী পাঠানো" : ""}
          </div>
        )}
        {row.t.note && (
          <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm print:bg-white">
            <span className="text-gray-500">{bn ? "বিবরণ: " : "Note: "}</span>
            {row.t.note}
          </div>
        )}

        {/* স্বাক্ষর (প্রিন্ট) */}
        <div className="mt-16 hidden grid-cols-3 gap-10 text-center text-[9pt] text-gray-700 print:grid">
          {(bn ? ["প্রস্তুতকারী", "প্রেরক (স্টোর)", "গ্রহণকারী"] : ["Prepared by", "Sent by (store)", "Received by"]).map((s) => (
            <div key={s} className="border-t border-gray-500 pt-1">
              {s}
            </div>
          ))}
        </div>
        <div className="mt-6 hidden justify-between border-t border-gray-300 pt-1 text-[8pt] text-gray-500 print:flex">
          <span>
            {bn ? "প্রিন্ট: " : "Printed: "}
            {printedAt}
          </span>
          <span>{no} · MY ERP</span>
        </div>
      </div>
    </div>
  );
}

function Stat({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 px-3 py-2">
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className="text-base font-bold tabular-nums">{v}</div>
      {sub && <div className="text-[11px] text-amber-700">{sub}</div>}
    </div>
  );
}
