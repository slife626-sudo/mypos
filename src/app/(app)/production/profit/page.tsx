import Link from "next/link";
import { sql } from "drizzle-orm";
import { requirePerm } from "@/lib/auth";
import { quotesFor } from "@/lib/press";
import { compareRows } from "@/lib/press-calc";
import { loadProduction, productionReady } from "@/lib/production";
import { money, num, poNo } from "@/lib/production-calc";
import { STEP_BN, type QStep } from "@/lib/quote-calc";
import { NotReady } from "../NotReady";
import { ProdNav } from "../ProdNav";

export const metadata = { title: "আসল লাভ" };

export default async function Profit() {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const all = (await loadProduction(sql`o.status <> 'cancelled' and (o.quote_id is not null or o.customer_id is not null)`, undefined, 200)).filter((p) => p.costs.length);
  const quotes = await quotesFor(all.map((p) => p.order.quoteId));
  const jobs = all.map((p) => {
    const q = quotes.get(p.order.quoteId ?? 0);
    const rows = q ? compareRows(q, p.steps, p.costs) : [];
    const est = rows.reduce((a, r) => a + r.est, 0), act = p.calc.spend + p.calc.carriedIn;
    const bill = p.deliveries.filter((d) => d.saleStatus === "posted").reduce((a, d) => a + d.saleTotal, 0);
    return { p, q, rows, est, act, bill, client: Boolean(p.order.customerId), done: p.order.status === "done", want: q && !q.own ? q.price - est : null };
  });
  // শেষ হওয়া কাজ থেকে শেখা: কোন খাতে বারবার বেশি বা কম লাগছে
  const fin = jobs.filter((j) => j.done && j.q);
  const learn = (["paper", "plate", "print", "work", "bind", "other"] as QStep[]).map((s) => {
    const l = fin.map((j) => j.rows.filter((r) => r.step === s)).filter((l) => l.some((r) => r.est > 0) && l.some((r) => r.act > 0));
    const est = l.flat().reduce((a, r) => a + r.est, 0), act = l.flat().reduce((a, r) => a + r.act, 0);
    return { s, n: l.length, est, act, pct: est > 0 ? Math.round((act / est - 1) * 100) : 0 };
  }).filter((x) => x.n > 0);
  const off = learn.filter((x) => x.n >= 2 && Math.abs(x.pct) >= 5);
  const sign = (n: number) => (Math.abs(n) < 0.5 ? "সমান" : `${money(Math.abs(n))} ${n > 0 ? "বেশি" : "কম"}`);
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="profit" />
      <div><h1 className="text-xl font-bold">আসল লাভ</h1><p className="text-sm text-gray-700">দর দেওয়ার সময় যা ধরেছিলেন, আর বিল আসার পরে যা দাঁড়াল। কাজের নামে চাপ দিলে খাতওয়ারি দেখাবে।</p></div>
      {off.length > 0 && (
        <section className="rounded-xl bg-orange-50 p-4 text-orange-950">
          <h2 className="font-bold">দরের তালিকায় এগুলো মিলিয়ে নিন</h2>
          <ul className="mt-1 space-y-0.5">{off.map((x) => <li key={x.s}>{num(x.n)}টা শেষ হওয়া কাজে {STEP_BN[x.s]} বাবদ যা ধরা হয়েছিল তার চেয়ে গড়ে {num(Math.abs(x.pct))}% {x.pct > 0 ? "বেশি" : "কম"} লেগেছে।</li>)}</ul>
          <Link href="/production/rates" className="btn-outline mt-3 inline-block bg-white">দরের তালিকা খুলুন</Link>
        </section>
      )}
      {!jobs.length && <p className="card text-gray-700">এখনো দেখানোর মতো কিছু নেই। খরচের হিসাব থেকে "কাজ শুরু করুন" দিয়ে অর্ডার বানিয়ে বিল লিখলে এখানে তুলনা আসবে।</p>}
      <div className="space-y-3">
        {jobs.map(({ p, q, rows, est, act, bill, client, done, want }) => {
          const mx = Math.max(1, ...rows.flatMap((r) => [r.est, r.act]));
          const got = bill - act;
          return (
            <details key={p.order.id} data-job={p.order.id} className="card p-0">
              <summary className="grid cursor-pointer grid-cols-2 items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]">
                <div className="col-span-2 md:col-span-1"><span className="font-semibold">{p.order.title}</span><span className="block text-sm text-gray-600">{[poNo(p.order.id), p.order.customer ?? "নিজের বই", done ? "শেষ" : "চলছে, বিল বাকি থাকতে পারে"].join(" · ")}</span></div>
                <div><span className="block text-sm text-gray-600">আগে ধরা খরচ</span><b className="tabular-nums">{q ? money(est) : "হিসাব নেই"}</b></div>
                <div><span className="block text-sm text-gray-600">আসল খরচ</span><b className="tabular-nums">{money(act)}</b>{q && done && <span className={`block text-sm ${act > est + 0.5 ? "text-red-700" : "text-green-800"}`}>{sign(act - est)}</span>}</div>
                {client ? <div><span className="block text-sm text-gray-600">{bill ? (got < 0 ? (done ? "ক্ষতি" : "এ পর্যন্ত ঘাটতি") : done ? "আসল লাভ" : "এ পর্যন্ত লাভ") : "বিল হয়নি"}</span>{bill > 0 && <b className={`tabular-nums ${got < 0 ? "text-red-700" : "text-green-800"}`}>{money(Math.abs(got))}</b>}{want !== null && <span className="block text-sm text-gray-600">হওয়ার কথা ছিল {money(want)}</span>}</div>
                  : <div><span className="block text-sm text-gray-600">প্রতি কপি</span><b className="tabular-nums">{p.calc.bind.unit ? money(p.calc.bind.unit, 2) : "—"}</b>{q && <span className="block text-sm text-gray-600">ধরা ছিল {money(est / q.qty, 2)}</span>}</div>}
              </summary>
              <div className="border-t border-gray-100 px-4 py-3">
                {q ? rows.map((r) => (
                  <div key={r.k} className="grid grid-cols-[90px_minmax(0,1fr)_110px] items-center gap-3 border-b border-gray-100 py-2 last:border-0 sm:grid-cols-[170px_minmax(0,1fr)_150px]">
                    <span className="text-sm">{r.name}</span>
                    <div><i className="my-0.5 block h-3 min-w-0.5 rounded-sm bg-gray-400" style={{ width: `${(r.est / mx) * 100}%` }} /><i className={`my-0.5 block h-3 min-w-0.5 rounded-sm ${r.act > r.est + 0.5 ? "bg-orange-500" : "bg-[#0b2350]"}`} style={{ width: `${(r.act / mx) * 100}%` }} /></div>
                    <span className="text-right text-sm tabular-nums">{r.act ? <>{money(r.act)}<span className={`block text-xs ${r.act > r.est + 0.5 ? "text-red-700" : "text-green-800"}`}>{sign(r.act - r.est)}</span></> : <span className="text-gray-600">বিল লেখা হয়নি</span>}</span>
                  </div>
                )) : <p className="text-sm text-gray-600">এই কাজ খরচের হিসাব থেকে শুরু হয়নি, তাই তুলনা নেই।</p>}
                {q && <p className="pt-2 text-xs text-gray-600">ধূসর দাগ: আগে ধরা। রঙিন দাগ: আসল, কমলা মানে বেশি লেগেছে।</p>}
                <Link href={`/production/${p.order.id}`} className="mt-2 inline-block text-sm text-brand hover:underline">অর্ডার খুলুন</Link>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
