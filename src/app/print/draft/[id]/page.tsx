import { CoLogo } from "@/components/print/CoLogo";
import { normShip } from "@/lib/shipping";
import { draftShare } from "@/lib/share";
import { notFound } from "next/navigation";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies, customers, items, saleDrafts, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { DRAFT_SOURCES } from "@/lib/draft-sources";
import { Barcode, PrintBar } from "@/components/print/PrintTools";
import { A4Lines, A4Summary, A4_CSS, type A4Row } from "@/components/print/A4Lines";

export const metadata = { title: "Print order / draft" };

type DLine = { name?: string; sku?: string; barcode?: string | null; unit?: string; qty?: string; price?: string; discount?: string; remarks?: string; meta?: string };
type DData = { lines?: DLine[]; discount?: string; serviceCharge?: string; paid?: string; note?: string; total?: number };

/**
 * অর্ডার / ড্রাফটের প্রিন্ট (চূড়ান্ত চালান নয়)
 *  size=pos → ৮০ মিমি, size=a4 → A4 · price=0 → দাম ছাড়া (প্যাকিং/পিকিং লিস্ট)
 */
export default async function PrintDraft({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string; auto?: string; price?: string }> }) {
  await requirePerm("sales.create");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "a4" ? "a4" : "pos";
  const showPrice = sp.price !== "0";
  const { lang } = await getT();
  const bn = lang === "bn";

  const [row] = await db
    .select({ d: saleDrafts, customer: customers.name, phone: customers.phone, address: customers.address, by: users.fullName })
    .from(saleDrafts)
    .leftJoin(customers, eq(customers.id, saleDrafts.customerId))
    .leftJoin(users, eq(users.id, saleDrafts.createdBy))
    .where(eq(saleDrafts.id, id));
  if (!row) notFound();
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const data = (row.d.data ?? {}) as DData;
  const lines = (Array.isArray(data.lines) ? data.lines : []).map((l) => {
    const qty = Number(l.qty) || 0;
    const price = Number(l.price) || 0;
    const disc = Number(l.discount) || 0;
    return { ...l, q: qty, p: price, d: disc, t: qty * price - disc };
  });
  const sub = lines.reduce((a, l) => a + l.t, 0);
  const disc = Number(data.discount) || 0;
  const chg = Number(data.serviceCharge) || 0;
  const total = Math.max(0, sub - disc + chg);
  const paid = Number(data.paid) || 0;
  const qtySum = lines.reduce((a, l) => a + l.q, 0);
  // A4-তে নামের নিচে শুধু প্রকাশনী (কোড নয়)
  const skus = [...new Set(lines.map((l) => l.sku).filter((v): v is string => !!v))];
  const pubBySku = new Map(
    skus.length
      ? (
          await db
            .select({ sku: items.sku, pub: sql<string | null>`(select coalesce(name_bn, name) from publications where id = ${items.publicationId})` })
            .from(items)
            .where(inArray(items.sku, skus))
        ).map((r) => [r.sku, r.pub] as const)
      : [],
  );
  const a4rows: A4Row[] = lines.map((l, i) => ({ key: i, name: l.name ?? "", sub: (l.sku && pubBySku.get(l.sku)) || null, remarks: l.remarks, qty: l.q, unit: l.unit, price: l.p, disc: l.d }));

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (v: number) => dig(v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fq = (v: number) => dig(String(+v.toFixed(3)));
  const no = `D-${id}`;
  const when = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(row.d.createdAt);
  const company = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const src = DRAFT_SOURCES.find((x) => x.key === row.d.source) ?? DRAFT_SOURCES[0];
  const ship = normShip((row.d.data as { ship?: unknown } | null)?.ship);
  const shipLine = ship.on ? [ship.name, ship.phone, ship.address].filter(Boolean).join(", ") : "";
  const who = row.customer ?? (row.d.contact ? "" : bn ? "নগদ কাস্টমার" : "Walk-in");
  const title = bn ? "অর্ডার / ড্রাফট" : "ORDER / DRAFT";
  const notice = bn ? "এটি চূড়ান্ত বিক্রয় চালান নয়" : "This is not a final invoice";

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
    .a4 table.items td { border: 1px solid #ccc; padding: 6px; vertical-align: top }
    .tot td { padding: 3px 6px }
    .stamp { border: 2px dashed #b45309; color: #b45309; display: inline-block; padding: 2px 10px; font-weight: 700; transform: rotate(-3deg) }
    .box { border: 1.5px solid #000; width: 16px; height: 16px; display: inline-block }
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
  const q = (o: Record<string, string>) => `/print/draft/${id}?${new URLSearchParams({ size, price: showPrice ? "1" : "0", ...o })}`;
  const bar = (
    <PrintBar
      auto={sp.auto === "1"}
      lang={lang}
      share={sp.auto === "1" ? null : await draftShare(id, lang)}
      links={[
        { href: q({ size: "pos" }), label: bn ? "🧾 রিসিট (৮০ মিমি)" : "🧾 Receipt (80mm)", active: size === "pos" },
        { href: q({ size: "a4" }), label: "📄 A4", active: size === "a4" },
        { href: q({ price: showPrice ? "0" : "1" }), label: showPrice ? (bn ? "✓ দামসহ" : "✓ With price") : bn ? "দাম ছাড়া (প্যাকিং লিস্ট)" : "No price (packing list)", active: showPrice },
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
            <CoLogo src={co?.logoUrl} h={40} />
            <div className="b" style={{ fontSize: 16 }}>{company}</div>
            {co?.phone && <div>{bn ? "ফোন: " : "Phone: "}{co.phone}</div>}
          </div>
          <div className="dash" />
          <div className="c b">{title}</div>
          <div className="c" style={{ marginTop: 3 }}>
            <span className="stamp">{notice}</span>
          </div>
          <table style={{ marginTop: 4 }}>
            <tbody>
              <tr><td>{bn ? "নং" : "No"}</td><td className="r b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{when}</td></tr>
              <tr><td>{bn ? "উৎস" : "Source"}</td><td className="r">{bn ? src.bn : src.en}</td></tr>
              {who && <tr><td>{bn ? "কাস্টমার" : "Customer"}</td><td className="r">{who}</td></tr>}
              {row.phone && <tr><td>{bn ? "ফোন" : "Phone"}</td><td className="r">{row.phone}</td></tr>}
              {row.d.contact && <tr><td>{bn ? "যোগাযোগ" : "Contact"}</td><td className="r">{row.d.contact}</td></tr>}
              {shipLine && <tr><td>🚚 {bn ? "প্রাপক" : "Ship to"}</td><td className="r">{shipLine}</td></tr>}
            </tbody>
          </table>
          <div className="dash" />
          <table>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    {dig(String(i + 1))}. {l.name}
                    {showPrice ? (
                      <div style={{ color: "#333" }}>
                        {fq(l.q)} × {tk(l.p)}
                        {l.d ? ` − ${tk(l.d)}` : ""}
                      </div>
                    ) : null}
                    {l.remarks && <div style={{ fontSize: 10, fontStyle: "italic" }}>({l.remarks})</div>}
                  </td>
                  <td className="r b" style={{ whiteSpace: "nowrap", paddingLeft: 6 }}>
                    {showPrice ? tk(l.t) : `${fq(l.q)} ${l.unit ?? ""}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="dash" />
          <table>
            <tbody>
              <tr><td>{bn ? "মোট পরিমাণ" : "Total qty"}</td><td className="r">{fq(qtySum)}</td></tr>
              {showPrice && (
                <>
                  <tr><td>{bn ? "সাবটোটাল" : "Subtotal"}</td><td className="r">{tk(sub)}</td></tr>
                  {disc > 0 && <tr><td>{bn ? "ছাড়" : "Discount"}</td><td className="r">− {tk(disc)}</td></tr>}
                  {chg > 0 && <tr><td>{bn ? "সার্ভিস চার্জ" : "Service charge"}</td><td className="r">+ {tk(chg)}</td></tr>}
                  <tr className="b" style={{ fontSize: 14 }}><td>{bn ? "সম্ভাব্য মোট" : "Est. total"}</td><td className="r">৳ {tk(total)}</td></tr>
                  {paid > 0 && <tr><td>{bn ? "অগ্রিম" : "Advance"}</td><td className="r">{tk(paid)}</td></tr>}
                </>
              )}
            </tbody>
          </table>
          {data.note && (
            <>
              <div className="dash" />
              <div>{bn ? "নোট: " : "Note: "}{data.note}</div>
            </>
          )}
          <div className="dash" />
          <div className="c" style={{ marginTop: 4 }}>
            <Barcode value={no} height={28} />
          </div>
          <div className="c" style={{ fontSize: 10, color: "#444", marginTop: 4 }}>
            {bn ? "প্রস্তুতকারী: " : "By: "}
            {row.by ?? "—"}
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
            <CoLogo src={co?.logoUrl} h={64} center={false} />
            <div className="b" style={{ fontSize: 22 }}>{company}</div>
            {co?.address && <div>{co.address}</div>}
            {co?.phone && <div>{bn ? "ফোন: " : "Phone: "}{co.phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 20 }}>{title}</div>
            <div style={{ margin: "4px 0" }}>
              <span className="stamp">{notice}</span>
            </div>
            <Barcode value={no} height={32} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, marginTop: 10 }}>
          <div>
            <div style={{ color: "#555", fontSize: 12 }}>{bn ? "কাস্টমার" : "Customer"}</div>
            {who && <div className="b">{who}</div>}
            {row.phone && <div>{row.phone}</div>}
            {row.address && <div style={{ maxWidth: 320 }}>{row.address}</div>}
            {row.d.contact && <div>☎ {row.d.contact}</div>}
            {shipLine && (
              <div style={{ marginTop: 6, border: "1.5px dashed #000", padding: "4px 8px", maxWidth: 360 }}>
                <div style={{ fontSize: 11, color: "#555" }}>🚚 {bn ? "শিপিং / প্রাপক" : "Ship to"}</div>
                <div className="b">{shipLine}</div>
              </div>
            )}
          </div>
          <table className="tot">
            <tbody>
              <tr><td>{bn ? "নং" : "No"}</td><td className="b">{no}</td></tr>
              <tr><td>{bn ? "তারিখ" : "Date"}</td><td>{when}</td></tr>
              <tr><td>{bn ? "উৎস" : "Source"}</td><td>{src.icon} {bn ? src.bn : src.en}</td></tr>
            </tbody>
          </table>
        </div>
        {showPrice ? (
          <>
            <A4Lines lang={lang} rows={a4rows} netLabel={bn ? "বিক্রয় মূল্য" : "Net price"} />
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <A4Summary lang={lang} rows={a4rows} extraDisc={disc} charge={chg} paid={paid > 0 ? paid : undefined} paidLabel={bn ? "অগ্রিম" : "Advance"} totalLabel={bn ? "সম্ভাব্য মোট" : "Est. total"} />
            </div>
          </>
        ) : (
          <>
          <table className="items">
            <thead>
              <tr>
                <th style={{ width: 30 }}>#</th>
                {!showPrice && <th style={{ width: 30 }}>✓</th>}
                <th>{bn ? "বইয়ের নাম / বিবরণ" : "Item"}</th>
                <th className="r" style={{ width: 80 }}>{bn ? "পরিমাণ" : "Qty"}</th>
                {showPrice && <th className="r" style={{ width: 90 }}>{bn ? "দাম" : "Price"}</th>}
                {showPrice && <th className="r" style={{ width: 80 }}>{bn ? "ছাড়" : "Disc."}</th>}
                {showPrice && <th className="r" style={{ width: 100 }}>{bn ? "মোট" : "Amount"}</th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>{dig(String(i + 1))}</td>
                  {!showPrice && (
                    <td>
                      <span className="box" />
                    </td>
                  )}
                  <td>
                    {l.name}
                    <div style={{ color: "#666", fontSize: 11 }}>{[l.barcode || l.sku, l.meta].filter(Boolean).join(" · ")}</div>
                    {l.remarks && <div style={{ fontSize: 11, fontStyle: "italic" }}>{l.remarks}</div>}
                  </td>
                  <td className="r">
                    {fq(l.q)} {l.unit ?? ""}
                  </td>
                  {showPrice && <td className="r">{tk(l.p)}</td>}
                  {showPrice && <td className="r">{l.d ? tk(l.d) : ""}</td>}
                  {showPrice && <td className="r">{tk(l.t)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
            <p style={{ marginTop: 8, textAlign: "right" }}>
              {bn ? "মোট পরিমাণ: " : "Total qty: "}
              <b>{fq(qtySum)}</b>
            </p>
          </>
        )}

        {data.note && <p style={{ marginTop: 12 }}>{bn ? "নোট: " : "Note: "}{data.note}</p>}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 60 }}>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>{bn ? "প্রস্তুতকারী" : "Prepared by"}<div style={{ fontSize: 11, color: "#555" }}>{row.by ?? ""}</div></div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 4 }}>{bn ? "প্যাকিং / যাচাই" : "Packed / checked by"}</div>
        </div>
      </div>
    </>
  );
}
