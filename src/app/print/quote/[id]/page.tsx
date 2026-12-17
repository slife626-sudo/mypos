import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, productionQuotes } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/docs";
import { num } from "@/lib/production-calc";
import { cleanLines, cleanOpts, otherQtys, qn, qtNo, quoteCalc, rateAt, type QBase, type QShape } from "@/lib/quote-calc";
import { CoLogo } from "@/components/print/CoLogo";
import { PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "কোটেশন" };

/** ক্লায়েন্টের কোটেশন: এখানে নিজের খরচ বা লাভ কখনো দেখানো হয় না */
export default async function PrintQuote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ auto?: string }> }) {
  await requirePerm("production.quote");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || id > 2e9) notFound();
  const [[r], [co]] = await Promise.all([
    db.select({ q: productionQuotes, name: customers.name, phone: customers.phone, address: customers.address }).from(productionQuotes).leftJoin(customers, eq(customers.id, productionQuotes.customerId)).where(eq(productionQuotes.id, id)),
    db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1),
  ]);
  if (!r || r.q.kind !== "client") notFound();
  const { q } = r;
  const opts = cleanOpts(q.opts).opts;
  const base: QBase = { shape: q.shape as QShape, qty: q.qty, pages: q.pages, formaPages: q.formaPages, lines: cleanLines(q.lines).lines, opts };
  const c = quoteCalc(base);
  const tk = (n: number, d = 2) => `৳ ${n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
  const rows = (opts.showOthers ? otherQtys(base) : [q.qty]).map((n) => (n === q.qty ? { n, unit: c.unitPrice, total: c.price } : { n, unit: rateAt(base, n), total: rateAt(base, n) * n }));
  const css = `
    @page { size: A4; margin: 14mm; }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); width: 210mm; padding: 14mm; font-size: 14px; line-height: 1.5 }
    .sheet table { width: 100%; border-collapse: collapse; margin-top: 16px }
    .sheet th { background: #f1f3f5; border: 1px solid #bbb; padding: 7px; text-align: left; print-color-adjust: exact; -webkit-print-color-adjust: exact }
    .sheet td { border: 1px solid #bbb; padding: 7px; vertical-align: top }
    .r { text-align: right !important } .b { font-weight: 700 }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    @media print { html, body { background: #fff !important } .pbar { display: none !important } .sheet { margin: 0 !important; box-shadow: none !important; width: auto; padding: 0 } }`;
  return (
    <>
      <style>{css}</style>
      <PrintBar auto={(await searchParams).auto === "1"} lang="bn" share={null} links={[]} />
      <div className="sheet">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 10 }}>
          <div>
            <CoLogo src={co?.logoUrl} h={56} center={false} />
            <div className="b" style={{ fontSize: 20 }}>{co?.nameBn || co?.name || ""}</div>
            {co?.address && <div>{co.address}</div>}
            {co?.phone && <div>ফোন: {co.phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 24 }}>কোটেশন</div>
            <div>{qtNo(id)}</div>
            <div>{fmtDate(q.docDate, "bn")}</div>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <div>বরাবর</div>
          <div className="b" style={{ fontSize: 16 }}>{r.name ?? q.customerName ?? "—"}</div>
          {(r.phone ?? q.customerPhone) && <div>{r.phone ?? q.customerPhone}</div>}
          {r.address && <div>{r.address}</div>}
        </div>
        <div style={{ marginTop: 14 }}>
          <div className="b" style={{ fontSize: 17 }}>{q.title}</div>
          {q.spec && <div style={{ whiteSpace: "pre-line" }}>{q.spec}</div>}
          {opts.geo && !/মাপ/.test(q.spec ?? "") && qn(opts.geo.w) > 0 && qn(opts.geo.h) > 0 && <div>মাপ: {opts.geo.w} × {opts.geo.h} ইঞ্চি</div>}
          {q.shape === "book" && q.pages > 0 && <div>পৃষ্ঠা: {num(q.pages)}</div>}
        </div>
        <table>
          <thead><tr><th className="r">পরিমাণ</th><th className="r">প্রতি কপি</th><th className="r">মোট টাকা</th></tr></thead>
          <tbody>{rows.map((x) => <tr key={x.n} className={rows.length > 1 && x.n === q.qty ? "b" : ""}><td className="r">{num(x.n)}</td><td className="r">{tk(x.unit)}</td><td className="r">{tk(x.total)}</td></tr>)}</tbody>
        </table>
        {qn(opts.validDays) > 0 && <p style={{ marginTop: 14 }}>এই দর {num(qn(opts.validDays))} দিন পর্যন্ত বহাল থাকবে।</p>}
        {q.note && <p style={{ marginTop: 8, whiteSpace: "pre-line" }}>{q.note}</p>}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 70 }}><div style={{ borderTop: "1px solid #000", paddingTop: 4, minWidth: 180, textAlign: "center" }}>অনুমোদিত স্বাক্ষর</div></div>
      </div>
    </>
  );
}
