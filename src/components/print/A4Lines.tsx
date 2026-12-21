/** A4 চালানের লাইন টেবিল ও সারাংশ — বিক্রয়, ক্রয়, ড্রাফট সবগুলোতে একই নকশা */

export type A4Row = { key: string | number; name: string; sub?: string | null; remarks?: string | null; qty: number; unit?: string | null; price: number; disc: number };

const BN = "০১২৩৪৫৬৭৮৯";
const mk = (bn: boolean) => {
  const dig = (x: string) => (bn ? x.replace(/\d/g, (d) => BN[Number(d)]) : x);
  return {
    dig,
    tk: (v: number) => "৳" + dig(Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })),
    fq: (v: number) => dig(String(+v.toFixed(3))),
    pct: (v: number) => dig(String(+v.toFixed(2))) + "%",
  };
};

export const A4_CSS = `
  table.l4 { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px }
  table.l4 th { background: #f3f4f6; color: #374151; font-weight: 600; padding: 8px 8px; border-bottom: 1px solid #d1d5db; text-align: left; white-space: nowrap }
  table.l4 td { padding: 8px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top }
  table.l4 .r { text-align: right } table.l4 .c { text-align: center }
  table.l4 tfoot td { font-weight: 700; border-top: 1.5px solid #9ca3af; border-bottom: none; padding-top: 10px }
  table.l4 .nm { font-weight: 700 } table.l4 .sub { color: #4b5563; font-size: 11.5px } table.l4 .rm { font-size: 11.5px; font-style: italic; color: #374151 }
  table.s4 { border-collapse: collapse; min-width: 300px; font-size: 13px }
  table.s4 td { padding: 4px 8px } table.s4 .r { text-align: right }
  table.s4 tr.big td { font-weight: 700; font-size: 15px; border-top: 1.5px solid #000; padding-top: 7px }
  @media print { table.l4 th { print-color-adjust: exact; -webkit-print-color-adjust: exact } }
`;

export function A4Lines({ lang, rows, netLabel, qtyTotal }: { lang: "bn" | "en"; rows: A4Row[]; netLabel: string; /** মোটের ঘরে দেখানোর সংখ্যা (না দিলে যোগফল) */ qtyTotal?: number }) {
  const bn = lang === "bn";
  const f = mk(bn);
  const qty = qtyTotal ?? rows.reduce((a, r) => a + r.qty, 0);
  const total = rows.reduce((a, r) => a + r.qty * r.price - r.disc, 0);
  return (
    <table className="l4">
      <thead>
        <tr>
          <th style={{ width: 34 }}>#</th>
          <th>{bn ? "বই" : "Book"}</th>
          <th className="c" style={{ width: 70 }}>{bn ? "সংখ্যা" : "Qty"}</th>
          <th className="r" style={{ width: 95 }}>{bn ? "মুদ্রিত মূল্য" : "MRP"}</th>
          <th className="r" style={{ width: 70 }}>{bn ? "ছাড় %" : "Disc %"}</th>
          <th className="r" style={{ width: 95 }}>{netLabel}</th>
          <th className="r" style={{ width: 105 }}>{bn ? "মোট মূল্য" : "Amount"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const gross = r.qty * r.price;
          const pct = gross > 0 ? (r.disc / gross) * 100 : 0;
          const net = r.qty > 0 ? r.price - r.disc / r.qty : r.price;
          return (
            <tr key={r.key}>
              <td>{f.dig(String(i + 1))}</td>
              <td>
                <div className="nm">{r.name}</div>
                {r.sub && <div className="sub">{r.sub}</div>}
                {r.remarks && <div className="rm">✎ {r.remarks}</div>}
              </td>
              <td className="c">
                {f.fq(r.qty)}
                {r.unit && r.unit !== "pcs" ? ` ${r.unit}` : ""}
              </td>
              <td className="r">{f.tk(r.price)}</td>
              <td className="r">{pct > 0.004 ? f.pct(pct) : "—"}</td>
              <td className="r">{f.tk(net)}</td>
              <td className="r" style={{ fontWeight: 700 }}>
                {f.tk(gross - r.disc)}
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={2}>{bn ? "মোট" : "Total"}</td>
          <td className="c">{f.fq(qty)}</td>
          <td colSpan={3} />
          <td className="r">{f.tk(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** ডান দিকের সারাংশ: মুদ্রিত মূল্যে মোট → ছাড় → অতিরিক্ত ছাড় → চার্জ → সর্বমোট → পরিশোধ → বাকি */
export function A4Summary({
  lang,
  rows,
  extraDisc = 0,
  roundOff = 0,
  charge = 0,
  paid,
  paidLabel,
  dueLabel,
  returned = 0,
  returnedLabel,
  totalLabel,
}: {
  lang: "bn" | "en";
  rows: A4Row[];
  extraDisc?: number;
  /** ভাংতি ছাড় (বিক্রয়ে সর্বমোট পূর্ণ টাকা করতে) */
  roundOff?: number;
  charge?: number;
  paid?: number;
  paidLabel?: string;
  dueLabel?: string;
  returned?: number;
  returnedLabel?: string;
  totalLabel?: string;
}) {
  const bn = lang === "bn";
  const f = mk(bn);
  const gross = rows.reduce((a, r) => a + r.qty * r.price, 0);
  const lineDisc = rows.reduce((a, r) => a + r.disc, 0);
  const total = Math.max(0, gross - lineDisc - extraDisc - roundOff + charge);
  const due = paid === undefined ? 0 : total - paid;
  return (
    <table className="s4">
      <tbody>
        <tr>
          <td>{bn ? "মুদ্রিত মূল্যে মোট" : "Total at MRP"}</td>
          <td className="r">{f.tk(gross)}</td>
        </tr>
        {lineDisc > 0.004 && (
          <tr>
            <td>{bn ? "মোট ছাড়" : "Total discount"}</td>
            <td className="r">−{f.tk(lineDisc)}</td>
          </tr>
        )}
        {extraDisc > 0.004 && (
          <tr>
            <td>{bn ? "অতিরিক্ত ছাড়" : "Extra discount"}</td>
            <td className="r">−{f.tk(extraDisc)}</td>
          </tr>
        )}
        {charge > 0.004 && (
          <tr>
            <td>{bn ? "সার্ভিস / ডেলিভারি চার্জ" : "Service / delivery charge"}</td>
            <td className="r">+{f.tk(charge)}</td>
          </tr>
        )}
        {roundOff > 0.004 && (
          <tr>
            <td>{bn ? "ভাংতি ছাড়" : "Rounding"}</td>
            <td className="r">−{f.tk(roundOff)}</td>
          </tr>
        )}
        <tr className="big">
          <td>{totalLabel ?? (bn ? "সর্বমোট" : "Grand total")}</td>
          <td className="r">{f.tk(total)}</td>
        </tr>
        {paid !== undefined && (
          <tr>
            <td>{paidLabel ?? (bn ? "পরিশোধ" : "Paid")}</td>
            <td className="r">{f.tk(paid)}</td>
          </tr>
        )}
        {paid !== undefined && due > 0.004 && (
          <tr style={{ fontWeight: 700 }}>
            <td>{dueLabel ?? (bn ? "বাকি" : "Due")}</td>
            <td className="r">{f.tk(due)}</td>
          </tr>
        )}
        {returned > 0.004 && (
          <tr>
            <td>{returnedLabel ?? (bn ? "ফেরত (মোট)" : "Returned")}</td>
            <td className="r">−{f.tk(returned)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
