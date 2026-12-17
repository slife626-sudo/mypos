import Link from "next/link";
import { sql } from "drizzle-orm";
import { requirePerm } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { loadProduction, productionReady } from "@/lib/production";
import { money, num, poNo } from "@/lib/production-calc";
import { NotReady } from "./NotReady";
import { ProdNav } from "./ProdNav";

export const metadata = { title: "প্রোডাকশন" };

const STATUS = { running: ["চলছে", "bg-blue-50 text-blue-800"], done: ["শেষ", "bg-green-50 text-green-800"], cancelled: ["বাতিল", "bg-gray-100 text-gray-600"] } as const;

export default async function ProductionList({ searchParams }: { searchParams: Promise<{ q?: string; st?: string; from?: string; to?: string }> }) {
  const user = await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const st = sp.st && sp.st in STATUS ? (sp.st as keyof typeof STATUS) : "";
  const like = `%${likeEscape(q)}%`;
  const no = Number(q.replace(/^PO-0*/i, ""));
  const where = sql`true
    ${st ? sql`and o.status = ${st}` : sql``} ${isDate(sp.from) ? sql`and o.doc_date >= ${sp.from}` : sql``} ${isDate(sp.to) ? sql`and o.doc_date <= ${sp.to}` : sql``}
    ${q ? sql`and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or o.edition ilike ${like} or o.title ilike ${like} or cu.name ilike ${like} or cu.phone ilike ${like} ${Number.isInteger(no) && no > 0 && no < 2e9 ? sql`or o.id = ${no}` : sql``})` : sql``}`;
  const [rows, active] = await Promise.all([loadProduction(where), loadProduction(sql`o.status <> 'cancelled'`)]);
  const sum = (f: (r: (typeof active)[number]) => number) => active.reduce((a, r) => a + f(r), 0);
  const cards: [string, string, string][] = [
    ["চলমান অর্ডার", num(active.filter((r) => r.order.status === "running").length), ""],
    ["এখনই বাঁধাই করা যাবে", `${num(sum((r) => r.calc.canBind))} কপি`, "ভিতর ও কভার দুটোই তৈরি"],
    ["গুদামে বা ক্লায়েন্টকে দেওয়া বাকি", `${num(sum((r) => r.calc.bind.wait))} কপি`, "কাজ শেষ"],
    ["প্রোডাকশনে আটকে থাকা টাকা", money(sum((r) => r.calc.wip)), "মধ্যবর্তী স্টকের মূল্য"],
  ];

  return (
    <div className="space-y-4">
      <ProdNav user={user} at="" />
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">প্রোডাকশন</h1>
        {user.perms.has("production.work") && <Link href="/production/opening" className="btn-outline">আগের প্লেট ও মাল তোলা</Link>}
        {user.perms.has("production.work") && <Link href="/production/new" className="btn-primary">+ নতুন অর্ডার</Link>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([l, v, s]) => (
          <div key={l} className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-sm text-gray-600">{l}</div>
            <div className="text-2xl font-bold tabular-nums">{v}</div>
            {s && <div className="text-xs text-gray-500">{s}</div>}
          </div>
        ))}
      </div>
      <form className="card grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <label><span className="label">খুঁজুন</span><input name="q" defaultValue={q} className="input" placeholder="বইয়ের নাম, কোড, PO নম্বর" /></label>
        <label><span className="label">অবস্থা</span>
          <select name="st" defaultValue={st} className="input"><option value="">সব</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        </label>
        <label><span className="label">তারিখ থেকে</span><input type="date" name="from" defaultValue={sp.from} className="input" /></label>
        <label><span className="label">তারিখ পর্যন্ত</span><input type="date" name="to" defaultValue={sp.to} className="input" /></label>
        <div className="flex items-end gap-2"><button className="btn-primary py-2">দেখুন</button>{(q || st || sp.from || sp.to) && <Link href="/production" className="btn-outline py-2">রিসেট</Link>}</div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr><th>অর্ডার</th><th>বই</th><th className="text-right">ভিতর / কাজ তৈরি</th><th className="text-right">কভার তৈরি</th><th className="text-right">দেওয়া হয়েছে</th><th className="text-right">প্রতি কপি খরচ</th><th className="text-right">আটকে আছে</th><th>অবস্থা</th></tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={8} className="py-10 text-center text-gray-600">{q || st || sp.from || sp.to ? "এই খোঁজে কোনো অর্ডার নেই" : "এখনো কোনো অর্ডার নেই। \"নতুন অর্ডার\" দিয়ে শুরু করুন।"}</td></tr>}
            {rows.map(({ order: o, calc: c }) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap"><Link href={`/production/${o.id}`} className="font-semibold text-brand hover:underline">{poNo(o.id)}</Link><div className="text-xs text-gray-600">{fmtDate(o.date, "bn")}</div></td>
                <td className="min-w-48"><Link href={`/production/${o.id}`} className="font-medium hover:underline">{o.title}</Link>{(o.customer || o.edition) && <div className="text-xs text-gray-600">{[o.customer && `ক্লায়েন্ট: ${o.customer}`, o.edition].filter(Boolean).join(" · ")}</div>}{o.status === "running" && o.due && <div className={`text-xs ${o.due < todayDhaka() ? "font-semibold text-orange-800" : "text-gray-600"}`}>দিতে হবে {fmtDate(o.due, "bn")}{o.rush && " · জরুরি"}</div>}</td>
                {[c.innerEnd, c.coverEnd].map((e, i) => (
                  <td key={i} className="text-right tabular-nums">{!e ? "—" : <>{num((e?.good ?? 0) + (e?.carried ?? 0))} {(i ? o.coverQty : o.innerQty) > 0 && <span className="text-gray-500">/ {num(i ? o.coverQty : o.innerQty)}</span>}<div className="text-xs text-gray-600">জমা {num(e?.wait ?? 0)}</div></>}</td>
                ))}
                <td className="text-right font-semibold tabular-nums">{num(c.sent)}</td>
                <td className="text-right tabular-nums">{c.bind.unit ? money(c.bind.unit, 2) : "—"}</td>
                <td className="text-right tabular-nums">{money(c.wip)}</td>
                <td><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
