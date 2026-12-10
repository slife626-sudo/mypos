import { CoLogo } from "@/components/print/CoLogo";
import { waQty } from "@/lib/wa";
import { redirect } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "Print purchase demand list" };

type Row = { id: number; item_id: number; qty: string; wh: string | null; note: string | null; sku: string; barcode: string | null; name: string; cost: string; mrp: string; publisher: string; author: string | null };

/**
 * ক্রয়ের চাহিদা তালিকা প্রিন্ট (বাজারে নিয়ে যাওয়ার জন্য)
 *  ids=1,2,3 → শুধু বাছাই করা; না দিলে সব খোলা চাহিদা · pub= / wh= ফিল্টার
 *  merge=1 → একই বই এক লাইনে (ওয়্যারহাউস ভাগসহ) · price=0 → দাম ছাড়া
 */
export default async function PrintDemand({ searchParams }: { searchParams: Promise<{ ids?: string; pub?: string; wh?: string; merge?: string; price?: string; auto?: string }> }) {
  const user = await requireUser();
  if (!["purchases.view", "purchases.create", "sales.create", "inventory.view", "transfers.manage"].some((p) => user.perms.has(p))) redirect("/dashboard?denied=1");
  const sp = await searchParams;
  const { lang } = await getT();
  const bn = lang === "bn";
  const ids = (sp.ids ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 2000);
  const merge = sp.merge !== "0";
  const showPrice = sp.price !== "0";
  const pub = (sp.pub ?? "").slice(0, 200);
  const whF = (sp.wh ?? "").slice(0, 200);

  const res = await db.execute(sql`
    select r.id, r.item_id, r.qty::text as qty, w.name as wh, r.note, i.sku, i.barcode, i.name,
           i.purchase_price::text as cost, i.sale_price::text as mrp,
           coalesce((select coalesce(name_bn, name) from publications where id = i.publication_id), '') as publisher,
           (select coalesce(name_bn, name) from authors where id = i.author_id) as author
    from purchase_requests r join items i on i.id = r.item_id left join warehouses w on w.id = r.warehouse_id
    where r.status = 'open'
      ${ids.length ? sql`and r.id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)})` : sql``}
      ${pub ? sql`and coalesce((select coalesce(name_bn, name) from publications where id = i.publication_id), '—') = ${pub}` : sql``}
      ${whF ? sql`and w.name = ${whF}` : sql``}
    order by publisher, i.name, w.name`);
  const raw = res.rows as Row[];

  // একই বই এক লাইনে
  type Line = { key: string; name: string; code: string; author: string; publisher: string; qty: number; cost: number; mrp: number; parts: string[]; notes: string[] };
  const lines: Line[] = [];
  const byKey = new Map<string, Line>();
  for (const r of raw) {
    const key = merge ? String(r.item_id) : String(r.id);
    const q = Number(r.qty);
    const part = `${r.wh ?? "—"}: ${+q.toFixed(3)}`;
    const cur = byKey.get(key);
    if (cur) {
      cur.qty += q;
      cur.parts.push(part);
      if (r.note) cur.notes.push(r.note);
      continue;
    }
    const l: Line = { key, name: r.name, code: r.barcode || r.sku, author: r.author ?? "", publisher: r.publisher || "—", qty: q, cost: Number(r.cost), mrp: Number(r.mrp), parts: [part], notes: r.note ? [r.note] : [] };
    byKey.set(key, l);
    lines.push(l);
  }
  const groups = new Map<string, Line[]>();
  for (const l of lines) groups.set(l.publisher, [...(groups.get(l.publisher) ?? []), l]);
  const totQty = lines.reduce((a, l) => a + l.qty, 0);
  const totCost = lines.reduce((a, l) => a + l.qty * l.cost, 0);

  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);
  const company = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (v: number) => dig(v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fq = (v: number) => dig(String(+v.toFixed(3)));
  const when = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(new Date());

  const base: Record<string, string> = {};
  if (ids.length) base.ids = ids.join(",");
  if (pub) base.pub = pub;
  if (whF) base.wh = whF;
  const q = (o: Record<string, string>) => `/print/purchase-demand?${new URLSearchParams({ ...base, merge: merge ? "1" : "0", price: showPrice ? "1" : "0", ...o })}`;

  // WhatsApp-এ সাপ্লায়ার / বাজারের লোককে পাঠানোর তালিকা (প্রকাশনী ধরে)
  const shareText = [
    `*${company}*`,
    bn ? "ক্রয়ের চাহিদা তালিকা" : "Purchase demand list",
    ...[...groups.entries()].flatMap(([g, ls]) => ["", `*${g}*`, ...ls.map((l, i) => `${i + 1}. ${l.name}${l.author ? ` (${l.author})` : ""} — ${waQty(l.qty)}`)]),
    "",
    `${bn ? "মোট কপি" : "Total copies"}: ${waQty(totQty)}`,
  ].join("\n");

  const css = `
    @page { size: A4; margin: 11mm 10mm 12mm; }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); width: 210mm; padding: 12mm; font-size: 12.5px; line-height: 1.4 }
    .b { font-weight: 700 } .r { text-align: right } .c { text-align: center }
    table.items { width: 100%; border-collapse: collapse; margin-top: 4px }
    table.items th { background: #f1f3f5; border: 1px solid #bbb; padding: 5px; font-size: 11.5px; text-align: left }
    table.items td { border: 1px solid #bbb; padding: 4px 5px; vertical-align: top }
    thead { display: table-header-group } tr { break-inside: avoid }
    .pub { margin-top: 12px; padding: 4px 6px; background: #ede9fe; font-weight: 700; border-left: 4px solid #6d28d9 }
    .box { border: 1.5px solid #000; width: 15px; height: 15px; display: inline-block }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap; font-family: inherit }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    .pbtn-on { background: #e7f1ff; border-color: #0d6efd; color: #0d6efd }
    @media print {
      html, body { background: #fff !important; }
      .pbar { display: none !important; }
      .sheet { margin: 0 !important; box-shadow: none !important; width: auto; padding: 0 }
      .pub { print-color-adjust: exact; -webkit-print-color-adjust: exact }
    }`;

  return (
    <>
      <style>{css}</style>
      <PrintBar
        auto={sp.auto === "1"}
        lang={lang}
        share={sp.auto === "1" ? null : { text: shareText, phones: [] }}
        links={[
          { href: q({ merge: merge ? "0" : "1" }), label: merge ? (bn ? "✓ একই বই একসাথে" : "✓ Merge same book") : bn ? "ওয়্যারহাউস আলাদা লাইনে" : "Per warehouse", active: merge },
          { href: q({ price: showPrice ? "0" : "1" }), label: showPrice ? (bn ? "✓ ক্রয়মূল্যসহ" : "✓ With cost") : bn ? "দাম ছাড়া" : "No price", active: showPrice },
        ]}
      />
      <div className="sheet">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderBottom: "2px solid #000", paddingBottom: 6 }}>
          <div>
            <CoLogo src={co?.logoUrl} h={64} center={false} />
            <div className="b" style={{ fontSize: 20 }}>{company}</div>
            {co?.phone && <div>{co.phone}</div>}
          </div>
          <div className="r">
            <div className="b" style={{ fontSize: 17 }}>{bn ? "ক্রয়ের চাহিদা তালিকা" : "PURCHASE DEMAND LIST"}</div>
            <div style={{ fontSize: 11 }}>
              {when}
              {ids.length ? (bn ? " · বাছাই করা" : " · selected") : ""}
              {pub ? ` · ${pub}` : ""}
              {whF ? ` · ${whF}` : ""}
            </div>
          </div>
        </div>
        <div style={{ margin: "6px 0", fontSize: 12 }}>
          {bn ? "টাইটেল" : "Titles"}: <b>{dig(String(new Set(lines.map((l) => l.name)).size))}</b> · {bn ? "মোট কপি" : "Copies"}: <b>{fq(totQty)}</b> · {bn ? "প্রকাশনী" : "Publishers"}: <b>{dig(String(groups.size))}</b>
          {showPrice && (
            <>
              {" "}
              · {bn ? "আনুমানিক ক্রয়মূল্য" : "Est. cost"}: <b>৳ {tk(totCost)}</b>
            </>
          )}
        </div>
        {lines.length === 0 && <p className="c" style={{ marginTop: 30 }}>{bn ? "তালিকা খালি" : "Nothing to print"}</p>}
        {[...groups.entries()].map(([p, list]) => (
          <div key={p}>
            <div className="pub">
              📚 {p} — {dig(String(list.length))} {bn ? "টি বই" : "titles"}, {fq(list.reduce((a, l) => a + l.qty, 0))} {bn ? "কপি" : "copies"}
            </div>
            <table className="items">
              <thead>
                <tr>
                  <th style={{ width: 26 }}>#</th>
                  <th style={{ width: 26 }}>✓</th>
                  <th>{bn ? "বইয়ের নাম" : "Book"}</th>
                  <th style={{ width: merge ? 150 : 100 }}>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
                  <th className="r" style={{ width: 55 }}>{bn ? "চাহিদা" : "Qty"}</th>
                  <th className="r" style={{ width: 55 }}>{bn ? "পাওয়া" : "Got"}</th>
                  {showPrice && <th className="r" style={{ width: 70 }}>{bn ? "ক্রয়মূল্য" : "Cost"}</th>}
                </tr>
              </thead>
              <tbody>
                {list.map((l, i) => (
                  <tr key={l.key}>
                    <td>{dig(String(i + 1))}</td>
                    <td>
                      <span className="box" />
                    </td>
                    <td>
                      <span className="b">{l.name}</span>
                      <div style={{ color: "#555", fontSize: 10.5 }}>{[l.code, l.author].filter(Boolean).join(" · ")}</div>
                      {l.notes.length > 0 && <div style={{ fontSize: 10.5, fontStyle: "italic" }}>{l.notes.join(" | ")}</div>}
                    </td>
                    <td style={{ fontSize: 11 }}>{dig(l.parts.join(", "))}</td>
                    <td className="r b">{fq(l.qty)}</td>
                    <td />
                    {showPrice && <td className="r">{l.cost ? tk(l.cost) : "—"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, fontSize: 12 }}>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 3 }}>{bn ? "প্রস্তুতকারী" : "Prepared by"}</div>
          <div className="c" style={{ borderTop: "1px solid #000", width: 180, paddingTop: 3 }}>{bn ? "ক্রয়কারী" : "Buyer"}</div>
        </div>
      </div>
    </>
  );
}
