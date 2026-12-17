import { notFound } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/docs";
import { cardRows, cardText, jobName } from "@/lib/job-card";
import { orderPapers, quotesFor } from "@/lib/press";
import { loadOrder, productionReady } from "@/lib/production";
import { num, poNo, stepTitle } from "@/lib/production-calc";
import { CoLogo } from "@/components/print/CoLogo";
import { PrintBar } from "@/components/print/PrintTools";

export const metadata = { title: "জব কার্ড" };

/** জব কার্ড (?job= দিলে ওই কারিগরের চালান)। টাকার কোনো অঙ্ক এখানে দেখানো হয় না */
export default async function PrintJob({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ auto?: string; job?: string }> }) {
  await requirePerm("production.view");
  const id = Number((await params).id), sp = await searchParams;
  if (!Number.isInteger(id) || id <= 0 || id > 2e9 || !(await productionReady())) notFound();
  const p = await loadOrder(id);
  if (!p) notFound();
  const j = sp.job ? p.jobs.find((x) => x.id === Number(sp.job)) : null;
  if (sp.job && !j) notFound();
  const [qs, [co], sup] = await Promise.all([
    quotesFor([p.order.quoteId]),
    db.select().from(companies).where(eq(companies.active, true)).orderBy(asc(companies.id)).limit(1),
    j?.supplierId ? db.execute(sql`select phone from suppliers where id = ${j.supplierId}`) : Promise.resolve({ rows: [] }),
  ]);
  const q = qs.get(p.order.quoteId ?? 0);
  const rows = cardRows(p, q, orderPapers(p, q));
  const phone = (sup.rows[0] as { phone?: string } | undefined)?.phone ?? "";
  const step = j ? p.steps.find((s) => s.id === j.stepId) : undefined;
  const text = j ? [`*${co?.nameBn || co?.name || ""}*`, `চালান ${poNo(id)}-${j.id}`, "", p.order.title, `কাজ: ${jobName(p, j)}`, `পরিমাণ: ${num(j.qty)}`, `তারিখ: ${fmtDate(j.date, "bn")}`, p.order.due ? `দিতে হবে: ${fmtDate(p.order.due, "bn")}` : "", j.note ?? ""].filter((x, i) => x || i === 2).join("\n") : cardText(p, rows);
  const css = `
    @page { size: A4; margin: 14mm; }
    html, body { background: #e5e7eb; }
    .sheet { background: #fff; color: #000; margin: 16px auto; box-shadow: 0 2px 10px rgba(0,0,0,.15); width: 210mm; max-width: 100%; padding: 14mm; font-size: 15px; line-height: 1.5 }
    .sheet table { width: 100%; border-collapse: collapse; margin-top: 14px }
    .sheet th { background: #f1f3f5; text-align: left; print-color-adjust: exact; -webkit-print-color-adjust: exact }
    .sheet th, .sheet td { border: 1px solid #999; padding: 7px; vertical-align: top; white-space: pre-line }
    .r { text-align: right !important } .b { font-weight: 700 }
    .pbar { display: flex; gap: 8px; justify-content: center; padding: 12px; flex-wrap: wrap }
    .pbtn { border: 1px solid #9ca3af; background: #fff; border-radius: 8px; padding: 6px 14px; font-size: 14px; cursor: pointer; text-decoration: none; color: #111 }
    .pbtn-main { background: #0d6efd; border-color: #0d6efd; color: #fff; font-weight: 600 }
    @media print { html, body { background: #fff !important } .pbar { display: none !important } .sheet { margin: 0 !important; box-shadow: none !important; width: auto; padding: 0 } }`;
  const sign = (t: string) => <div style={{ borderTop: "1px solid #000", paddingTop: 4, minWidth: 170, textAlign: "center" }}>{t}</div>;
  return (
    <>
      <style>{css}</style>
      <PrintBar auto={sp.auto === "1"} lang="bn" share={{ text, phones: phone ? [{ label: j?.supplier ?? "", phone }] : [], fileName: j ? `${poNo(id)}-${j.id}` : poNo(id) }} links={[]} />
      <div className="sheet">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #000", paddingBottom: 10 }}>
          <div><CoLogo src={co?.logoUrl} h={48} center={false} /><div className="b" style={{ fontSize: 18 }}>{co?.nameBn || co?.name || ""}</div>{co?.phone && <div>ফোন: {co.phone}</div>}</div>
          <div className="r"><div className="b" style={{ fontSize: 24 }}>{j ? "কাজের চালান" : "জব কার্ড"}</div><div>{poNo(id)}{j ? `-${j.id}` : ""}</div><div>{fmtDate(j ? j.date : p.order.date, "bn")}</div></div>
        </div>
        {j && <div style={{ marginTop: 14 }}>বরাবর<div className="b" style={{ fontSize: 17 }}>{j.supplier ?? "—"}</div>{phone && <div>{phone}</div>}</div>}
        <div className="b" style={{ fontSize: 20, marginTop: 14 }}>{p.order.title}</div>
        {p.order.edition && <div>{p.order.edition}</div>}
        {j && (
          <table><thead><tr><th>কাজ</th><th className="r">দেওয়া হলো</th></tr></thead><tbody><tr><td className="b">{jobName(p, j)}{j.note ? `\n${j.note}` : ""}</td><td className="r b" style={{ fontSize: 18 }}>{num(j.qty)}</td></tr></tbody></table>
        )}
        <table><tbody>{rows.filter(([k]) => !j || !step || (step.lane === "inner" ? !/^কভার/.test(k) : step.lane === "cover" ? !/^ভিতর/.test(k) : !/কাগজ|প্লেট/.test(k))).filter(([k]) => !j || k !== "পরিমাণ").map(([k, v]) => <tr key={k}><td className="b" style={{ width: "32%" }}>{k}</td><td>{v}</td></tr>)}</tbody></table>
        {!j && (
          <table>
            <thead><tr><th>ধাপ</th><th>কে করবে</th><th className="r">দেওয়া</th><th className="r">ফেরত</th><th>তারিখ ও সই</th></tr></thead>
            <tbody>
              {[...p.steps].filter((s) => s.kind !== "plate").sort((a, b) => ["inner", "cover", "final"].indexOf(a.lane) - ["inner", "cover", "final"].indexOf(b.lane) || a.seq - b.seq).map((s) => {
                const c = p.calc.steps.get(s.id);
                return <tr key={s.id}><td>{stepTitle(p.steps, s.lane, s.name)}</td><td>{[...new Set(p.jobs.filter((x) => x.stepId === s.id).map((x) => x.supplier).filter(Boolean))].join(", ")}</td><td className="r">{c?.given ? num(c.given) : ""}</td><td className="r">{c?.good ? num(c.good) : ""}</td><td style={{ height: 34 }} /></tr>;
              })}
            </tbody>
          </table>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 70 }}>{j ? <>{sign("যিনি বুঝে নিলেন")}{sign("যিনি দিলেন")}</> : <><span />{sign("দায়িত্বপ্রাপ্ত")}</>}</div>
      </div>
    </>
  );
}
