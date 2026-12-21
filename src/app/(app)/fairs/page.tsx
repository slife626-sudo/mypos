import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { fairsReady, listFairs } from "@/lib/fairs";
import { FairForm } from "./OpenFairForm";

export const metadata = { title: "বইমেলা" };

const n = (x: number) => Math.round(x).toLocaleString("bn-BD");
const day = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric" }) : "");

export default async function FairsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const can = user.perms.has("transfers.manage");
  const canCount = can || user.perms.has("transfers.receive");
  if (!canCount) return <p className="card">এই পাতা দেখার অনুমতি নেই।</p>;
  if (!(await fairsReady()))
    return (
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">বইমেলা</h1>
        <p>বইমেলা চালু করতে আগে Neon-এ <b>fairs.sql</b> চালাতে হবে।</p>
      </div>
    );
  const [fairs, whs] = await Promise.all([listFairs(), allowedWarehouses(user, { noFair: true })]);
  // একই মেলা প্রতি বছর একই গুদামে: এক সারিতে সর্বশেষ বছর, নিচে আগের বছরগুলো
  const groups = new Map<number, typeof fairs>();
  for (const f of fairs) groups.set(f.warehouse_id, [...(groups.get(f.warehouse_id) ?? []), f]);
  const series = [...groups.values()].sort((a, b) => Number(b[0].status === "open") - Number(a[0].status === "open") || String(b[0].start_date).localeCompare(String(a[0].start_date)));
  const homes = whs.filter((w) => !fairs.some((f) => f.warehouse_id === w.id));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">🎪 বইমেলা</h1>
        <p className="text-sm text-gray-600">মেলায় বই পাঠান, খরচ লিখুন, মেলা শেষে বাকি বই গুনে বন্ধ করুন। বিক্রি, ফেরত আর লাভ নিজে থেকে হিসাব হবে।</p>
      </div>
      {sp.ok === "deleted" && <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">মেলা মুছে ফেলা হয়েছে। পাঠানো বই থাকলে প্রধান গুদামে ফেরত গেছে।</p>}
      {can && <FairForm warehouses={homes} today={todayDhaka()} />}
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>মেলা</th>
              <th>তারিখ</th>
              <th className="text-right">পাঠানো বই</th>
              <th className="text-right">খরচ</th>
              <th className="text-right">বিক্রি (টাকা)</th>
              <th className="text-right">লাভ / ক্ষতি</th>
              <th>অবস্থা</th>
            </tr>
          </thead>
          <tbody>
            {series.flatMap((g) => g.map((f, i) => (
              <tr key={f.id} className={i ? "bg-gray-50/60 text-gray-700" : g.length > 1 ? "border-t-2" : ""}>
                <td className={i ? "pl-8" : ""}>
                  {i > 0 && <span className="mr-1 text-gray-400" aria-hidden>↳</span>}
                  <Link href={`/fairs/${f.id}`} className={`${i ? "" : "font-semibold"} text-brand hover:underline`}>
                    {f.name}
                  </Link>
                  {!i && g.length > 1 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">🔁 {n(g.length)} বছর</span>}
                  {f.place && <div className="text-xs text-gray-600">{f.place}</div>}
                </td>
                <td className="whitespace-nowrap">
                  {day(f.start_date)}
                  {f.end_date && ` – ${day(f.end_date)}`}
                </td>
                <td className="text-right tabular-nums">{n(f.sent)}</td>
                <td className="text-right tabular-nums">৳ {n(f.exp)}</td>
                <td className="text-right tabular-nums">{f.status === "closed" ? `৳ ${n(f.received ?? 0)}` : "—"}</td>
                <td className="text-right font-semibold tabular-nums">
                  {f.status === "closed" ? (() => {
                    const pr = (f.received ?? 0) - f.cogs - f.exp;
                    return <span className={pr >= 0 ? "text-green-700" : "text-red-700"}>{pr >= 0 ? "+" : "−"}৳ {n(Math.abs(pr))}</span>;
                  })() : "—"}
                </td>
                <td>{f.status === "open" ? <span className="rounded-full bg-green-100 px-2 py-0.5 text-sm text-green-800">চলছে</span> : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-sm text-gray-700">বন্ধ</span>}</td>
              </tr>
            )))}
            {!fairs.length && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-600">
                  এখনো কোনো মেলা নেই। উপরে থেকে নতুন মেলা খুলুন।
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
