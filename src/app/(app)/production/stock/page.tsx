import Link from "next/link";
import { sql } from "drizzle-orm";
import { requirePerm } from "@/lib/auth";
import { loadProduction, productionReady } from "@/lib/production";
import { money, num, poNo, residualLabel } from "@/lib/production-calc";
import { PrintButton } from "@/components/PrintButton";
import { NotReady } from "../NotReady";

export const metadata = { title: "প্রোডাকশনের মধ্যবর্তী স্টক" };

/** প্রকাশনার নিজের স্টক: কোন বইয়ের ভিতর/কভার কোন অবস্থায় কতটা, কার কাছে */
export default async function WipStock() {
  await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  const all = (await loadProduction(sql`o.status <> 'cancelled'`, sql`title, o.id`)).filter((p) => p.calc.lefts.length || p.calc.residual);
  const total = all.reduce((a, p) => a + p.calc.wip, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-xl font-bold">মধ্যবর্তী স্টক (প্রোডাকশন)</h1>
          <p className="text-sm text-gray-600">প্রকাশনার কাছে থাকা অসম্পূর্ণ বইয়ের মাল। বিক্রয়ের স্টকে এগুলো ধরা হয় না।</p>
        </div>
        <PrintButton label="প্রিন্ট" />
        <Link href="/production" className="btn-outline no-print">সব অর্ডার</Link>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead><tr><th>বই</th><th>জিনিস</th><th>কোথায়</th><th className="text-right">পরিমাণ</th><th className="text-right">প্রতিটা</th><th className="text-right">মূল্য</th></tr></thead>
          <tbody>
            {!all.length && <tr><td colSpan={6} className="py-10 text-center text-gray-600">এখন কোনো মাল প্রোডাকশনে জমা নেই</td></tr>}
            {all.map((p) => {
              const rows = p.calc.lefts;
              const span = rows.length + (p.calc.residual ? 1 : 0);
              const head = (
                <td rowSpan={span} className="align-top"><Link href={`/production/${p.order.id}`} className="font-semibold text-brand hover:underline">{p.order.title}</Link><div className="text-xs text-gray-600">{[poNo(p.order.id), p.order.edition].filter(Boolean).join(" · ")}</div></td>
              );
              // কারিগরের কাছে থাকলে কার কাছে কত
              const who = (stepId: number) => {
                const m = new Map<string, number>();
                for (const j of p.jobs) if (j.stepId === stepId && j.qty > j.good + j.waste) m.set(j.supplier ?? "নাম লেখা নেই", (m.get(j.supplier ?? "নাম লেখা নেই") ?? 0) + j.qty - j.good - j.waste);
                return [...m].map(([k, v]) => `${k} (${num(v)})`).join(", ");
              };
              return [
                ...rows.map((l, i) => (
                  <tr key={`${p.order.id}${l.key}`}>
                    {i === 0 && head}
                    <td>{l.name}</td>
                    <td className={l.atWorker ? "text-orange-800" : "text-gray-700"}>{l.atWorker ? who(l.stepId) : "নিজেদের কাছে"}</td>
                    <td className="text-right font-semibold tabular-nums">{num(l.qty)}</td>
                    <td className="text-right tabular-nums">{money(l.value / l.qty, 2)}</td>
                    <td className="text-right tabular-nums">{money(l.value)}</td>
                  </tr>
                )),
                ...(p.calc.residual ? [<tr key={`${p.order.id}r`}>{!rows.length && head}<td colSpan={4} className="text-gray-700">{residualLabel(p.calc).filter(Boolean).join(": ")}</td><td className="text-right tabular-nums">{money(p.calc.residual)}</td></tr>] : []),
              ];
            })}
          </tbody>
          {all.length > 0 && <tfoot><tr className="bg-gray-50 font-bold"><td colSpan={5} className="px-3 py-2.5">মোট উৎপাদনাধীন মাল</td><td className="px-3 py-2.5 text-right tabular-nums">{money(total)}</td></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
