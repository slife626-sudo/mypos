import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { fmtDate } from "@/lib/docs";
import { productionReady } from "@/lib/production";
import { money, num } from "@/lib/production-calc";
import { qtNo } from "@/lib/quote-calc";
import { NotReady } from "../NotReady";

export const metadata = { title: "খরচের হিসাব ও কোটেশন" };

const ST = { open: ["অপেক্ষায়", "bg-amber-50 text-amber-900"], accepted: ["কাজ শুরু", "bg-green-50 text-green-800"], lost: ["হয়নি", "bg-gray-100 text-gray-600"] } as const;
type R = { id: number; d: string; kind: string; title: string; who: string | null; qty: number; cost: number; price: number; status: keyof typeof ST; order_id: number | null };

export default async function Quotes({ searchParams }: { searchParams: Promise<{ q?: string; st?: string }> }) {
  await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const st = sp.st && sp.st in ST ? sp.st : "";
  const like = `%${likeEscape(q)}%`;
  const no = Number(q.replace(/^QT-0*/i, ""));
  const r = await db.execute(sql`
    select t.id, t.doc_date::text as d, t.kind, t.title, coalesce(c.name, t.customer_name) as who, t.qty, t.cost_total::float as cost, t.price_total::float as price, t.status, t.order_id
    from production_quotes t left join customers c on c.id = t.customer_id
    where true ${st ? sql`and t.status = ${st}` : sql``}
      ${q ? sql`and (t.title ilike ${like} or t.customer_name ilike ${like} or t.customer_phone ilike ${like} or c.name ilike ${like} or c.phone ilike ${like} ${Number.isInteger(no) && no > 0 && no < 2e9 ? sql`or t.id = ${no}` : sql``})` : sql``}
    order by t.id desc limit 300`);
  const rows = r.rows as R[];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">খরচের হিসাব ও কোটেশন</h1>
        <Link href="/production" className="btn-outline">সব অর্ডার</Link>
        <Link href="/production/rates" className="btn-outline">দরের তালিকা</Link>
        <Link href="/production/quotes/new" className="btn-primary">+ নতুন হিসাব</Link>
      </div>
      <form className="card grid gap-2 p-3 sm:grid-cols-[2fr_1fr_auto]">
        <label><span className="label">খুঁজুন</span><input name="q" defaultValue={q} className="input" placeholder="কাজের নাম, ক্লায়েন্ট, মোবাইল, QT নম্বর" /></label>
        <label><span className="label">অবস্থা</span><select name="st" defaultValue={st} className="input"><option value="">সব</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
        <div className="flex items-end gap-2"><button className="btn-primary py-2">দেখুন</button>{(q || st) && <Link href="/production/quotes" className="btn-outline py-2">রিসেট</Link>}</div>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead><tr><th>নম্বর</th><th>কাজ</th><th>কার জন্য</th><th className="text-right">পরিমাণ</th><th className="text-right">আনুমানিক খরচ</th><th className="text-right">দাম</th><th>অবস্থা</th></tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={7} className="py-10 text-center text-gray-600">{q || st ? "এই খোঁজে কিছু নেই" : "এখনো কোনো হিসাব নেই। \"নতুন হিসাব\" দিয়ে শুরু করুন।"}</td></tr>}
            {rows.map((x) => (
              <tr key={x.id}>
                <td className="whitespace-nowrap"><Link href={`/production/quotes/${x.id}`} className="font-semibold text-brand hover:underline">{qtNo(x.id)}</Link><div className="text-xs text-gray-600">{fmtDate(x.d, "bn")}</div></td>
                <td className="min-w-44"><Link href={`/production/quotes/${x.id}`} className="font-medium hover:underline">{x.title}</Link></td>
                <td>{x.kind === "own" ? <span className="text-gray-600">নিজের বই</span> : x.who}</td>
                <td className="text-right tabular-nums">{num(x.qty)}</td>
                <td className="text-right tabular-nums">{money(x.cost)}</td>
                <td className="text-right font-semibold tabular-nums">{x.kind === "own" ? "—" : money(x.price)}</td>
                <td className="whitespace-nowrap"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ST[x.status][1]}`}>{ST[x.status][0]}</span>{x.order_id && <Link href={`/production/${x.order_id}`} className="ml-2 text-sm text-brand hover:underline">অর্ডার</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
