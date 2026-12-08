import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, sales, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { shipFromRow } from "@/lib/shipping";
import { saleShare } from "@/lib/share";
import { Flash } from "@/components/Flash";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { updateShipping } from "../actions";
import { ShipEditForm } from "./ShipEditForm";

export const metadata = { title: "Challan" };

/** একটা চালান: প্রিন্ট (ইনভয়েস / ডেলিভারি চালান / ৮০ মিমি), WhatsApp, প্রাপক ও প্রেরক বদলানো */
export default async function ChallanView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("sales.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const [row] = await db
    .select({
      s: sales,
      customer: customers.name,
      cPhone: customers.phone,
      cAddr: customers.address,
      wh: warehouses.name,
      whAddr: warehouses.address,
      company: companies.name,
      companyBn: companies.nameBn,
      companyPhone: companies.phone,
      companyAddr: companies.address,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .where(eq(sales.id, id));
  if (!row) notFound();
  const s = row.s;
  const qr = await db.execute(sql`select count(*)::int as n, coalesce(sum(qty), 0)::float as q from sale_lines where sale_id = ${id}`);
  const cnt = qr.rows[0] as { n: number; q: number };
  const no = docNo("S", s.id, s.legacyNo);
  const voided = s.status !== "posted";
  const canEdit = !voided && (user.perms.has("sales.create") || user.perms.has("sales.modify"));
  const company = bn && row.companyBn ? row.companyBn : row.company;
  const sender = { name: company, phone: row.companyPhone, address: row.whAddr || row.companyAddr };
  const share = await saleShare(id, lang, "challan");
  const invShare = await saleShare(id, lang, "invoice");
  const btn = "btn-outline bg-white";

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/challans" className="text-sm text-brand hover:underline">
          ← {bn ? "চালান তালিকা" : "Challans"}
        </Link>
        <Link href={`/sales/${id}`} className="ml-auto text-sm text-brand hover:underline">
          {bn ? "বিক্রয় দেখুন ↗" : "View sale ↗"}
        </Link>
      </div>
      {sp.ok && <Flash ok={bn ? "প্রাপক / প্রেরকের তথ্য সেভ হয়েছে" : "Shipping info saved"} />}

      <div className="card space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-lg font-bold">
              {bn ? "চালান" : "Challan"} <span className="font-mono">{no}</span>
              {voided && <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-sm text-red-700">{bn ? "বাতিল" : "VOID"}</span>}
            </div>
            <div className="text-sm text-gray-600">
              {fmtDate(s.docDate, lang)} · {row.wh} · {cnt.n} {bn ? "রকম বই" : "titles"}, {+Number(cnt.q).toFixed(3)} {bn ? "কপি" : "pcs"} · ৳{" "}
              {Number(s.total).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
            <div className="text-[11px] text-gray-500">{bn ? "বিল প্রাপক (হিসাব এই নামে)" : "Bill to (account)"}</div>
            <div className="font-semibold">{row.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in")}</div>
            {row.cPhone && <div className="text-gray-600">{row.cPhone}</div>}
            {row.cAddr && <div className="max-w-[260px] text-xs text-gray-600">{row.cAddr}</div>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          <a href={`/print/sale/${id}?size=a4`} target="_blank" rel="noreferrer" className={btn}>
            📄 {bn ? "ইনভয়েস (A4)" : "Invoice (A4)"}
          </a>
          <a href={`/print/sale/${id}?size=challan`} target="_blank" rel="noreferrer" className="btn-primary bg-teal-600 hover:bg-teal-700">
            🚚 {bn ? "ডেলিভারি চালান" : "Delivery challan"}
          </a>
          <a href={`/print/sale/${id}?size=pos`} target="_blank" rel="noreferrer" className={btn}>
            🧾 {bn ? "রিসিট (৮০ মিমি)" : "Receipt (80mm)"}
          </a>
          <span className="mx-1 h-6 w-px bg-gray-200" />
          {invShare && <WhatsAppButton text={invShare.text} phones={invShare.phones} lang={lang} images={invShare.images} fileName={invShare.fileName} title={bn ? "ইনভয়েস WhatsApp-এ পাঠান" : "Send invoice on WhatsApp"} buttonLabel={bn ? "ইনভয়েস" : "Invoice"} />}
          {share && (
            <WhatsAppButton
              text={share.text}
              phones={share.phones}
              lang={lang}
              images={share.images}
              fileName={share.fileName}
              title={bn ? "ডেলিভারি চালান WhatsApp-এ পাঠান" : "Send delivery challan on WhatsApp"}
              buttonLabel={bn ? "চালান" : "Challan"}
            />
          )}
        </div>
      </div>

      {canEdit ? (
        <div className="card">
          <h2 className="mb-2 font-semibold">{bn ? "ডেলিভারি চালানের প্রাপক ও প্রেরক" : "Delivery challan: recipient & sender"}</h2>
          <ShipEditForm action={updateShipping.bind(null, id)} initial={shipFromRow(s)} lang={lang} sender={sender} />
        </div>
      ) : (
        <div className="card text-sm text-gray-600">{voided ? (bn ? "বাতিল ইনভয়েসের তথ্য বদলানো যায় না।" : "Voided invoice cannot be changed.") : bn ? "বদলানোর অনুমতি নেই।" : "No permission to edit."}</div>
      )}
    </div>
  );
}
