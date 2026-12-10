import { CoLogo } from "@/components/print/CoLogo";
import { transferShare } from "@/lib/share";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { companies, transferLines, transfers, users, warehouses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { docNo, fmtDate } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { Barcode, PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "Print transfer" };

/**
 * ট্রান্সফারের রিসিট / চালান প্রিন্ট
 *  size=pos → ৮০ মিমি রিসিট, size=a4 → A4 চালান
 *  copies=2 → প্রেরক কপি + গ্রহণকারী কপি (দুই পাতা)
 *  price=0 → দাম ছাড়া (শুধু বই ও পরিমাণ)
 *  auto=1 → খুলেই প্রিন্ট
 */
export default async function PrintTransfer({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ size?: string; auto?: string; copies?: string; price?: string }>;
}) {
  const user = await requireUser();
  if (!["transfers.manage", "transfers.receive", "requisitions.approve", "requisitions.create"].some((p) => user.perms.has(p))) notFound();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "a4" ? "a4" : "pos";
  const copies = sp.copies === "1" ? 1 : 2;
  const showPrice = sp.price !== "0";
  const { lang } = await getT();
  const bn = lang === "bn";

  const fromW = alias(warehouses, "from_w");
  const toW = alias(warehouses, "to_w");
  const [row] = await db
    .select({
      t: transfers,
      from: fromW.name,
      fromAddr: fromW.address,
      to: toW.name,
      toAddr: toW.address,
      company: companies.name,
      companyBn: companies.nameBn,
      companyPhone: companies.phone,
      companyAddress: companies.address,
      companyLogo: companies.logoUrl,
      by: users.fullName,
    })
    .from(transfers)
    .innerJoin(fromW, eq(fromW.id, transfers.fromWarehouseId))
    .innerJoin(toW, eq(toW.id, transfers.toWarehouseId))
    .innerJoin(companies, eq(companies.id, fromW.companyId))
    .leftJoin(users, eq(users.id, transfers.createdBy))
    .where(eq(transfers.id, id));
  if (!row) notFound();

  const res = await db.execute(sql`
    select tl.id, tl.qty::text as qty, tl.condition, tl.sale_price::text as price, i.sku, i.name, i.unit,
           (select coalesce(name_bn, name) from publications where id = i.publication_id) as publisher
    from ${transferLines} tl join items i on i.id = tl.item_id
    where tl.transfer_id = ${id}
    order by tl.id`);
  const lines = res.rows as { id: number; qty: string; condition: string; price: string; sku: string; name: string; unit: string; publisher: string | null }[];

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (v: number) => dig(v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const no = docNo("T", id);
  const qtySum = lines.reduce((a, l) => a + Number(l.qty), 0);
  const dmgSum = lines.reduce((a, l) => a + (l.condition === "damaged" ? Number(l.qty) : 0), 0);
  const mrpSum = lines.reduce((a, l) => a + Number(l.qty) * Number(l.price), 0);
  const titles = new Set(lines.map((l) => l.sku)).size;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }).format(row.t.createdAt);
  const company = bn && row.companyBn ? row.companyBn : row.company;
  const dmgTag = bn ? "ক্ষতিগ্রস্ত" : "Damaged";
  const st = row.t.status;
  const stamp =
    st === "cancelled" ? (bn ? "বাতিল" : "CANCELLED") : null;
  const recvLine =
    st === "received" && row.t.receivedDate
      ? `${bn ? "গৃহীত: " : "Received: "}${fmtDate(row.t.receivedDate, lang)}`
      : st === "pending"
        ? bn ? "অবস্থা: পথে আছে (গ্রহণের অপেক্ষায়)" : "Status: in transit"
        : null;
  const copyNames = copies === 2 ? (bn ? ["প্রেরক কপি", "গ্রহণকারী কপি"] : ["Sender copy", "Receiver copy"]) : [""];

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
    .a4 table.items { width: 100%; border-collapse: collapse; margin-top: 12px }
    .a4 table.items th { background: #f1f3f5; border: 1px solid #bbb; padding: 6px; font-size: 12px; text-align: left }
    .a4 table.items td { border: 1px solid #bbb; padding: 5px 6px }
    .a4 table.items tfoot td { font-weight: 700; background: #fafafa }
    .copy { display: inline-block; border: 1.5px solid #000; border-radius: 4px; padding: 1px 8px; font-size: 11px; font-weight: 700; letter-spacing: .05em }
    .box { border: 1px solid #999; border-radius: 6px; padding: 6px 10px; flex: 1 }
    .box .k { font-size: 11px; color: #555 }
    .tag { font-size: 10px; border: 1px solid #000; border-radius: 3px; padding: 0 4px; margin-left: 4px }
    .barcode { max-width: 100%; height: auto }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap; font-family: inherit }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    .pbtn-on { background: #e7f1ff; border-color: #0d6efd; color: #0d6efd }
    .void { border: 2px solid #c00; color: #c00; display: inline-block; padding: 2px 10px; font-weight: 700; transform: rotate(-4deg); margin-top: 4px }
    .cut { text-align: center; font-size: 10px; color: #666; margin: 6px 0 }
    @media print {
      html, body { background: #fff !important; }
      .pbar { display: none !important; }
      .sheet { margin: 0 !important; box-shadow: none !important; }
      .a4 { width: auto; min-height: 0; padding: 0; }
      .a4 + .a4 { break-before: page; }
    }`;

  const q = (o: Record<string, string>) => {
    const p = new URLSearchParams({ size, copies: String(copies), price: showPrice ? "1" : "0", ...o });
    return `/print/transfer/${id}?${p}`;
  };
  const bar = (
    <PrintBar
      auto={sp.auto === "1"}
      lang={lang}
      share={sp.auto === "1" ? null : await transferShare(id, lang)}
      links={[
        { href: q({ size: "pos" }), label: bn ? "🧾 রিসিট (৮০ মিমি)" : "🧾 Receipt (80mm)", active: size === "pos" },
        { href: q({ size: "a4" }), label: bn ? "📄 চালান (A4)" : "📄 Challan (A4)", active: size === "a4" },
        { href: q({ copies: copies === 2 ? "1" : "2" }), label: copies === 2 ? (bn ? "✓ দুই কপি" : "✓ 2 copies") : bn ? "এক কপি" : "1 copy", active: copies === 2 },
        { href: q({ price: showPrice ? "0" : "1" }), label: showPrice ? (bn ? "✓ দামসহ" : "✓ With price") : bn ? "দাম ছাড়া" : "No price", active: showPrice },
      ]}
    />
  );

  if (size === "pos") {
    return (
      <>
        <style>{css}</style>
        {bar}
        {copyNames.map((cp, ci) => (
          <div key={ci}>
            {ci > 0 && <div className="cut">✂ - - - - - - - - - - - - - - - -</div>}
            <div className="sheet pos" style={ci > 0 ? { breakBefore: "page" } : undefined}>
              <div className="c">
                <CoLogo src={row.companyLogo} h={40} />
                <div className="b" style={{ fontSize: 16 }}>{company}</div>
                {row.companyPhone && <div>{bn ? "ফোন: " : "Phone: "}{row.companyPhone}</div>}
              </div>
              <div className="dash" />
              <div className="c b">{bn ? "স্টক ট্রান্সফার রিসিট" : "STOCK TRANSFER RECEIPT"}</div>
              {cp && <div className="c" style={{ marginTop: 2 }}><span className="copy">{cp}</span></div>}
              {stamp && <div className="c"><span className="void">{stamp}</span></div>}
              <table style={{ marginTop: 4 }}>
                <tbody>
                  <tr><td>{bn ? "নং" : "No"}</td><td className="r b">{no}</td></tr>
                  <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{fmtDate(row.t.docDate, lang)} {dig(time)}</td></tr>
                  <tr><td>{bn ? "যেখান থেকে" : "From"}</td><td className="r b">{row.from}</td></tr>
                  <tr><td>{bn ? "যেখানে" : "To"}</td><td className="r b">{row.to}</td></tr>
                  {recvLine && <tr><td colSpan={2} className="c" style={{ fontSize: 11 }}>{recvLine}</td></tr>}
                </tbody>
              </table>
              <div className="dash" />
              <table>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.id}>
                      <td>
                        {dig(String(i + 1))}. {l.name}
                        {l.condition === "damaged" && <span className="tag">{dmgTag}</span>}
                        {showPrice && <div style={{ color: "#333" }}>{dig(prettyQty(l.qty))} × {tk(Number(l.price))}</div>}
                      </td>
                      <td className="r b" style={{ whiteSpace: "nowrap", paddingLeft: 6 }}>
                        {showPrice ? tk(Number(l.qty) * Number(l.price)) : `${dig(prettyQty(l.qty))} ${l.unit}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="dash" />
              <table>
                <tbody>
                  <tr><td>{bn ? "টাইটেল" : "Titles"}</td><td className="r">{dig(String(titles))}</td></tr>
                  <tr className="b" style={{ fontSize: 14 }}><td>{bn ? "মোট পরিমাণ" : "Total qty"}</td><td className="r">{dig(String(+qtySum.toFixed(3)))}</td></tr>
                  {dmgSum > 0 && <tr><td>{dmgTag}</td><td className="r">{dig(String(+dmgSum.toFixed(3)))}</td></tr>}
                  {showPrice && <tr className="b"><td>{bn ? "মুদ্রিত মূল্যে মোট" : "Total at MRP"}</td><td className="r">৳ {tk(mrpSum)}</td></tr>}
                </tbody>
              </table>
              {row.t.note && (
                <>
                  <div className="dash" />
                  <div>{bn ? "নোট: " : "Note: "}{row.t.note}</div>
                </>
              )}
              <div className="dash" />
              <div className="c" style={{ marginTop: 4 }}>
                <Barcode value={no} height={30} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26, fontSize: 11 }}>
                <div className="c" style={{ borderTop: "1px solid #000", width: "44%", paddingTop: 2 }}>{bn ? "প্রেরক" : "Sender"}</div>
                <div className="c" style={{ borderTop: "1px solid #000", width: "44%", paddingTop: 2 }}>{bn ? "গ্রহণকারী" : "Receiver"}</div>
              </div>
              <div className="c" style={{ fontSize: 10, color: "#444", marginTop: 6 }}>
                {bn ? "প্রস্তুতকারী: " : "Prepared by: "}{row.by ?? "—"}
              </div>
            </div>
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      <style>{css}</style>
      {bar}
      {copyNames.map((cp, ci) => (
        <div key={ci} className="sheet a4">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 8 }}>
            <div>
              <CoLogo src={row.companyLogo} h={64} center={false} />
              <div className="b" style={{ fontSize: 22 }}>{company}</div>
              {row.companyAddress && <div>{row.companyAddress}</div>}
              {row.companyPhone && <div>{bn ? "ফোন: " : "Phone: "}{row.companyPhone}</div>}
            </div>
            <div className="r">
              <div className="b" style={{ fontSize: 20 }}>{bn ? "স্টক ট্রান্সফার চালান" : "STOCK TRANSFER CHALLAN"}</div>
              {cp && <div style={{ margin: "2px 0 4px" }}><span className="copy">{cp}</span></div>}
              {stamp && <div><span className="void">{stamp}</span></div>}
              <Barcode value={no} height={34} />
            </div>
          </div>

          <div style={{ display: "flex", gap: 12, marginTop: 12, alignItems: "stretch" }}>
            <div className="box">
              <div className="k">{bn ? "যেখান থেকে (প্রেরক)" : "From (sender)"}</div>
              <div className="b" style={{ fontSize: 15 }}>{row.from}</div>
              {row.fromAddr && <div style={{ fontSize: 12 }}>{row.fromAddr}</div>}
            </div>
            <div style={{ display: "flex", alignItems: "center", fontSize: 22 }}>→</div>
            <div className="box">
              <div className="k">{bn ? "যেখানে যাবে (গ্রহণকারী)" : "To (receiver)"}</div>
              <div className="b" style={{ fontSize: 15 }}>{row.to}</div>
              {row.toAddr && <div style={{ fontSize: 12 }}>{row.toAddr}</div>}
            </div>
            <div className="box" style={{ flex: "0 0 170px" }}>
              <div className="k">{bn ? "চালান নং" : "Challan no"}</div>
              <div className="b">{no}</div>
              <div className="k" style={{ marginTop: 2 }}>{bn ? "তারিখ" : "Date"}</div>
              <div>{fmtDate(row.t.docDate, lang)}, {dig(time)}</div>
              {recvLine && <div style={{ fontSize: 11, marginTop: 2 }}>{recvLine}</div>}
            </div>
          </div>

          <table className="items">
            <thead>
              <tr>
                <th style={{ width: 34 }}>#</th>
                <th>{bn ? "বইয়ের নাম / বিবরণ" : "Item"}</th>
                <th style={{ width: 80 }}>{bn ? "অবস্থা" : "Condition"}</th>
                <th className="r" style={{ width: 80 }}>{bn ? "পরিমাণ" : "Qty"}</th>
                {showPrice && <th className="r" style={{ width: 90 }}>{bn ? "মুদ্রিত মূল্য" : "MRP"}</th>}
                {showPrice && <th className="r" style={{ width: 110 }}>{bn ? "মোট" : "Amount"}</th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id}>
                  <td>{dig(String(i + 1))}</td>
                  <td>
                    {l.name}
                    <div style={{ color: "#666", fontSize: 11 }}>{[l.sku, l.publisher].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{l.condition === "damaged" ? <b>{dmgTag}</b> : bn ? "ভালো" : "Good"}</td>
                  <td className="r">{dig(prettyQty(l.qty))} {l.unit}</td>
                  {showPrice && <td className="r">{tk(Number(l.price))}</td>}
                  {showPrice && <td className="r">{tk(Number(l.qty) * Number(l.price))}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="r">
                  {bn ? `সর্বমোট (${dig(String(titles))}টি টাইটেল)` : `Total (${titles} titles)`}
                  {dmgSum > 0 && <span style={{ fontWeight: 400 }}> · {dmgTag}: {dig(String(+dmgSum.toFixed(3)))}</span>}
                </td>
                <td className="r">{dig(String(+qtySum.toFixed(3)))}</td>
                {showPrice && <td />}
                {showPrice && <td className="r">৳ {tk(mrpSum)}</td>}
              </tr>
            </tfoot>
          </table>

          {row.t.note && <p style={{ marginTop: 12 }}><b>{bn ? "বিবরণ: " : "Note: "}</b>{row.t.note}</p>}

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 80 }}>
            {(bn ? ["প্রস্তুতকারী", "প্রেরকের স্বাক্ষর", "গ্রহণকারীর স্বাক্ষর ও তারিখ"] : ["Prepared by", "Sender signature", "Receiver signature & date"]).map((s, i) => (
              <div key={s} className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>
                {s}
                {i === 0 && <div style={{ fontSize: 11, color: "#555" }}>{row.by ?? ""}</div>}
              </div>
            ))}
          </div>
          <p className="c" style={{ marginTop: 20, fontSize: 11, color: "#555" }}>
            {bn ? "মাল বুঝে পেয়ে গ্রহণকারী কপিতে স্বাক্ষর করে ফেরত দিন।" : "Please sign the receiver copy on receipt of goods and return it."}
          </p>
        </div>
      ))}
    </>
  );
}
