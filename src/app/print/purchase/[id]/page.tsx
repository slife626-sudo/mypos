import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, purchaseLines, purchaseReturns, purchases, suppliers, users, warehouses } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { docNo, fmtDate, itemInfo } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { Barcode, PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "Print purchase" };

const METHOD: Record<string, { bn: string; en: string }> = {
  cash: { bn: "নগদ", en: "Cash" },
  bkash: { bn: "বিকাশ", en: "bKash" },
  nagad: { bn: "নগদ (মোবাইল)", en: "Nagad" },
  bank: { bn: "ব্যাংক", en: "Bank" },
  card: { bn: "কার্ড", en: "Card" },
};

/**
 * ক্রয়ের রিসিট / চালান প্রিন্ট (মেনু ছাড়া আলাদা পেইজ)
 *  size=pos → ৮০ মিমি থার্মাল রিসিট, size=a4 → A4 ইনভয়েস/চালান
 *  auto=1 → খুলেই প্রিন্ট ডায়ালগ
 */
export default async function PrintPurchase({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string; auto?: string }> }) {
  await requirePerm("purchases.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "a4" ? "a4" : "pos";
  const { lang } = await getT();
  const bn = lang === "bn";

  const [row] = await db
    .select({
      s: purchases,
      customer: suppliers.name,
      customerPhone: suppliers.phone,
      customerAddress: suppliers.address,
      warehouse: warehouses.name,
      warehouseAddress: warehouses.address,
      company: companies.name,
      companyBn: companies.nameBn,
      companyPhone: companies.phone,
      companyAddress: companies.address,
      createdBy: users.fullName,
    })
    .from(purchases)
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .innerJoin(warehouses, eq(warehouses.id, purchases.warehouseId))
    .innerJoin(companies, eq(companies.id, warehouses.companyId))
    .leftJoin(users, eq(users.id, purchases.createdBy))
    .where(eq(purchases.id, id));
  if (!row) notFound();
  const s = row.s;
  const [lines, returns] = await Promise.all([
    db.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id)).orderBy(asc(purchaseLines.id)),
    db.select().from(purchaseReturns).where(eq(purchaseReturns.purchaseId, id)),
  ]);
  const info = await itemInfo(lines.map((l) => l.itemId));

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (v: string | number) => dig(Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const no = docNo("P", s.id, s.legacyNo);
  const total = Number(s.total), paid = Number(s.paid), due = total - paid;
  const retTotal = returns.reduce((a, r) => a + Number(r.total), 0);
  const qtySum = lines.reduce((a, l) => a + Number(l.qty), 0);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }).format(s.createdAt);
  const company = bn && row.companyBn ? row.companyBn : row.company;
  const addr = row.warehouseAddress || row.companyAddress;
  const phone = row.companyPhone;
  const voided = s.status === "void";
  const method = METHOD[s.paymentMethod]?.[lang] ?? s.paymentMethod;
  const customer = row.customer ?? "—";

  const css = `
    @page { size: ${size === "pos" ? "80mm auto" : "A4"}; margin: ${size === "pos" ? "0" : "12mm"}; }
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
      links={[
        { href: `/print/purchase/${id}?size=pos`, label: bn ? "🧾 রিসিট (৮০ মিমি)" : "🧾 Receipt (80mm)", active: size === "pos" },
        { href: `/print/purchase/${id}?size=a4`, label: bn ? "📄 ক্রয় চালান (A4)" : "📄 Purchase invoice (A4)", active: size === "a4" },
      ]}
    />
  );

  if (size === "pos") {
    return (
      <>
        <style>{css}</style>
        {bar}
        <div className="sheet pos">
          <div className="c">
            <div className="b" style={{ fontSize: 16 }}>{company}</div>
            <div>{row.warehouse}</div>
            {addr && <div>{addr}</div>}
            {phone && <div>{bn ? "ফোন: " : "Phone: "}{phone}</div>}
          </div>
          <div className="dash" />
          <div className="c b">{bn ? "ক্রয় রিসিট" : "PURCHASE RECEIPT"}</div>
          {voided && <div className="c"><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
          <table>
            <tbody>
              <tr><td>{bn ? "রিসিট নং" : "No"}</td><td className="r b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{fmtDate(s.docDate, lang)} {dig(time)}</td></tr>
              <tr><td>{bn ? "সাপ্লায়ার" : "Supplier"}</td><td className="r">{customer}</td></tr>
              {s.supplierRef && <tr><td>{bn ? "সাপ্লায়ারের চালান" : "Supplier ref"}</td><td className="r">{s.supplierRef}</td></tr>}
              <tr><td>{bn ? "ওয়্যারহাউস" : "Warehouse"}</td><td className="r">{row.warehouse}</td></tr>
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
              {Number(s.discount) > 0 && <tr><td>{bn ? "ছাড়" : "Discount"}</td><td className="r">− {tk(s.discount)}</td></tr>}
              {Number(s.serviceCharge) > 0 && <tr><td>{bn ? "সার্ভিস চার্জ" : "Service charge"}</td><td className="r">+ {tk(s.serviceCharge)}</td></tr>}
              <tr className="b" style={{ fontSize: 14 }}><td>{bn ? "সর্বমোট" : "TOTAL"}</td><td className="r">৳ {tk(total)}</td></tr>
              <tr><td>{bn ? "পরিশোধ" : "Paid"} ({method})</td><td className="r">{tk(paid)}</td></tr>
              {due > 0.004 && <tr className="b"><td>{bn ? "দেনা" : "Payable"}</td><td className="r">{tk(due)}</td></tr>}
              {retTotal > 0 && <tr><td>{bn ? "সাপ্লায়ারকে ফেরত" : "Returned"}</td><td className="r">− {tk(retTotal)}</td></tr>}
            </tbody>
          </table>
          <div className="dash" />
          <div className="c" style={{ marginTop: 4 }}>
            <Barcode value={no} height={30} />
          </div>
          {s.note && <div className="c" style={{ marginTop: 4 }}>{s.note}</div>}
          <div className="c" style={{ marginTop: 6 }}>
            {bn ? "ক্রয় রিসিট — অফিসের রেকর্ডের জন্য" : "Purchase receipt — for office records"}
            <div style={{ fontSize: 10, color: "#444" }}>
              {bn ? "এন্ট্রি: " : "Entered by: "}{row.createdBy ?? "—"}
            </div>
          </div>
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
            <div className="b" style={{ fontSize: 22 }}>{company}</div>
            <div>{row.warehouse}</div>
            {addr && <div>{addr}</div>}
            {phone && <div>{bn ? "ফোন: " : "Phone: "}{phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 20 }}>{bn ? "ক্রয় চালান" : "PURCHASE INVOICE"}</div>
            <Barcode value={no} height={36} />
            {voided && <div><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, marginTop: 10 }}>
          <div>
            <div style={{ color: "#555", fontSize: 12 }}>{bn ? "সাপ্লায়ার" : "Supplier"}</div>
            <div className="b">{customer}</div>
            {row.customerPhone && <div>{row.customerPhone}</div>}
            {row.customerAddress && <div style={{ maxWidth: 320 }}>{row.customerAddress}</div>}
          </div>
          <table className="tot">
            <tbody>
              <tr><td>{bn ? "ক্রয় নং" : "Purchase no"}</td><td className="b">{no}</td></tr>
              {s.supplierRef && <tr><td>{bn ? "সাপ্লায়ারের চালান" : "Supplier ref"}</td><td>{s.supplierRef}</td></tr>}
              <tr><td>{bn ? "ওয়্যারহাউস" : "Warehouse"}</td><td>{row.warehouse}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td>{fmtDate(s.docDate, lang)}, {dig(time)}</td></tr>
              <tr><td>{bn ? "পেমেন্ট" : "Payment"}</td><td>{method}</td></tr>
            </tbody>
          </table>
        </div>

        <table className="items">
          <thead>
            <tr>
              <th style={{ width: 36 }}>#</th>
              <th>{bn ? "বইয়ের নাম / বিবরণ" : "Item"}</th>
              <th className="r" style={{ width: 70 }}>{bn ? "পরিমাণ" : "Qty"}</th>
              <th className="r" style={{ width: 100 }}>{bn ? "ক্রয়মূল্য" : "Cost"}</th>
              <th className="r" style={{ width: 90 }}>{bn ? "ছাড়" : "Disc."}</th>
              <th className="r" style={{ width: 110 }}>{bn ? "মোট" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const it = info.get(l.itemId);
              return (
                <tr key={l.id}>
                  <td>{dig(String(i + 1))}</td>
                  <td>
                    {it?.name}
                    {l.remarks && <div style={{ fontSize: 11, fontStyle: "italic", color: "#444" }}>{l.remarks}</div>}
                    {it?.sku && <span style={{ color: "#666", fontSize: 11, marginLeft: 6 }}>{it.sku}</span>}
                  </td>
                  <td className="r">{dig(prettyQty(l.qty))} {it?.unit}</td>
                  <td className="r">{tk(l.unitPrice)}</td>
                  <td className="r">{Number(l.discount) ? tk(l.discount) : ""}</td>
                  <td className="r">{tk(l.lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
          <table className="tot" style={{ minWidth: 280 }}>
            <tbody>
              <tr><td>{bn ? "সাবটোটাল" : "Subtotal"}</td><td className="r">{tk(s.subtotal)}</td></tr>
              {Number(s.discount) > 0 && <tr><td>{bn ? "ছাড়" : "Discount"}</td><td className="r">− {tk(s.discount)}</td></tr>}
              {Number(s.serviceCharge) > 0 && <tr><td>{bn ? "সার্ভিস চার্জ" : "Service charge"}</td><td className="r">+ {tk(s.serviceCharge)}</td></tr>}
              <tr className="b" style={{ fontSize: 15, borderTop: "1px solid #000" }}><td>{bn ? "সর্বমোট" : "Total"}</td><td className="r">৳ {tk(total)}</td></tr>
              <tr><td>{bn ? "পরিশোধ" : "Paid"}</td><td className="r">{tk(paid)}</td></tr>
              {due > 0.004 && <tr className="b"><td>{bn ? "দেনা" : "Payable"}</td><td className="r">{tk(due)}</td></tr>}
              {retTotal > 0 && <tr><td>{bn ? "সাপ্লায়ারকে ফেরত (মোট)" : "Returned"}</td><td className="r">− {tk(retTotal)}</td></tr>}
            </tbody>
          </table>
        </div>

        {s.note && <p style={{ marginTop: 12 }}>{bn ? "নোট: " : "Note: "}{s.note}</p>}

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 70 }}>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>{bn ? "সাপ্লায়ারের প্রতিনিধি" : "Supplier signature"}</div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>
            {bn ? "গ্রহণকারী (স্টোর)" : "Received by (store)"}
            <div style={{ fontSize: 11, color: "#555" }}>{row.createdBy ?? ""}</div>
          </div>
        </div>
        <p className="c" style={{ marginTop: 24, fontSize: 12, color: "#444" }}>{bn ? "মাল বুঝে পেয়ে গ্রহণকারী স্বাক্ষর করবেন।" : "Store signs on receipt of goods."}</p>
      </div>
    </>
  );
}
