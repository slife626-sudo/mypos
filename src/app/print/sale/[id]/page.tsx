import { CoLogo } from "@/components/print/CoLogo";
import { payMethods } from "@/lib/pay-methods";
import { readSplit, splitText } from "@/lib/pay-split";
import { loadSplit } from "@/lib/pay-split-server";
import { parcelsOf } from "@/lib/courier";
import { REBOOK } from "@/lib/courier-shared";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, saleLines, saleReturns, sales, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { barcodeDescs, docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { Barcode, PrintBar } from "@/components/print/PrintTools";
import { A4Lines, A4Summary, A4_CSS, type A4Row } from "@/components/print/A4Lines";
import { saleShare } from "@/lib/share";

export const metadata = { title: "Print invoice" };


/**
 * বিক্রয়ের রিসিট / চালান প্রিন্ট (মেনু ছাড়া আলাদা পেইজ)
 *  size=pos → ৮০ মিমি থার্মাল রিসিট, size=a4 → A4 ইনভয়েস
 *  size=challan → A4 ডেলিভারি চালান (দাম ছাড়া; প্রেরক ও প্রাপক)
 *  auto=1 → খুলেই প্রিন্ট ডায়ালগ
 */
export default async function PrintSale({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string; auto?: string }> }) {
  await requirePerm("sales.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "a4" ? "a4" : sp.size === "challan" ? "challan" : "pos";
  const { lang } = await getT();
  const bn = lang === "bn";

  const [row] = await db
    .select({
      s: sales,
      customer: customers.name,
      customerPhone: customers.phone,
      customerAddress: customers.address,
      warehouse: warehouses.name,
      warehouseAddress: warehouses.address,
      company: companies.name,
      companyBn: companies.nameBn,
      companyPhone: companies.phone,
      companyAddress: companies.address,
      companyLogo: companies.logoUrl,
      createdBy: users.fullName,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .leftJoin(users, eq(users.id, sales.createdBy))
    .where(eq(sales.id, id));
  if (!row) notFound();
  const s = row.s;
  const [lines, returns] = await Promise.all([
    db.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(asc(saleLines.id)),
    db.select().from(saleReturns).where(eq(saleReturns.saleId, id)),
  ]);
  const [info, bdesc] = await Promise.all([itemInfo(lines.map((l) => l.itemId)), barcodeDescs(lines)]);
  // সরাসরি প্রিন্টের (auto) সময় WhatsApp লাগে না
  const share = sp.auto === "1" ? null : await saleShare(id, lang, size === "challan" ? "challan" : "invoice");

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (v: string | number) => dig(Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const no = docNo("S", s.id, s.legacyNo);
  const total = Number(s.total), paid = Number(s.paid), due = total - paid;
  const retTotal = returns.reduce((a, r) => a + Number(r.total), 0);
  // একই কাজের ধাপ ভাঙা বিল (সব লাইনে একই আইটেম আর একই কপি): মোট কপি ওই সংখ্যাই, যোগফল নয়
  const sameJob = lines.length > 1 && lines.every((l) => l.itemId === lines[0].itemId && Number(l.qty) === Number(lines[0].qty));
  const qtySum = sameJob ? Number(lines[0].qty) : lines.reduce((a, l) => a + Number(l.qty), 0);
  const a4rows: A4Row[] = lines.map((l) => {
    const it = info.get(l.itemId);
    return {
      key: l.id,
      name: it?.name ?? "",
      // প্রকাশনী, আর একাধিক বারকোডের বইয়ে কোনটা (যেমন হার্ডকভার)
      sub: [it?.publisher, bdesc.get(`${l.itemId}|${l.barcode}`)].filter(Boolean).join(" · ") || null,
      remarks: l.remarks,
      qty: Number(l.qty),
      unit: it?.unit,
      price: Number(l.unitPrice),
      disc: Number(l.discount),
    };
  });
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }).format(s.createdAt);
  const company = bn && row.companyBn ? row.companyBn : row.company;
  const addr = row.warehouseAddress || row.companyAddress;
  const phone = row.companyPhone;
  const voided = s.status === "void";
  const pms = await payMethods(lang);
  const mName = (v: string) => pms.find((m) => m.v === v)?.label ?? v;
  // একাধিক মাধ্যম হলে: "নগদ ক্যাশ ৳10 + বিকাশ ৳5"
  const paySp = readSplit(await loadSplit("sales", s.id));
  // Steadfast-এ পাঠানো থাকলে চালানে ট্র্যাকিং কোড
  const track = (await parcelsOf(s.id)).find((p) => p.tracking_code && !REBOOK.includes(p.status))?.tracking_code ?? null;
  const method = paySp ? splitText(paySp, mName, (a) => `৳${a.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`) : mName(s.paymentMethod);
  const customer = row.customer ?? (bn ? "নগদ কাস্টমার" : "Walk-in customer");

  const css = `
    @page { size: ${size === "pos" ? "80mm auto" : "A4"}; margin: ${size === "pos" ? "0" : "12mm"}; }
    .party { border: 1px solid #555; padding: 8px 10px; flex: 1; min-width: 0 }
    .party .h { font-size: 11px; color: #444; border-bottom: 1px solid #ccc; padding-bottom: 2px; margin-bottom: 4px; letter-spacing: .3px }
    .party.to { border: 2px solid #000 }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
    .pos { width: 80mm; padding: 4mm 4mm 6mm; font-size: 12px; line-height: 1.35; }
    .a4 { width: 210mm; min-height: 297mm; padding: 14mm; font-size: 13px; line-height: 1.45; }
    .c { text-align: center } .r { text-align: right } .b { font-weight: 700 }
    .dash { border-top: 1px dashed #000; margin: 5px 0 }
    .pos table { width: 100%; border-collapse: collapse }
    .pos td { padding: 1px 0; vertical-align: top }
    .a4 table.items { width: 100%; border-collapse: collapse; margin-top: 10px }
    .a4 table.items th { background: #f1f3f5; border: 1px solid #ccc; padding: 6px; font-size: 12px; text-align: left }
    .a4 table.items td { border: 1px solid #ccc; padding: 6px }
    .tot td { padding: 3px 6px }
    .void { border: 2px solid #c00; color: #c00; display: inline-block; padding: 2px 10px; font-weight: 700; transform: rotate(-4deg); margin-top: 4px }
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

  const bar = (
    <PrintBar
      auto={sp.auto === "1"}
      lang={lang}
      share={share}
      links={[
        { href: `/print/sale/${id}?size=pos`, label: bn ? "🧾 রিসিট (৮০ মিমি)" : "🧾 Receipt (80mm)", active: size === "pos" },
        { href: `/print/sale/${id}?size=a4`, label: bn ? "📄 ইনভয়েস (A4)" : "📄 Invoice (A4)", active: size === "a4" },
        { href: `/print/sale/${id}?size=challan`, label: bn ? "🚚 ডেলিভারি চালান" : "🚚 Delivery challan", active: size === "challan" },
      ]}
    />
  );

  if (size === "pos") {
    return (
      <>
        <style>{css + A4_CSS}</style>
        {bar}
        <div className="sheet pos">
          <div className="c">
            <CoLogo src={row.companyLogo} h={40} />
            <div className="b" style={{ fontSize: 16 }}>{company}</div>
            <div>{row.warehouse}</div>
            {addr && <div>{addr}</div>}
            {phone && <div>{bn ? "ফোন: " : "Phone: "}{phone}</div>}
          </div>
          <div className="dash" />
          <div className="c b">{bn ? "বিক্রয় রিসিট" : "SALES RECEIPT"}</div>
          {voided && <div className="c"><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
          <table>
            <tbody>
              <tr><td>{bn ? "রিসিট নং" : "No"}</td><td className="r b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{fmtDate(s.docDate, lang)} {dig(time)}</td></tr>
              <tr><td>{bn ? "কাস্টমার" : "Customer"}</td><td className="r">{customer}</td></tr>
              {row.customerPhone && <tr><td>{bn ? "ফোন" : "Phone"}</td><td className="r">{row.customerPhone}</td></tr>}
            </tbody>
          </table>
          <div className="dash" />
          <table>
            <tbody>
              {lines.map((l, i) => {
                const it = info.get(l.itemId);
                return (
                  <tr key={l.id}>
                    <td>
                      {dig(String(i + 1))}. {it?.name}
                      {l.remarks && <div style={{ fontSize: 10, fontStyle: "italic" }}>({l.remarks})</div>}
                      <div style={{ color: "#333" }}>
                        {dig(prettyQty(l.qty))} × {tk(l.unitPrice)}
                        {Number(l.discount) ? ` − ${tk(l.discount)}` : ""}
                      </div>
                    </td>
                    <td className="r" style={{ whiteSpace: "nowrap", paddingLeft: 6 }}>{tk(l.lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="dash" />
          <table>
            <tbody>
              <tr><td>{bn ? `সাবটোটাল (${dig(String(+qtySum.toFixed(2)))} কপি)` : `Subtotal (${+qtySum.toFixed(2)} pcs)`}</td><td className="r">{tk(s.subtotal)}</td></tr>
              {Number(s.discount) - Number(s.roundOff) > 0.004 && <tr><td>{bn ? "ছাড়" : "Discount"}</td><td className="r">− {tk(Number(s.discount) - Number(s.roundOff))}</td></tr>}
              {Number(s.serviceCharge) > 0 && <tr><td>{bn ? "সার্ভিস চার্জ" : "Service charge"}</td><td className="r">+ {tk(s.serviceCharge)}</td></tr>}
              {Number(s.roundOff) > 0 && <tr><td>{bn ? "ভাংতি ছাড়" : "Rounding"}</td><td className="r">− {tk(s.roundOff)}</td></tr>}
              <tr className="b" style={{ fontSize: 14 }}><td>{bn ? "সর্বমোট" : "TOTAL"}</td><td className="r">৳ {tk(total)}</td></tr>
              <tr><td>{bn ? "পরিশোধ" : "Paid"} ({method})</td><td className="r">{tk(paid)}</td></tr>
              {due > 0.004 && <tr className="b"><td>{bn ? "বাকি" : "Due"}</td><td className="r">{tk(due)}</td></tr>}
              {retTotal > 0 && <tr><td>{bn ? "ফেরত" : "Returned"}</td><td className="r">− {tk(retTotal)}</td></tr>}
            </tbody>
          </table>
          <div className="dash" />
          <div className="c" style={{ marginTop: 4 }}>
            <Barcode value={no} height={30} />
          </div>
          {s.note && <div className="c" style={{ marginTop: 4 }}>{s.note}</div>}
          <div className="c" style={{ marginTop: 6 }}>
            {bn ? "আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ!" : "Thank you for shopping with us!"}
            <div style={{ fontSize: 10, color: "#444" }}>
              {bn ? "বিক্রেতা: " : "Served by: "}{row.createdBy ?? "—"}
            </div>
          </div>
        </div>
      </>
    );
  }

  if (size === "challan") {
    const shipOn = Boolean(s.shipName || s.shipPhone || s.shipAddress);
    const to = shipOn
      ? { name: s.shipName || customer, phone: s.shipPhone, addr: s.shipAddress }
      : { name: customer, phone: row.customerPhone, addr: row.customerAddress };
    const from = { name: s.fromName || company, sub: s.fromName ? null : row.warehouse, phone: s.fromPhone || phone, addr: s.fromAddress || addr };
    const fq = (v: number) => dig(String(+v.toFixed(3)));
    return (
      <>
        <style>{css + A4_CSS}</style>
        {bar}
        <div className="sheet a4">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 8 }}>
            <div>
              <CoLogo src={row.companyLogo} h={64} center={false} />
              <div className="b" style={{ fontSize: 22 }}>{company}</div>
              {phone && <div>{bn ? "ফোন: " : "Phone: "}{phone}</div>}
            </div>
            <div className="r">
              <div className="b" style={{ fontSize: 20 }}>{bn ? "ডেলিভারি চালান" : "DELIVERY CHALLAN"}</div>
              <Barcode value={no} height={36} />
              {voided && <div><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
            </div>
          </div>

          <div style={{ display: "flex", gap: 12, marginTop: 12, alignItems: "stretch" }}>
            <div className="party">
              <div className="h">{bn ? "প্রেরক" : "FROM (SENDER)"}</div>
              <div className="b" style={{ fontSize: 15 }}>{from.name}</div>
              {from.sub && <div>{from.sub}</div>}
              {from.addr && <div>{from.addr}</div>}
              {from.phone && <div>{bn ? "মোবাইল: " : "Mobile: "}{from.phone}</div>}
            </div>
            <div className="party to" style={{ flex: 1.3 }}>
              <div className="h">{bn ? "🚚 শিপিং / প্রাপক" : "🚚 SHIP TO (RECIPIENT)"}</div>
              <div className="b" style={{ fontSize: 17 }}>{to.name}</div>
              {to.phone && <div className="b" style={{ fontSize: 15 }}>{bn ? "মোবাইল: " : "Mobile: "}{to.phone}</div>}
              {to.addr && <div style={{ fontSize: 14, whiteSpace: "pre-line" }}>{to.addr}</div>}
            </div>
          </div>

          <table className="tot" style={{ marginTop: 10, width: "100%", border: "1px solid #ccc" }}>
            <tbody>
              <tr>
                <td>{bn ? "চালান / ইনভয়েস নং" : "Ref / invoice no"}: <b>{no}</b></td>
                {track && <td>Steadfast: <b>{track}</b></td>}
                <td>{bn ? "তারিখ" : "Date"}: {fmtDate(s.docDate, lang)}</td>
                <td>{bn ? "ডেলিভারি তারিখ" : "Delivery date"}: <b>{s.shipDate ? fmtDate(s.shipDate, lang) : "—"}</b></td>
              </tr>
              {(s.shipNote || (shipOn && row.customer)) && (
                <tr>
                  <td colSpan={2}>{s.shipNote ? <>{bn ? "ডেলিভারি নোট" : "Delivery note"}: <b>{s.shipNote}</b></> : null}</td>
                  <td>{shipOn && row.customer ? <span style={{ color: "#555" }}>{bn ? "অর্ডারদাতা" : "Ordered by"}: {row.customer}</span> : null}</td>
                </tr>
              )}
            </tbody>
          </table>

          <table className="items">
            <thead>
              <tr>
                <th style={{ width: 36, textAlign: "center" }}>#</th>
                <th>{bn ? "বই" : "Item"}</th>
                <th style={{ width: 110, textAlign: "center" }}>{bn ? "সংখ্যা" : "Qty"}</th>
              </tr>
            </thead>
            <tbody>
              {a4rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="c">{dig(String(i + 1))}</td>
                  <td>
                    <div className="b">{r.name}</div>
                    {r.sub && <div style={{ fontSize: 11, color: "#555" }}>{r.sub}</div>}
                    {r.remarks && <div style={{ fontSize: 11, fontStyle: "italic" }}>({r.remarks})</div>}
                  </td>
                  <td className="c b">{fq(r.qty)}{r.unit && r.unit !== "pcs" ? ` ${r.unit}` : ""}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="r b">{bn ? `মোট (${dig(String(lines.length))} রকম বই)` : `Total (${lines.length} items)`}</td>
                <td className="c b" style={{ fontSize: 15 }}>{fq(qtySum)}</td>
              </tr>
            </tbody>
          </table>

          {s.note && <p style={{ marginTop: 10 }}>{bn ? "নোট: " : "Note: "}{s.note}</p>}
          <p style={{ marginTop: 10, fontSize: 12, color: "#444" }}>
            {bn ? "পণ্য বুঝে পেয়ে সংখ্যা মিলিয়ে স্বাক্ষর করুন। কোনো সমস্যা থাকলে উপরের নম্বরে যোগাযোগ করুন।" : "Please check the quantities on delivery and sign below."}
          </p>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 70 }}>
            <div className="c" style={{ borderTop: "1px solid #000", width: 200, paddingTop: 4 }}>
              {bn ? "প্রেরকের স্বাক্ষর" : "Sender signature"}
              <div style={{ fontSize: 11, color: "#555" }}>{row.createdBy ?? ""}</div>
            </div>
            <div className="c" style={{ borderTop: "1px solid #000", width: 200, paddingTop: 4 }}>{bn ? "গ্রহণকারীর স্বাক্ষর ও তারিখ" : "Receiver signature & date"}</div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{css + A4_CSS}</style>
      {bar}
      <div className="sheet a4">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 8 }}>
          <div>
            <CoLogo src={row.companyLogo} h={64} center={false} />
            <div className="b" style={{ fontSize: 22 }}>{company}</div>
            <div>{row.warehouse}</div>
            {addr && <div>{addr}</div>}
            {phone && <div>{bn ? "ফোন: " : "Phone: "}{phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 20 }}>{bn ? "চালান / ইনভয়েস" : "INVOICE"}</div>
            <Barcode value={no} height={36} />
            {voided && <div><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, marginTop: 10 }}>
          <div>
            <div style={{ color: "#555", fontSize: 12 }}>{bn ? "বিল প্রাপক" : "Bill to"}</div>
            <div className="b">{customer}</div>
            {row.customerPhone && <div>{row.customerPhone}</div>}
            {row.customerAddress && <div style={{ maxWidth: 320 }}>{row.customerAddress}</div>}
          </div>
          <table className="tot">
            <tbody>
              <tr><td>{bn ? "ইনভয়েস নং" : "Invoice no"}</td><td className="b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td>{fmtDate(s.docDate, lang)}, {dig(time)}</td></tr>
              <tr><td>{bn ? "পেমেন্ট" : "Payment"}</td><td>{method}</td></tr>
            </tbody>
          </table>
        </div>

        <A4Lines lang={lang} rows={a4rows} netLabel={bn ? "বিক্রয় মূল্য" : "Net price"} qtyTotal={qtySum} />
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <A4Summary lang={lang} rows={a4rows} extraDisc={Number(s.discount) - Number(s.roundOff)} roundOff={Number(s.roundOff)} charge={Number(s.serviceCharge)} paid={paid} returned={retTotal} />
        </div>

        {s.note && <p style={{ marginTop: 12 }}>{bn ? "নোট: " : "Note: "}{s.note}</p>}

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 70 }}>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>{bn ? "ক্রেতার স্বাক্ষর" : "Customer signature"}</div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>
            {bn ? "বিক্রেতার স্বাক্ষর" : "Authorized signature"}
            <div style={{ fontSize: 11, color: "#555" }}>{row.createdBy ?? ""}</div>
          </div>
        </div>
        <p className="c" style={{ marginTop: 24, fontSize: 12, color: "#444" }}>{bn ? "আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ!" : "Thank you for your business!"}</p>
      </div>
    </>
  );
}
