import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { pressReady, pressSettings, reprints } from "@/lib/press";
import { productionReady } from "@/lib/production";
import { num } from "@/lib/production-calc";
import { NotReady } from "../NotReady";
import { NeedSql6, ProdNav } from "../ProdNav";
import { ReprintSet } from "./ReprintSet";

export const metadata = { title: "কোন বই আবার ছাপব" };

export default async function ReprintPage({ searchParams }: { searchParams: Promise<{ q?: string; pub?: string }> }) {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100), pub = Number(sp.pub) > 0 && Number(sp.pub) < 2e9 ? Number(sp.pub) : 0;
  const ok = await pressReady();
  const set = await pressSettings();
  const [rows, pubs] = ok ? await Promise.all([reprints(set, { q, pub }), db.execute(sql`select p.id, coalesce(nullif(p.name_bn, ''), p.name) as name from publications p where exists (select 1 from items i where i.publication_id = p.id and i.active) order by 2 limit 500`)]) : [[], { rows: [] }];
  const need = rows.filter((r) => r.need).length;
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="reprint" />
      <div><h1 className="text-xl font-bold">কোন বই আবার ছাপব</h1><p className="text-sm text-gray-700">গত ৯০ দিনের বিক্রি আর হাতের স্টক মিলিয়ে কোন বই কবে ফুরাবে।{need > 0 && <b className="text-orange-800"> এখন {num(need)}টা বই ছাপার কথা ভাবতে হবে।</b>}</p></div>
      {!ok ? <NeedSql6 /> : (
        <>
          <div className="card space-y-3">
            <form className="grid gap-2 sm:grid-cols-[1.4fr_1fr_auto]">
              <label><span className="label">খুঁজুন</span><input name="q" defaultValue={q} className="input" placeholder="বইয়ের নাম বা কোড" /></label>
              <label><span className="label">কোন বই দেখব</span><select name="pub" defaultValue={pub || ""} className="input"><option value="">যেগুলোর প্রোডাকশন অর্ডার আছে</option>{(pubs.rows as { id: number; name: string }[]).map((p) => <option key={p.id} value={p.id}>সাথে {p.name}-এর সব বই</option>)}</select></label>
              <div className="flex items-end gap-2"><button className="btn-primary py-2">দেখুন</button>{(q || pub > 0) && <Link href="/production/reprint" className="btn-outline py-2">রিসেট</Link>}</div>
            </form>
            <ReprintSet lead={set.lead} months={set.months} />
          </div>
          {!rows.length && <p className="card text-gray-700">{q || pub ? "এই খোঁজে কিছু নেই।" : "প্রোডাকশন অর্ডার আছে এমন কোনো বই এখনো নেই। উপরে নিজের প্রকাশনীর নাম বাছলে তাদের সব বই আসবে।"}</p>}
          <div className="card divide-y divide-gray-100 p-0">
            {rows.map((r) => (
              <div key={r.id} data-book={r.id} className="grid grid-cols-3 items-center gap-x-4 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,1.7fr)_repeat(4,minmax(0,1fr))_200px]">
                <div className="col-span-3 lg:col-span-1"><span className="font-semibold">{r.name}</span><span className="block text-sm text-gray-600">{[r.sku, r.pages ? `${num(r.pages)} পৃষ্ঠা` : "", r.plates ? "প্লেট আছে" : ""].filter(Boolean).join(" · ")}</span></div>
                <div><span className="block text-sm text-gray-600">হাতে</span>{num(r.stock)}</div>
                <div><span className="block text-sm text-gray-600">ছাপা চলছে</span>{r.coming ? num(r.coming) : "—"}</div>
                <div><span className="block text-sm text-gray-600">মাসে বিক্রি</span>{r.month ? num(r.month < 10 ? r.month : Math.round(r.month)) : "নেই"}</div>
                <div className={r.need ? "font-semibold text-orange-800" : r.days === null ? "text-gray-600" : "font-medium text-green-800"}><span className="block text-sm font-normal text-gray-600">ফুরাবে</span>{r.days === null ? "বিক্রি নেই" : r.stock <= 0 ? "শেষ" : `${num(r.days)} দিনে`}</div>
                <div className="col-span-2 lg:col-span-1">{r.month > 0 && <Link href={`/production/quotes/new?book=${r.id}&qty=${r.want}`} className={`${r.need ? "btn-primary" : "btn-outline"} block w-full text-center`}>{num(r.want)} কপির হিসাব</Link>}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-600">নতুন বই ৯০ দিনের কম হলে যত দিন হয়েছে তত দিনের গড় ধরা হয়। রমজান বা বইমেলার মতো বিশেষ সময়ের বিক্রি আলাদা করে ধরা হয় না, সেটা নিজে মাথায় রাখবেন।</p>
        </>
      )}
    </div>
  );
}
