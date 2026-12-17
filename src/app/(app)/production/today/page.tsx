import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { fmtDate, todayDhaka } from "@/lib/docs";
import { loadRunning, paperPlan, pressReady, pressSettings, quotesFor, reprints, schedule } from "@/lib/press";
import { dayDiff } from "@/lib/press-calc";
import { productionReady } from "@/lib/production";
import { money, num, poNo, stepTitle } from "@/lib/production-calc";
import { qtNo } from "@/lib/quote-calc";
import { NotReady } from "../NotReady";
import { NeedSql6, ProdNav } from "../ProdNav";

export const metadata = { title: "আজ যা দেখবেন" };

type Todo = { k: string; title: string; sub: string; href: string; btn: string; hot?: boolean };

export default async function Today() {
  const user = await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  if (!(await pressReady())) return <div className="space-y-4"><ProdNav user={user} at="today" /><NeedSql6 /></div>;
  const quote = user.perms.has("production.quote"), today = todayDhaka();
  const [run, set] = await Promise.all([loadRunning(), pressSettings()]);
  const [{ rows: papers, unknown }, rep, open] = await Promise.all([
    quotesFor(run.map((p) => p.order.quoteId)).then((q) => paperPlan(run, q)),
    quote ? reprints(set) : [],
    quote ? db.execute(sql`select t.id, t.title, coalesce(c.name, t.customer_name) as who, t.price_total::float as price, (${today}::date - t.doc_date) as days from production_quotes t left join customers c on c.id = t.customer_id
      where t.status = 'open' and t.kind = 'client' and t.doc_date <= ${today}::date - 3 and t.doc_date > ${today}::date - 60 order by t.doc_date limit 8`) : { rows: [] },
  ]);
  const p = schedule(run, set.caps);
  const todo: Todo[] = [];
  for (const s of p.slots) {
    const d = s.t.due ? dayDiff(s.t.due, today) : null;
    if (d !== null && d < 0) todo.push({ k: `o${s.t.id}`, title: `${s.t.title}: দেওয়ার তারিখ ${num(-d)} দিন পার`, sub: `${poNo(s.t.id)}। কথা ছিল ${fmtDate(s.t.due, "bn")}, এই গতিতে শেষ হবে ${fmtDate(s.end, "bn")}`, href: `/production/${s.t.id}`, btn: "অর্ডার দেখুন", hot: true });
    else if (s.late) todo.push({ k: `l${s.t.id}`, title: `${s.t.title}: ${num(s.late)} দিন দেরি হতে পারে`, sub: `${poNo(s.t.id)}। দেওয়ার কথা ${fmtDate(s.t.due, "bn")}, এই গতিতে শেষ হবে ${fmtDate(s.end, "bn")}`, href: "/production/schedule", btn: "সময়সূচি দেখুন", hot: true });
  }
  for (const x of run) {
    const c = x.calc, o = x.order;
    if (c.bind.wait > 0) todo.push({ k: `s${o.id}`, title: `${o.title}: ${num(c.bind.wait)}টা তৈরি`, sub: `${poNo(o.id)}। ${o.customer ? `${o.customer}কে দেওয়া ও বিল করা বাকি` : "গুদামে পাঠানো বাকি"}`, href: `/production/${o.id}`, btn: o.customer ? "দিন ও বিল করুন" : "গুদামে পাঠান" });
    if (c.canBind > 0) todo.push({ k: `b${o.id}`, title: `${o.title}: ${num(c.canBind)}টা বাঁধাইয়ে দেওয়া যাবে`, sub: `${poNo(o.id)}। আগের সব কাজ শেষ`, href: `/production/${o.id}`, btn: "বাঁধাইয়ে দিন" });
    // ৭ দিনের বেশি কারিগরের কাছে পড়ে আছে
    for (const j of x.jobs) {
      const left = j.qty - j.good - j.waste, d = dayDiff(today, j.date), s = x.steps.find((y) => y.id === j.stepId);
      if (left > 0 && d >= 7 && s) todo.push({ k: `j${j.id}`, title: `${j.supplier ?? "কারিগর"}: ${num(left)}টা ${num(d)} দিন ধরে আছে`, sub: `${o.title} (${poNo(o.id)}), ${stepTitle(x.steps, s.lane, s.name)}`, href: `/production/${o.id}`, btn: "অর্ডার দেখুন" });
    }
  }
  const buy = papers.filter((r) => r.buy > 0);
  if (buy.length) todo.push({ k: "paper", title: `কাগজ কিনতে হবে: ${buy.map((r) => `${r.name} ${num(r.buy)} রিম`).join(", ")}`, sub: quote && buy.some((r) => r.rate) ? `প্রায় ${money(buy.reduce((a, r) => a + r.buy * r.rate, 0))}` : "চলতি অর্ডারের জন্য", href: "/production/paper", btn: "কাগজ দেখুন", hot: true });
  const blind = papers.filter((r) => r.need > 0 && r.have === null);
  if (blind.length) todo.push({ k: "blind", title: `কাগজ লাগবে: ${blind.map((r) => `${r.name} ${num(Math.ceil(r.need))} রিম`).join(", ")}`, sub: "হাতে কত আছে জানা নেই, স্টকের আইটেম দেখিয়ে দিন", href: "/production/paper", btn: "দেখিয়ে দিন" });
  if (unknown.length) todo.push({ k: "unk", title: `${num(unknown.length)}টা অর্ডারে কোন কাগজ লাগবে লেখা নেই`, sub: unknown.slice(0, 3).map((x) => x.order.title).join(", "), href: "/production/paper", btn: "লিখে দিন" });
  const noDue = p.slots.filter((s) => !s.t.due);
  if (noDue.length) todo.push({ k: "due", title: `${num(noDue.length)}টা কাজ কবে দিতে হবে লেখা নেই`, sub: noDue.slice(0, 3).map((s) => s.t.title).join(", "), href: "/production/schedule", btn: "তারিখ দিন" });
  const need = rep.filter((r) => r.need);
  for (const r of need.slice(0, 5)) todo.push({ k: `r${r.id}`, title: `${r.name}: ${r.stock <= 0 ? "শেষ হয়ে গেছে" : `${num(r.days ?? 0)} দিনে ফুরাবে`}`, sub: `হাতে ${num(Math.max(0, r.stock))}, মাসে বিক্রি প্রায় ${num(Math.round(r.month))}`, href: "/production/reprint", btn: "পুনর্মুদ্রণ দেখুন" });
  if (need.length > 5) todo.push({ k: "rmore", title: `আরও ${num(need.length - 5)}টা বই ফুরিয়ে আসছে`, sub: "", href: "/production/reprint", btn: "সব দেখুন" });
  for (const q of open.rows as { id: number; title: string; who: string | null; price: number; days: number }[]) todo.push({ k: `q${q.id}`, title: `${q.who ?? "ক্লায়েন্ট"}: দর দেওয়ার ${num(Number(q.days))} দিন হলো`, sub: `${q.title}, ${money(q.price)} (${qtNo(Number(q.id))})। একবার খোঁজ নিন।`, href: `/production/quotes/${q.id}`, btn: "কোটেশন দেখুন" });
  const soon = p.slots.filter((s) => s.t.due && dayDiff(s.t.due, today) >= 0 && dayDiff(s.t.due, today) <= 10).sort((a, b) => a.t.due!.localeCompare(b.t.due!));
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="today" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto"><h1 className="text-xl font-bold">আজ যা দেখবেন</h1><p className="text-sm text-gray-700">সব পাতা ঘুরতে হবে না। যেটায় নজর দরকার, শুধু সেটাই এখানে আসে।</p></div>
        {quote && <Link href="/production/quotes/new" className="btn-primary">+ নতুন দর</Link>}
        {user.perms.has("production.work") && <Link href="/production/new" className="btn-outline">+ নতুন অর্ডার</Link>}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card divide-y divide-gray-100 p-0" aria-label="করার কাজ">
          {!todo.length && <p className="p-6 text-lg font-medium text-green-800">আজ বিশেষ কিছু বাকি নেই।</p>}
          {todo.map((t) => (
            <div key={t.k} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-56 flex-1"><p className={`font-semibold ${t.hot ? "text-orange-800" : ""}`}>{t.title}</p>{t.sub && <p className="text-sm text-gray-600">{t.sub}</p>}</div>
              <Link href={t.href} className="btn-outline">{t.btn}</Link>
            </div>
          ))}
        </section>
        <aside className="space-y-4">
          <section className="grid grid-cols-2 gap-4 rounded-xl bg-[#0b2350] p-4 text-white">
            <div><p className="text-sm text-blue-100">চলতি কাজ</p><p className="text-3xl font-bold tabular-nums">{num(run.length)}</p></div>
            <div><p className="text-sm text-blue-100">দেরি হতে পারে</p><p className="text-3xl font-bold tabular-nums">{num(p.slots.filter((s) => s.late).length)}</p></div>
          </section>
          <section className="card">
            <h2 className="font-bold">১০ দিনের মধ্যে দিতে হবে</h2>
            {!soon.length && <p className="mt-1 text-sm text-gray-600">কিছু নেই</p>}
            <ul className="mt-1 divide-y divide-gray-100">{soon.map((s) => <li key={s.t.id} className="flex justify-between gap-3 py-2"><Link href={`/production/${s.t.id}`} className="hover:underline">{s.t.title}</Link><span className={`whitespace-nowrap ${s.late ? "font-semibold text-orange-800" : "text-gray-700"}`}>{fmtDate(s.t.due, "bn")}</span></li>)}</ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
