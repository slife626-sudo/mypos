import { CoLogo } from "@/components/print/CoLogo";
import { voucherShare } from "@/lib/share";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, companies, customers, suppliers, users, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { acctLabel, cashAccounts, isVoucherKind, VOUCHER_KINDS, type VoucherKind } from "@/lib/accounting";
import { readSplit, splitText } from "@/lib/pay-split";
import { loadSplit } from "@/lib/pay-split-server";
import { docNo, fmtDate } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { takaInWords } from "@/lib/num-words";
import { Barcode, PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "Print voucher" };

/** রিসিটের শিরোনাম */
const TITLE: Partial<Record<VoucherKind, { bn: string; en: string }>> = {
  receive: { bn: "মানি রিসিট (আদায় রশিদ)", en: "MONEY RECEIPT" },
  payment: { bn: "পেমেন্ট ভাউচার (পরিশোধ রশিদ)", en: "PAYMENT VOUCHER" },
  commission: { bn: "সাপ্লায়ার কমিশন / ছাড়ের ভাউচার", en: "SUPPLIER COMMISSION VOUCHER" },
  collect_discount: { bn: "আদায়ে ছাড়ের ভাউচার", en: "COLLECTION DISCOUNT VOUCHER" },
  expense: { bn: "খরচের ভাউচার", en: "EXPENSE VOUCHER" },
  income: { bn: "আয়ের রশিদ", en: "INCOME RECEIPT" },
  transfer: { bn: "ফান্ড ট্রান্সফার ভাউচার", en: "FUND TRANSFER VOUCHER" },
  refund_customer: { bn: "টাকা ফেরতের রশিদ", en: "REFUND VOUCHER" },
  refund_supplier: { bn: "টাকা ফেরত প্রাপ্তির রশিদ", en: "REFUND RECEIPT" },
  writeoff: { bn: "বাকি মওকুফ (রাইট-অফ) ভাউচার", en: "WRITE-OFF VOUCHER" },
};

/** টাকা আমাদের কাছে এল কিনা (রশিদ) নাকি আমরা দিলাম (ভাউচার) */
const INFLOW = new Set<VoucherKind>(["receive", "income", "loan_take", "loan_collect", "refund_supplier"]);

/**
 * আদায় / পরিশোধ / খরচ / আয় / ঋণ / রিফান্ড ভাউচারের রিসিট
 *  size=pos → ৮০ মিমি, size=a4 → A4 (অর্ধেক পাতার মতো সাজানো)
 *  copies=2 → অফিস কপি + পার্টির কপি
 */
export default async function PrintVoucher({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ size?: string; auto?: string; copies?: string }>;
}) {
  await requirePerm("vouchers.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const size = sp.size === "a4" ? "a4" : "pos";
  const copies = sp.copies === "2" ? 2 : 1;
  const { lang } = await getT();
  const bn = lang === "bn";

  const acc = alias(accounts, "acc");
  const ctr = alias(accounts, "ctr");
  const [row] = await db
    .select({
      v: vouchers,
      account: acc.name,
      accountBn: acc.nameBn,
      counter: ctr.name,
      counterBn: ctr.nameBn,
      cName: customers.name,
      cPhone: customers.phone,
      cAddr: customers.address,
      sName: suppliers.name,
      sPhone: suppliers.phone,
      sAddr: suppliers.address,
      by: users.fullName,
    })
    .from(vouchers)
    .leftJoin(acc, eq(acc.id, vouchers.accountId))
    .leftJoin(ctr, eq(ctr.id, vouchers.counterAccountId))
    .leftJoin(customers, and(eq(vouchers.partyType, "customer"), eq(customers.id, vouchers.partyId)))
    .leftJoin(suppliers, and(eq(vouchers.partyType, "supplier"), eq(suppliers.id, vouchers.partyId)))
    .leftJoin(users, eq(users.id, vouchers.createdBy))
    .where(eq(vouchers.id, id));
  if (!row || !isVoucherKind(row.v.kind)) notFound();
  const v = row.v;
  const kind = v.kind as VoucherKind;
  const meta = VOUCHER_KINDS[kind];
  const [co] = await db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1);

  // পরিশোধের সাথে যুক্ত কমিশন
  const [lc] = await db
    .select({ id: vouchers.id, amount: vouchers.amount, kind: vouchers.kind })
    .from(vouchers)
    .where(and(eq(vouchers.linkedId, id), inArray(vouchers.kind, ["commission", "collect_discount", "writeoff"]), eq(vouchers.status, "posted")));
  const lcMeta = lc && isVoucherKind(lc.kind) ? VOUCHER_KINDS[lc.kind as VoucherKind] : null;
  const refIds = lc ? [id, lc.id] : [id];

  // পার্টির আগের ও পরের জের (এই ভাউচার ও তার কমিশন পর্যন্ত)
  let bal: { before: number; after: number } | null = null;
  if (v.partyType && v.partyId && v.status === "posted") {
    const r = await db.execute(sql`
      with me as (select max(id) as id, max(doc_date) as doc_date from journal_entries
                  where ref_type = 'voucher' and ref_id in (${sql.join(refIds.map((x) => sql`${x}`), sql`, `)}))
      select coalesce(sum(l.debit - l.credit), 0)::float as after,
             coalesce(sum(case when e.ref_type = 'voucher' and e.ref_id in (${sql.join(refIds.map((x) => sql`${x}`), sql`, `)}) then l.debit - l.credit else 0 end), 0)::float as own
      from journal_lines l join journal_entries e on e.id = l.entry_id cross join me
      where me.id is not null and l.party_type = ${v.partyType} and l.party_id = ${v.partyId}
        and (e.doc_date < me.doc_date or (e.doc_date = me.doc_date and e.id <= me.id))`);
    const x = r.rows[0] as { after: number; own: number } | undefined;
    if (x) {
      const sign = v.partyType === "customer" ? 1 : -1;
      bal = { after: sign * Number(x.after), before: sign * (Number(x.after) - Number(x.own)) };
    }
  }

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  const tk = (n: number) => dig(Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const nm = (en: string | null, b: string | null) => (bn && b ? b : en) ?? "";
  const no = docNo(meta.prefix, id);
  const amount = Number(v.amount);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }).format(v.createdAt);
  const company = co ? (bn && co.nameBn ? co.nameBn : co.name) : "MY ERP";
  const title = TITLE[kind] ? tr(TITLE[kind]!, lang) : tr(meta.label, lang).toUpperCase();
  const inflow = INFLOW.has(kind);
  const party = row.cName ?? row.sName;
  const phone = row.cPhone ?? row.sPhone;
  const addr = row.cAddr ?? row.sAddr;
  const voided = v.status !== "posted";
  const isCust = v.partyType === "customer";
  // ব্যালান্সের শব্দ: কাস্টমার + = বাকি, − = অগ্রিম; সাপ্লায়ার + = দেনা, − = অগ্রিম
  const balWord = (b: number) =>
    Math.abs(b) < 0.005
      ? bn ? "কোনো বাকি নেই" : "Nil"
      : b > 0
        ? isCust ? (bn ? "বাকি" : "Due") : bn ? "দেনা" : "Payable"
        : bn ? "অগ্রিম / জমা" : "Advance";

  const partyLabel = meta.party === "customer" ? (inflow ? (bn ? "যার কাছ থেকে প্রাপ্ত" : "Received from") : bn ? "কাস্টমার" : "Customer") : inflow ? (bn ? "যার কাছ থেকে প্রাপ্ত" : "Received from") : bn ? "যাকে প্রদান" : "Paid to";
  const words = takaInWords(amount, lang);
  const amtLabel =
    kind === "commission" || kind === "collect_discount" || kind === "writeoff"
      ? bn ? "ছাড় / মাফের পরিমাণ" : "Adjusted amount"
      : inflow
        ? bn ? "প্রাপ্ত টাকা" : "Amount received"
        : bn ? "প্রদত্ত টাকা" : "Amount paid";
  const sigLeft = inflow ? (bn ? "প্রদানকারীর স্বাক্ষর" : "Payer's signature") : bn ? "গ্রহীতার স্বাক্ষর" : "Receiver's signature";
  const sigRight = inflow ? (bn ? "আদায়কারীর স্বাক্ষর" : "Received by") : bn ? "অনুমোদনকারী" : "Authorized by";
  const copyNames = copies === 2 ? (bn ? ["অফিস কপি", inflow ? "গ্রাহক কপি" : "প্রাপক কপি"] : ["Office copy", inflow ? "Customer copy" : "Payee copy"]) : [""];

  const rows: [string, React.ReactNode][] = [];
  if (meta.party && party) rows.push([partyLabel, <><b>{party}</b>{phone ? ` · ${phone}` : ""}{addr ? <div style={{ fontSize: "0.9em", color: "#444" }}>{addr}</div> : null}</>]);
  if (meta.counterLabel) rows.push([tr(meta.counterLabel, lang), nm(row.counter, row.counterBn)]);
  // একাধিক হিসাব থেকে হলে: "নগদ ক্যাশ ৳10 + বিকাশ ৳5"
  const paySp = readSplit(await loadSplit("vouchers", v.id));
  const cashL = paySp ? await cashAccounts() : [];
  if (!meta.noAccount)
    rows.push([
      tr(meta.accountLabel, lang),
      paySp
        ? splitText(paySp, (m) => { const a = cashL.find((x) => `acc:${x.id}` === m); return a ? acctLabel(a, lang) : m; }, (n) => `৳${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`)
        : nm(row.account, row.accountBn),
    ]);
  if (lc && lcMeta) rows.push([tr(lcMeta.label, lang), `৳ ${tk(Number(lc.amount))} (${docNo(lcMeta.prefix, lc.id)})`]);
  if (v.note) rows.push([bn ? "বিবরণ" : "Description", v.note]);

  const css = `
    @page { size: ${size === "pos" ? "80mm auto" : "A4"}; margin: ${size === "pos" ? "0" : "12mm"}; }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
    .pos { width: 80mm; padding: 4mm 4mm 6mm; font-size: 12px; line-height: 1.4; }
    .a4 { width: 210mm; padding: 12mm 14mm; font-size: 13.5px; line-height: 1.5; }
    .c { text-align: center } .r { text-align: right } .b { font-weight: 700 }
    .dash { border-top: 1px dashed #000; margin: 6px 0 }
    .pos table { width: 100%; border-collapse: collapse }
    .pos td { padding: 2px 0; vertical-align: top }
    .kv td:first-child { color: #444; padding-right: 8px; white-space: nowrap }
    .a4 .kv td { padding: 6px 4px; border-bottom: 1px dotted #bbb; vertical-align: top }
    .a4 .kv td:first-child { width: 190px }
    .amt { border: 2px solid #000; border-radius: 6px; padding: 6px 12px; display: inline-block; font-size: 20px; font-weight: 700 }
    .words { font-style: italic; margin-top: 4px }
    .copy { display: inline-block; border: 1.5px solid #000; border-radius: 4px; padding: 1px 8px; font-size: 11px; font-weight: 700 }
    .void { border: 2px solid #c00; color: #c00; display: inline-block; padding: 2px 10px; font-weight: 700; transform: rotate(-4deg) }
    .bal td { padding: 3px 6px }
    .barcode { max-width: 100%; height: auto }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap; font-family: inherit }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    .pbtn-on { background: #e7f1ff; border-color: #0d6efd; color: #0d6efd }
    .cut { text-align: center; font-size: 10px; color: #666; margin: 8px 0 }
    @media print {
      html, body { background: #fff !important; }
      .pbar { display: none !important; }
      .sheet { margin: 0 !important; box-shadow: none !important; }
      .a4 { width: auto; padding: 0; }
      .cut { color: #999 }
    }`;

  const q = (o: Record<string, string>) => `/print/voucher/${id}?${new URLSearchParams({ size, copies: String(copies), ...o })}`;
  const bar = (
    <PrintBar
      auto={sp.auto === "1"}
      lang={lang}
      share={sp.auto === "1" ? null : await voucherShare(id, lang)}
      links={[
        { href: q({ size: "pos" }), label: bn ? "🧾 রিসিট (৮০ মিমি)" : "🧾 Receipt (80mm)", active: size === "pos" },
        { href: q({ size: "a4" }), label: bn ? "📄 A4 রশিদ" : "📄 A4 receipt", active: size === "a4" },
        { href: q({ copies: copies === 2 ? "1" : "2" }), label: copies === 2 ? (bn ? "✓ দুই কপি" : "✓ 2 copies") : bn ? "এক কপি" : "1 copy", active: copies === 2 },
      ]}
    />
  );

  const balBlock = bal && (
    <table className="bal" style={{ marginTop: 6, width: size === "pos" ? "100%" : 320, borderCollapse: "collapse", marginLeft: size === "pos" ? 0 : "auto" }}>
      <tbody>
        <tr>
          <td>{bn ? "আগের জের" : "Previous balance"}</td>
          <td className="r">
            {tk(bal.before)} <span style={{ fontSize: "0.85em" }}>({balWord(bal.before)})</span>
          </td>
        </tr>
        <tr>
          <td>{tr(meta.label, lang)}</td>
          <td className="r">{tk(amount)}</td>
        </tr>
        {lc && (
          <tr>
            <td>{lcMeta ? tr(lcMeta.label, lang) : ""}</td>
            <td className="r">{tk(Number(lc.amount))}</td>
          </tr>
        )}
        <tr className="b" style={{ borderTop: "1px solid #000" }}>
          <td>{bn ? "বর্তমান জের" : "Current balance"}</td>
          <td className="r">
            {tk(bal.after)} <span style={{ fontSize: "0.85em" }}>({balWord(bal.after)})</span>
          </td>
        </tr>
      </tbody>
    </table>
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
                <CoLogo src={co?.logoUrl} h={40} />
                <div className="b" style={{ fontSize: 16 }}>{company}</div>
                {co?.address && <div>{co.address}</div>}
                {co?.phone && <div>{bn ? "ফোন: " : "Phone: "}{co.phone}</div>}
              </div>
              <div className="dash" />
              <div className="c b" style={{ fontSize: 13 }}>{title}</div>
              {cp && <div className="c" style={{ marginTop: 2 }}><span className="copy">{cp}</span></div>}
              {voided && <div className="c" style={{ marginTop: 4 }}><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
              <table style={{ marginTop: 4 }}>
                <tbody>
                  <tr><td>{bn ? "নং" : "No"}</td><td className="r b">{no}</td></tr>
                  <tr><td>{bn ? "তারিখ" : "Date"}</td><td className="r">{fmtDate(v.docDate, lang)} {dig(time)}</td></tr>
                </tbody>
              </table>
              <div className="dash" />
              <table className="kv">
                <tbody>
                  {rows.map(([k, val]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td className="r">{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="dash" />
              <div className="c" style={{ margin: "6px 0" }}>
                <div style={{ fontSize: 11 }}>{amtLabel}</div>
                <div className="b" style={{ fontSize: 20 }}>৳ {tk(amount)}</div>
                <div className="words" style={{ fontSize: 11 }}>{words}</div>
              </div>
              {balBlock && (
                <>
                  <div className="dash" />
                  {balBlock}
                </>
              )}
              <div className="dash" />
              <div className="c" style={{ marginTop: 4 }}>
                <Barcode value={no} height={28} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26, fontSize: 11 }}>
                <div className="c" style={{ borderTop: "1px solid #000", width: "44%", paddingTop: 2 }}>{sigLeft}</div>
                <div className="c" style={{ borderTop: "1px solid #000", width: "44%", paddingTop: 2 }}>{sigRight}</div>
              </div>
              <div className="c" style={{ fontSize: 10, color: "#444", marginTop: 6 }}>
                {bn ? "এন্ট্রি: " : "Entered by: "}
                {row.by ?? "—"}
                {inflow && kind === "receive" && <div>{bn ? "ধন্যবাদ!" : "Thank you!"}</div>}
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
      <div className="sheet a4">
        {copyNames.map((cp, ci) => (
          <div key={ci} style={ci > 0 ? { marginTop: 18, paddingTop: 18, borderTop: "1.5px dashed #888" } : undefined}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 8 }}>
              <div>
                <CoLogo src={co?.logoUrl} h={64} center={false} />
                <div className="b" style={{ fontSize: 22 }}>{company}</div>
                {co?.address && <div>{co.address}</div>}
                {co?.phone && <div>{bn ? "ফোন: " : "Phone: "}{co.phone}</div>}
              </div>
              <div className="r">
                <div className="b" style={{ fontSize: 18 }}>{title}</div>
                {cp && <div style={{ margin: "2px 0 4px" }}><span className="copy">{cp}</span></div>}
                {voided && <div style={{ margin: "4px 0" }}><span className="void">{bn ? "বাতিল" : "VOID"}</span></div>}
                <Barcode value={no} height={30} />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10 }}>
              <div>
                {bn ? "নং: " : "No: "}
                <b>{no}</b>
              </div>
              <div>
                {bn ? "তারিখ: " : "Date: "}
                <b>{fmtDate(v.docDate, lang)}</b>, {dig(time)}
              </div>
            </div>

            <table className="kv" style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
              <tbody>
                {rows.map(([k, val]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td>{val}</td>
                  </tr>
                ))}
                <tr>
                  <td>{bn ? "টাকার পরিমাণ (কথায়)" : "Amount in words"}</td>
                  <td className="words">{words}</td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginTop: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: "#444" }}>{amtLabel}</div>
                <span className="amt">৳ {tk(amount)}</span>
              </div>
              {balBlock}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 56 }}>
              <div className="c" style={{ borderTop: "1px solid #000", width: 200, paddingTop: 4 }}>{sigLeft}</div>
              <div className="c" style={{ borderTop: "1px solid #000", width: 200, paddingTop: 4 }}>
                {sigRight}
                <div style={{ fontSize: 11, color: "#555" }}>{row.by ?? ""}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
