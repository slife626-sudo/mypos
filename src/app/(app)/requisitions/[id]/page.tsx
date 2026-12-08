import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { REQ_STATES, fq, reqLines, reqNo, reqSummarySql, type ReqRow } from "@/lib/requisition";
import { requisitionShare } from "@/lib/share";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Flash } from "@/components/Flash";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { setRequisitionStatus } from "../actions";

export const metadata = { title: "Requisition" };

export default async function RequisitionView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const res = await db.execute(reqSummarySql(sql`r.id = ${id}`));
  const r = res.rows[0] as ReqRow | undefined;
  if (!r) notFound();
  const asSupplier = user.perms.has("requisitions.approve") && (await canUseWarehouse(user, r.supply_warehouse_id));
  const asRequester = user.perms.has("requisitions.create") && (await canUseWarehouse(user, r.req_warehouse_id));
  if (!asSupplier && !asRequester && !user.isSuperadmin) redirect("/requisitions");

  const [lines, trRes, share] = await Promise.all([
    reqLines(id, r.req_warehouse_id, r.supply_warehouse_id),
    db.execute(sql`
      select t.id, t.doc_date::text as doc_date, t.status, t.received_date::text as received_date,
             (select coalesce(sum(qty), 0) from transfer_lines where transfer_id = t.id)::float as qty, u.full_name as by
      from transfers t left join users u on u.id = t.created_by
      where t.requisition_id = ${id} order by t.id`),
    requisitionShare(id, lang),
  ]);
  const trs = trRes.rows as { id: number; doc_date: string; status: string; received_date: string | null; qty: number; by: string | null }[];
  const meta = REQ_STATES[r.state];
  const open = r.status === "open";
  const nothingSent = r.tr_n === 0;
  const remaining = lines.reduce((a, l) => a + Math.max(0, l.qty - l.sent), 0);
  const canSend = asSupplier && open && remaining > 0.0005;
  const ok: Record<string, string> = {
    saved: bn ? "রিকুইজিশন পাঠানো হয়েছে — যার কাছে চাওয়া, সে \"আগত চাহিদা\"-তে দেখবে" : "Requisition submitted",
    rejected: bn ? "প্রত্যাখ্যান করা হয়েছে" : "Rejected",
    cancelled: bn ? "বাতিল করা হয়েছে" : "Cancelled",
    closed: bn ? "বন্ধ করা হয়েছে — বাকিটা আর পাঠানো লাগবে না" : "Closed",
    open: bn ? "আবার খোলা হয়েছে" : "Reopened",
  };
  const TS: Record<string, [string, string, string]> = {
    pending: ["পথে আছে", "In transit", "bg-indigo-50 text-indigo-700"],
    received: ["গৃহীত", "Received", "bg-emerald-50 text-emerald-700"],
    cancelled: ["বাতিল", "Cancelled", "bg-gray-100 text-gray-500"],
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/requisitions?box=${asSupplier && !asRequester ? "in" : "out"}`} className="text-sm text-brand hover:underline">
          ← {bn ? "রিকুইজিশন তালিকা" : "Requisitions"}
        </Link>
      </div>
      <Flash ok={sp.ok ? ok[sp.ok] : undefined} err={sp.err ? (bn ? "এই অবস্থায় এটা করা যায় না" : "Not allowed in this state") : undefined} />

      <div className="card space-y-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold">{reqNo(id)}</h1>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.cls}`}>{bn ? meta.bn : meta.en}</span>
              {r.priority === "urgent" && <span className="rounded bg-red-600 px-1.5 text-xs font-bold text-white">{bn ? "জরুরি" : "URGENT"}</span>}
            </div>
            <div className="mt-1 text-sm text-gray-600">
              {fmtDate(r.doc_date, lang)} · {r.tm} · {r.by ?? ""}
              {r.needed_by && (
                <span className="ml-1 text-amber-700">
                  · {bn ? "লাগবে" : "Needed by"} <b>{fmtDate(r.needed_by, lang)}</b>
                </span>
              )}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm">
            <div className="text-center">
              <div className="text-[11px] text-gray-500">{bn ? "যার কাছে চাওয়া" : "From"}</div>
              <b>{r.sup_wh}</b>
            </div>
            <span className="text-xl text-teal-600">→</span>
            <div className="text-center">
              <div className="text-[11px] text-gray-500">{bn ? "যে শাখা চাইছে" : "To"}</div>
              <b>{r.req_wh}</b>
            </div>
          </div>
        </div>
        {r.note && <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm">{r.note}</p>}
        {r.decide_note && !open && (
          <p className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-800">
            {bn ? "কারণ: " : "Reason: "}
            {r.decide_note}
          </p>
        )}

        {/* অ্যাকশন */}
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          {canSend && (
            <Link href={`/transfers/new?req=${id}`} className="btn-primary bg-violet-600 px-4 py-2 hover:bg-violet-700">
              📦 {nothingSent ? (bn ? "বই পাঠান (ট্রান্সফার তৈরি)" : "Send books (create transfer)") : bn ? "বাকিটা পাঠান" : "Send the rest"}
            </Link>
          )}
          <a href={`/print/requisition/${id}?size=a4`} target="_blank" rel="noreferrer" className="btn-outline bg-white">
            🖨 {bn ? "প্রিন্ট / পিকিং লিস্ট" : "Print / picking list"}
          </a>
          {share && <WhatsAppButton text={share.text} phones={share.phones} lang={lang} images={share.images} fileName={share.fileName} />}
          <span className="ml-auto" />
          {open && nothingSent && asSupplier && (
            <form action={setRequisitionStatus.bind(null, id)} className="flex items-center gap-1">
              <input type="hidden" name="do" value="reject" />
              <input name="note" className="input w-56 py-1.5 text-sm" placeholder={bn ? "প্রত্যাখ্যানের কারণ (ঐচ্ছিক)" : "Reason (optional)"} />
              <ConfirmButton message={bn ? "এই চাহিদা প্রত্যাখ্যান করবেন?" : "Reject this requisition?"}>{bn ? "✖ প্রত্যাখ্যান" : "✖ Reject"}</ConfirmButton>
            </form>
          )}
          {open && nothingSent && asRequester && (
            <form action={setRequisitionStatus.bind(null, id)}>
              <input type="hidden" name="do" value="cancel" />
              <ConfirmButton message={bn ? "রিকুইজিশন বাতিল করবেন?" : "Cancel this requisition?"}>{bn ? "বাতিল করুন" : "Cancel"}</ConfirmButton>
            </form>
          )}
          {open && !nothingSent && remaining > 0.0005 && (asRequester || asSupplier) && (
            <form action={setRequisitionStatus.bind(null, id)}>
              <input type="hidden" name="do" value="close" />
              <ConfirmButton message={bn ? "বাকি বইগুলো আর লাগবে না — রিকুইজিশন বন্ধ করবেন?" : "Close — the rest is not needed?"}>
                {bn ? "বন্ধ করুন (বাকিটা লাগবে না)" : "Close (rest not needed)"}
              </ConfirmButton>
            </form>
          )}
          {!open && (asRequester || asSupplier) && (
            <form action={setRequisitionStatus.bind(null, id)}>
              <input type="hidden" name="do" value="reopen" />
              <button className="btn-outline">{bn ? "↺ আবার খুলুন" : "↺ Reopen"}</button>
            </form>
          )}
        </div>
      </div>

      {/* বইয়ের তালিকা */}
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>{bn ? "বই" : "Item"}</th>
              <th className="text-right">{bn ? "চাওয়া" : "Requested"}</th>
              <th className="text-right">{bn ? "পাঠানো" : "Sent"}</th>
              <th className="text-right">{bn ? "গৃহীত" : "Received"}</th>
              <th className="text-right">{bn ? "বাকি" : "Remaining"}</th>
              <th className="text-right">
                {r.sup_wh}
                <div className="text-[10px] font-normal">{bn ? "(এখনকার স্টক)" : "(stock now)"}</div>
              </th>
              <th className="text-right">
                {r.req_wh}
                <div className="text-[10px] font-normal">{bn ? "(এখনকার স্টক)" : "(stock now)"}</div>
              </th>
              <th>{bn ? "নোট" : "Note"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const rem = Math.max(0, l.qty - l.sent);
              const short = open && rem > 0 && l.sup_stock < rem;
              return (
                <tr key={l.id}>
                  <td className="text-gray-400">{i + 1}</td>
                  <td>
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-gray-500">{[l.sku, l.publisher, l.author].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="text-right font-semibold tabular-nums">{fq(l.qty)}</td>
                  <td className="text-right tabular-nums text-sky-700">{l.sent ? fq(l.sent) : ""}</td>
                  <td className="text-right tabular-nums text-emerald-700">{l.recv ? fq(l.recv) : ""}</td>
                  <td className={`text-right font-semibold tabular-nums ${rem > 0 ? "text-amber-700" : "text-gray-300"}`}>{rem > 0 ? fq(rem) : "✓"}</td>
                  <td className={`text-right tabular-nums ${short ? "font-semibold text-red-600" : "text-gray-600"}`} title={short ? (bn ? "বাকির চেয়ে স্টক কম" : "Less than remaining") : ""}>
                    {fq(l.sup_stock)}
                  </td>
                  <td className="text-right tabular-nums text-gray-600">{fq(l.req_stock)}</td>
                  <td className="text-xs text-gray-600">{l.note}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 font-semibold">
              <td colSpan={2} className="px-3 py-2 text-right">
                {bn ? "মোট" : "Total"} ({lines.length})
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{fq(r.req_qty)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-sky-700">{fq(r.sent_qty)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{fq(r.recv_qty)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-amber-700">{fq(remaining)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* যুক্ত ট্রান্সফার */}
      <div className="card">
        <h2 className="mb-2 font-semibold">{bn ? "এই চাহিদার জন্য পাঠানো ট্রান্সফার" : "Transfers for this requisition"}</h2>
        {trs.length === 0 ? (
          <p className="text-sm text-gray-500">{bn ? "এখনো কিছু পাঠানো হয়নি।" : "Nothing sent yet."}</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {trs.map((t) => {
              const s = TS[t.status] ?? [t.status, t.status, "bg-gray-100"];
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                  <Link href={`/transfers/${t.id}`} className="font-mono font-semibold text-brand hover:underline">
                    {docNo("T", Number(t.id))}
                  </Link>
                  <span className="text-gray-600">{fmtDate(t.doc_date, lang)}</span>
                  <span className="tabular-nums">
                    {fq(t.qty)} {bn ? "কপি" : "pcs"}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s[2]}`}>{bn ? s[0] : s[1]}</span>
                  {t.received_date && <span className="text-xs text-gray-500">{fmtDate(t.received_date, lang)}</span>}
                  <span className="text-xs text-gray-400">{t.by ?? ""}</span>
                  {t.status === "pending" && asRequester && (
                    <Link href={`/transfers/${t.id}/receive`} className="ml-auto btn-primary px-3 py-1 text-xs">
                      📥 {bn ? "গ্রহণ করুন" : "Receive"}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
