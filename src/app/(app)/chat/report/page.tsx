import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { chatReady, plusReady } from "@/lib/chat";
import { getLang } from "@/lib/i18n";

export const metadata = { title: "চ্যাটের রিপোর্ট" };

const DAYS = [7, 30, 90];

/** চ্যাটের রিপোর্ট: কত চ্যাট, উত্তর দিতে কত সময়, কে কত উত্তর ও অর্ডার নিলেন */
export default async function ChatReport({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  await requirePerm("chat.use");
  await requirePerm("reports.view");
  const en = (await getLang()) === "en";
  const L = (b: string, e: string) => (en ? e : b);
  const n = (x: number) => Number(x).toLocaleString(en ? "en-GB" : "bn-BD");
  const tk = (x: number) => `৳ ${Number(x).toLocaleString(en ? "en-IN" : "bn-BD", { maximumFractionDigits: 0 })}`;
  const back = <Link href="/chat" className="text-sm text-brand hover:underline">← {L("চ্যাট ইনবক্স", "Chat inbox")}</Link>;
  if (!((await chatReady()) && (await plusReady())))
    return <div className="space-y-3">{back}<p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{L("আগে Neon-এ messenger-5.sql চালাতে হবে।", "Run messenger-5.sql in Neon first.")}</p></div>;
  const q = Number((await searchParams).d);
  const days = DAYS.includes(q) ? q : 7;
  // আজসহ শেষ এতগুলো দিন, ঢাকার সময়ে
  const from = sql`((date_trunc('day', now() at time zone 'Asia/Dhaka') - make_interval(days => ${days - 1})) at time zone 'Asia/Dhaka')`;
  const day = (c: ReturnType<typeof sql>) => sql`(${c} at time zone 'Asia/Dhaka')::date`;
  // কাস্টমার লেখার পরে প্রথম উত্তর: পরপর কয়েকটা লিখলে প্রথমটা থেকে সময় ধরি
  const runs = sql`m as (select id, chat_id, dir, at, sent_by, lag(dir) over (partition by chat_id order by at, id) as prev from chat_messages where dir <> 'note' and status not in ('failed') and at >= ${from} - interval '7 days'),
    r as (select a.chat_id, a.at, (select min(b.at) from m b where b.chat_id = a.chat_id and b.dir = 'out' and b.at >= a.at) as ans from m a where a.dir = 'in' and a.prev is distinct from 'in' and a.at >= ${from})`;
  const [tot, rep, byDay, staff, books, ord] = await Promise.all([
    db.execute(sql`select count(distinct chat_id) filter (where dir = 'in')::int as chats, count(*) filter (where dir = 'in')::int as i, count(*) filter (where dir = 'out' and status <> 'failed')::int as o,
      (select count(*)::int from chats where created_at >= ${from}) as fresh from chat_messages where at >= ${from}`),
    db.execute(sql`with ${runs} select count(*)::int as n, count(ans)::int as a, count(*) filter (where ans <= at + interval '1 hour')::int as h, percentile_cont(0.5) within group (order by extract(epoch from ans - at)) filter (where ans is not null)::float as med from r`),
    db.execute(sql`select ${day(sql`at`)}::text as d, count(distinct chat_id)::int as c from chat_messages where dir = 'in' and at >= ${from} group by 1 order by 1`),
    db.execute(sql`select coalesce(s.uid, o.uid) as uid, coalesce(nullif(u.full_name, ''), u.username) as name, coalesce(s.c, 0)::int as c, coalesce(s.m, 0)::int as m, coalesce(o.n, 0)::int as n, coalesce(o.t, 0)::float as t
      from (select sent_by as uid, count(distinct chat_id) as c, count(*) as m from chat_messages where dir = 'out' and status <> 'failed' and at >= ${from} group by 1) s
      full join (select created_by as uid, count(*) as n, sum(total) as t from chat_orders where created_at >= ${from} group by 1) o on o.uid = s.uid
      left join users u on u.id = coalesce(s.uid, o.uid) order by m desc, n desc`),
    db.execute(sql`select a->>'n' as name, count(*)::int as n from chat_messages m, jsonb_array_elements(m.atts) a where m.dir = 'out' and m.status = 'sent' and a->>'t' = 'card' and m.at >= ${from} group by 1 order by 2 desc, 1 limit 10`),
    db.execute(sql`select count(*)::int as n, coalesce(sum(total), 0)::float as t from chat_orders where created_at >= ${from}`),
  ]);
  const t = tot.rows[0] as { chats: number; i: number; o: number; fresh: number };
  const p = rep.rows[0] as { n: number; a: number; h: number; med: number | null };
  const o = ord.rows[0] as { n: number; t: number };
  const has = new Map((byDay.rows as { d: string; c: number }[]).map((x) => [x.d, x.c]));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
  const bars = Array.from({ length: days }, (_, k) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) - (days - 1 - k) * 86400_000).toISOString().slice(0, 10);
    return { d, c: has.get(d) ?? 0 };
  });
  const max = Math.max(1, ...bars.map((b) => b.c));
  const dur = (s: number | null) => (s === null ? "–" : s < 90 ? L(`${n(Math.max(1, Math.round(s)))} সেকেন্ড`, `${Math.max(1, Math.round(s))} sec`) : s < 5400 ? L(`${n(Math.round(s / 60))} মিনিট`, `${Math.round(s / 60)} min`) : L(`${n(Math.round(s / 360) / 10)} ঘণ্টা`, `${Math.round(s / 360) / 10} h`));
  const dl = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(en ? "en-GB" : "bn-BD", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  const K = [
    [L("কতজন মেসেজ দিয়েছেন", "People who messaged"), n(t.chats), L(`নতুন ${n(t.fresh)} জন`, `${t.fresh} new`)],
    [L("উত্তর দিতে সাধারণত", "Typical reply time"), dur(p.med), p.n ? L(`১ ঘণ্টার মধ্যে ${n(Math.round((p.h / p.n) * 100))}%`, `${Math.round((p.h / p.n) * 100)}% within 1 hour`) : ""],
    [L("উত্তর পাননি", "Never answered"), n(p.n - p.a), L(`${n(p.n)} বারের মধ্যে`, `out of ${p.n} times`)],
    [L("চ্যাট থেকে অর্ডার", "Orders from chat"), n(o.n), tk(o.t)],
  ];
  const th = "px-3 py-2 text-left font-semibold", td = "border-t border-gray-100 px-3 py-2";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>{back}<h1 className="text-xl font-bold">{L("চ্যাটের রিপোর্ট", "Chat report")}</h1></div>
        <div className="flex gap-1">{DAYS.map((x) => <Link key={x} href={`/chat/report?d=${x}`} aria-current={x === days ? "page" : undefined} className={`grid min-h-10 place-items-center rounded-full px-4 text-sm ${x === days ? "bg-brand font-semibold text-white" : "bg-gray-200 hover:bg-gray-300"}`}>{L(`শেষ ${n(x)} দিন`, `Last ${x} days`)}</Link>)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {K.map(([a, b, c]) => <div key={a} className="rounded-xl border border-gray-200 bg-white p-4"><div className="text-sm text-gray-700">{a}</div><div className="text-2xl font-bold tabular-nums">{b}</div><div className="text-sm text-gray-600">{c}</div></div>)}
      </div>
      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">{L("কোন দিন কতজন মেসেজ দিয়েছেন", "People who messaged, by day")}</h2>
        <div className="flex h-44 items-end gap-1 overflow-x-auto">
          {bars.map((b, k) => (
            <div key={b.d} title={`${dl(b.d)}: ${n(b.c)}`} className="flex h-full min-w-2 flex-1 flex-col items-center justify-end gap-1">
              {days === 7 && <span className="text-xs font-semibold tabular-nums">{n(b.c)}</span>}
              <div className="w-full max-w-14 rounded-t bg-brand" style={{ height: `${b.c ? Math.max(3, (b.c / max) * 72) : 0}%` }} />
              <span className="h-4 text-[11px] whitespace-nowrap text-gray-600">{days === 7 || k % (days === 30 ? 5 : 15) === 0 ? dl(b.d) : ""}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <h2 className="p-3 font-semibold">{L("কে কত কাজ করেছেন", "By staff member")}</h2>
          <table className="w-full text-sm">
            <thead className="bg-gray-50"><tr><th className={th}>{L("নাম", "Name")}</th><th className={`${th} text-right`}>{L("কতজনকে উত্তর", "People answered")}</th><th className={`${th} text-right`}>{L("মেসেজ", "Messages")}</th><th className={`${th} text-right`}>{L("অর্ডার", "Orders")}</th><th className={`${th} text-right`}>{L("টাকা", "Amount")}</th></tr></thead>
            <tbody>
              {(staff.rows as { uid: number | null; name: string | null; c: number; m: number; n: number; t: number }[]).map((x, i) => <tr key={i}><td className={td}>{x.name ?? L("ERP-র বাইরে (Facebook বা ফোন)", "Outside this system (Facebook or phone)")}</td>{[n(x.c), n(x.m), n(x.n), tk(x.t)].map((v, k) => <td key={k} className={`${td} text-right tabular-nums`}>{v}</td>)}</tr>)}
              {!staff.rows.length && <tr><td colSpan={5} className={`${td} text-gray-600`}>{L("এই সময়ে কোনো উত্তর নেই", "No replies in this period")}</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <h2 className="p-3 font-semibold">{L("যে বইয়ের কার্ড বেশি পাঠানো হয়েছে", "Most shared books")}</h2>
          <table className="w-full text-sm">
            <tbody>
              {(books.rows as { name: string; n: number }[]).map((x) => <tr key={x.name}><td className={td}>{x.name}</td><td className={`${td} text-right tabular-nums`}>{L(`${n(x.n)} বার`, `${x.n} times`)}</td></tr>)}
              {!books.rows.length && <tr><td className={`${td} text-gray-600`}>{L("এই সময়ে কোনো কার্ড পাঠানো হয়নি", "No cards sent in this period")}</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
      <p className="text-xs text-gray-600">{L("অর্ডারের হিসাব চ্যাট থেকে বানানো ড্রাফট ধরে। পরে বাতিল হলেও এখানে থাকে, তাই আসল বিক্রি বিক্রয় রিপোর্টে দেখুন।", "Orders count drafts created from chat, including any cancelled later. See the sales report for actual sales.")}</p>
    </div>
  );
}
