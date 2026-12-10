import Link from "next/link";
import { prettyQty } from "@/lib/amount";
import { money } from "@/lib/i18n-core";
import type { itemInfo } from "@/lib/docs";

type Line = { id: number; itemId: number; qty: string; unitPrice: string; discount: string; lineTotal: string; barcode: string | null; remarks: string | null };

/** বিক্রয়/ক্রয় দেখার পাতার লাইন — এডিটরের মতোই কলাম: দাম, রেট, পরিমাণ, ছাড় %, মন্তব্য, মোট */
export function DocLinesTable({
  lines,
  info,
  bdesc,
  subtotal,
  lang,
}: {
  lines: Line[];
  info: Awaited<ReturnType<typeof itemInfo>>;
  bdesc: Map<string, string>;
  subtotal: string;
  lang: "bn" | "en";
}) {
  const bn = lang === "bn";
  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{bn ? "পণ্য" : "Product"}</th>
            <th className="text-right">{bn ? "দাম" : "Price"}</th>
            <th className="text-right">{bn ? "রেট" : "Rate"}</th>
            <th className="text-right">{bn ? "পরিমাণ" : "Qty"}</th>
            <th className="text-right">{bn ? "ছাড় (%)" : "Discount (%)"}</th>
            <th>{bn ? "মন্তব্য" : "Remarks"}</th>
            <th className="text-right">{bn ? "মোট" : "Amount"}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const it = info.get(l.itemId);
            const q = Number(l.qty);
            const gross = q * Number(l.unitPrice);
            const disc = Number(l.discount);
            const rate = q > 0 ? Number(l.lineTotal) / q : Number(l.unitPrice);
            const pct = gross > 0 ? (disc / gross) * 100 : 0;
            const desc = (l.barcode && bdesc.get(`${l.itemId}|${l.barcode}`)) || it?.vdesc || "";
            const meta = [it?.publisher, it?.author].filter(Boolean).join(" - ");
            return (
              <tr key={l.id}>
                <td className="align-top">{i + 1}</td>
                <td className="align-top">
                  <Link href={`/items/${l.itemId}`} className="font-medium hover:text-brand hover:underline">
                    {it?.name}
                  </Link>
                  {desc && <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-px text-xs text-indigo-700">{desc}</span>}
                  {meta && <div className="text-xs text-gray-500">{meta}</div>}
                  <div className="font-mono text-xs text-gray-400">{l.barcode || it?.barcode || it?.sku}</div>
                </td>
                <td className="text-right align-top tabular-nums">{money(l.unitPrice, lang)}</td>
                <td className="text-right align-top font-medium tabular-nums">{money(rate.toFixed(2), lang)}</td>
                <td className="text-right align-top tabular-nums">
                  {prettyQty(l.qty)} {it?.unit}
                </td>
                <td className="text-right align-top tabular-nums">
                  {disc > 0 ? (
                    <>
                      {(Math.round(pct * 100) / 100).toString()}%
                      <div className="text-xs text-gray-500">− {money(l.discount, lang)}</div>
                    </>
                  ) : (
                    <span className="text-gray-400">0</span>
                  )}
                </td>
                <td className="align-top text-sm text-gray-600">{l.remarks}</td>
                <td className="text-right align-top font-semibold tabular-nums">{money(l.lineTotal, lang)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={4} className="text-right">{bn ? "মোট পরিমাণ" : "Total quantity"}</td>
            <td className="text-right tabular-nums">{prettyQty(String(lines.reduce((a, l) => a + Number(l.qty), 0)))}</td>
            <td className="text-right tabular-nums text-red-600">
              {lines.some((l) => Number(l.discount) > 0) && "− " + money(String(lines.reduce((a, l) => a + Number(l.discount), 0).toFixed(2)), lang)}
            </td>
            <td />
            <td className="text-right tabular-nums">{money(subtotal, lang)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
