import { CoLogo } from "@/components/print/CoLogo";
import { notFound } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { REQ_STATES, reqLines, reqNo, reqSummarySql, type ReqRow } from "@/lib/requisition";
import { requisitionShare } from "@/lib/share";
import { Barcode, PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "Print requisition" };

/**
 * রিকুইজিশন প্রিন্ট — যার কাছে চাওয়া হয়েছে তার পিকিং লিস্ট হিসেবেও কাজে লাগে
 *  size=a4 | pos · rem=1 → শুধু বাকি থাকা বই
 */
export default async function PrintRequisition({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string; auto?: string; rem?: string }> }) {
  const user = await requireUser();
  if (!user.perms.has("requisitions.create") && !user.perms.has("requisitions.approve")) notFound();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "pos" ? "pos" : "a4";
  const onlyRem = sp.rem === "1";
  const { lang } = await getT();
  const bn = lang === "bn";

  const res = await db.execute(reqSummarySql(sql`r.id = ${id}`));
  const r = res.rows[0] as ReqRow | undefined;
  if (!r) notFound();
  const all = await reqLines(id, r.req_warehouse_id, r.supply_warehouse_id);
  const lines = onlyRem ? all.filter((l) => l.qty - l.sent > 0.0005) : all;
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const company = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const share = sp.auto === "1" ? null : await requisitionShare(id, lang);
  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const fq = (v: number) => dig(String(+v.toFixed(3)));
  const no = reqNo(id);
  const st = REQ_STATES[r.state];
  const anySent = all.some((l) => l.sent > 0);
  const total = lines.reduce((a, l) => a + (onlyRem ? Math.max(0, l.qty - l.sent) : l.qty), 0);

  const css = `
    @page { size: ${size === "pos" ? "80mm auto" : "A4"}; margin: ${size === "pos" ? "0" : "12mm"}; }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
    .pos { width: 80mm; padding: 4mm 4mm 6mm; font-size: 12px; line-height: 1.35; }
    .a4 { width: 210mm; min-height: 297mm; padding: 14mm; font-size: 13px; line-height: 1.45; }
    .c { text-align: center } .r { text-align: right } .b { font-weight: 700 }
    .dash { border-top: 1px dashed #000; margin: 5px 0 }
    .pos table { width: 100%; border-collapse: collapse } .pos td { padding: 1px 0; vertical-align: top }
    table.items { width: 100%; border-collapse: collapse; margin-top: 10px }
    table.items th { background: #f1f3f5; border: 1px solid #bbb; padding: 6px; font-size: 12px; text-align: left }
    table.items td { border: 1px solid #bbb; padding: 5px 6px; vertical-align: top }
    .box { border: 1.5px solid #000; width: 16px; height: 16px; display: inline-block }
    .wh { border: 1px solid #555; padding: 6px 10px; flex: 1 }
    .wh .h { font-size: 11px; color: #444 }
    .barcode { max-width: 100%; height: auto }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap; font-family: inherit }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    .pbtn-on { background: #e7f1ff; border-color: #0d6efd; color: #0d6efd }
    @media print {
      html, body { background: #fff !important; }
      .pbar { display: none !important; }
      .sheet { margin: 0 !important; box-shadow: none !important; }
      .a4 { width: auto; min-height: 0; padding: 0; }
    }`;
  const q = (o: Record<string, string>) => `/print/requisition/${id}?${new URLSearchParams({ size, ...(onlyRem ? { rem: "1" } : {}), ...o })}`;
  const bar = (
    <PrintBar
      auto={sp.auto === "1"}
      lang={lang}
      share={share}
      links={[
        { href: q({ size: "a4" }), label: "📄 A4", active: size === "a4" },
        { href: q({ size: "pos" }), label: bn ? "🧾 ৮০ মিমি" : "🧾 80mm", active: size === "pos" },
        ...(anySent ? [{ href: onlyRem ? `/print/requisition/${id}?size=${size}` : q({ rem: "1" }), label: onlyRem ? (bn ? "✓ শুধু বাকি" : "✓ Remaining only") : bn ? "শুধু বাকি" : "Remaining only", active: onlyRem }] : []),
      ]}
    />
  );

  if (size === "pos") {
    return (
      <>
        <style>{css}</style>
        {bar}
        <div className="sheet pos">
          <CoLogo src={co?.logoUrl} h={40} />
          <div className="c b" style={{ fontSize: 15 }}>{company}</div>
          <div className="c b">{bn ? "রিকুইজিশন (চাহিদাপত্র)" : "REQUISITION"}</div>
          <div className="c">{no}{r.priority === "urgent" ? (bn ? " · জরুরি" : " · URGENT") : ""}</div>
          <div className="dash" />
          <table>
            <tbody>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{fmtDate(r.doc_date, lang)}</td></tr>
              <tr><td>{bn ? "যার কাছে" : "From"}</td><td className="r b">{r.sup_wh}</td></tr>
              <tr><td>{bn ? "যে শাখা চায়" : "To"}</td><td className="r b">{r.req_wh}</td></tr>
              {r.needed_by && <tr><td>{bn ? "লাগবে" : "Need by"}</td><td className="r">{fmtDate(r.needed_by, lang)}</td></tr>}
            </tbody>
          </table>
          <div className="dash" />
          <table>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id}>
                  <td>{dig(String(i + 1))}. {l.name}{l.note && <div style={{ fontSize: 10, fontStyle: "italic" }}>({l.note})</div>}</td>
                  <td className="r b" style={{ whiteSpace: "nowrap", paddingLeft: 6 }}>{fq(onlyRem ? Math.max(0, l.qty - l.sent) : l.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="dash" />
          <div className="b r">{bn ? "মোট" : "Total"}: {fq(total)}</div>
          {r.note && <div style={{ marginTop: 4 }}>{r.note}</div>}
          <div className="c" style={{ marginTop: 6 }}><Barcode value={no} height={28} /></div>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{css}</style>
      {bar}
      <div className="sheet a4">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 8 }}>
          <div>
            <CoLogo src={co?.logoUrl} h={64} center={false} />
            <div className="b" style={{ fontSize: 22 }}>{company}</div>
            {co?.phone && <div>{bn ? "ফোন: " : "Phone: "}{co.phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 19 }}>{bn ? "রিকুইজিশন (চাহিদাপত্র)" : "REQUISITION"}</div>
            <Barcode value={no} height={34} />
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <div className="wh">
            <div className="h">{bn ? "যার কাছে চাওয়া (পাঠাবে)" : "REQUESTED FROM (sends)"}</div>
            <div className="b" style={{ fontSize: 15 }}>{r.sup_wh}</div>
          </div>
          <div style={{ alignSelf: "center", fontSize: 20 }}>→</div>
          <div className="wh" style={{ border: "2px solid #000" }}>
            <div className="h">{bn ? "যে শাখা চাইছে (পাবে)" : "REQUESTED BY (receives)"}</div>
            <div className="b" style={{ fontSize: 15 }}>{r.req_wh}</div>
          </div>
          <table style={{ fontSize: 12 }}>
            <tbody>
              <tr><td>{bn ? "নং" : "No"}:</td><td className="b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}:</td><td>{fmtDate(r.doc_date, lang)}</td></tr>
              {r.needed_by && <tr><td>{bn ? "লাগবে" : "Need by"}:</td><td className="b">{fmtDate(r.needed_by, lang)}</td></tr>}
              <tr><td>{bn ? "অবস্থা" : "Status"}:</td><td>{bn ? st.bn : st.en}{r.priority === "urgent" ? (bn ? " · জরুরি" : " · URGENT") : ""}</td></tr>
            </tbody>
          </table>
        </div>
        {r.note && <p style={{ marginTop: 8 }}>{bn ? "বিবরণ: " : "Note: "}{r.note}</p>}
        {onlyRem && <p style={{ marginTop: 4, fontWeight: 700 }}>{bn ? "* শুধু যেগুলো এখনো পাঠানো বাকি" : "* Remaining items only"}</p>}

        <table className="items">
          <thead>
            <tr>
              <th style={{ width: 34, textAlign: "center" }}>#</th>
              <th>{bn ? "বই" : "Item"}</th>
              <th style={{ width: 70, textAlign: "center" }}>{bn ? "চাওয়া" : "Req."}</th>
              {anySent && !onlyRem && <th style={{ width: 70, textAlign: "center" }}>{bn ? "পাঠানো" : "Sent"}</th>}
              {anySent && <th style={{ width: 70, textAlign: "center" }}>{bn ? "বাকি" : "Left"}</th>}
              <th style={{ width: 80, textAlign: "center" }}>{bn ? "দেওয়া হলো" : "Given"}</th>
              <th style={{ width: 34, textAlign: "center" }}>✓</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id}>
                <td className="c">{dig(String(i + 1))}</td>
                <td>
                  <div className="b">{l.name}</div>
                  <div style={{ fontSize: 11, color: "#555" }}>{[l.sku, l.publisher, l.author].filter(Boolean).join(" · ")}</div>
                  {l.note && <div style={{ fontSize: 11, fontStyle: "italic" }}>({l.note})</div>}
                </td>
                <td className="c b">{fq(l.qty)}</td>
                {anySent && !onlyRem && <td className="c">{l.sent ? fq(l.sent) : ""}</td>}
                {anySent && <td className="c b">{fq(Math.max(0, l.qty - l.sent))}</td>}
                <td />
                <td className="c"><span className="box" /></td>
              </tr>
            ))}
            <tr>
              <td colSpan={2} className="r b">{bn ? `মোট (${dig(String(lines.length))} রকম বই)` : `Total (${lines.length} titles)`}</td>
              <td className="c b">{fq(onlyRem ? lines.reduce((a, l) => a + l.qty, 0) : total)}</td>
              {anySent && !onlyRem && <td className="c">{fq(lines.reduce((a, l) => a + l.sent, 0))}</td>}
              {anySent && <td className="c b">{fq(lines.reduce((a, l) => a + Math.max(0, l.qty - l.sent), 0))}</td>}
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 60 }}>
          <div className="c" style={{ borderTop: "1px solid #000", width: 170, paddingTop: 4 }}>
            {bn ? "চাহিদাকারী" : "Requested by"}
            <div style={{ fontSize: 11, color: "#555" }}>{r.by ?? ""}</div>
          </div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 170, paddingTop: 4 }}>{bn ? "অনুমোদন / প্রেরক" : "Approved / sent by"}</div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 170, paddingTop: 4 }}>{bn ? "গ্রহণকারী" : "Received by"}</div>
        </div>
      </div>
    </>
  );
}
