import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { CatTabs } from "../CatTabs";
import { CampaignRowActions } from "./CampaignRowActions";

export const metadata = { title: "Campaigns" };

const KIND: Record<string, string> = { discount: "🏷 ছাড়", flash: "⚡ ফ্ল্যাশ সেল", freeship: "🚚 ফ্রি শিপিং" };
const SCOPE: Record<string, string> = { items: "বাছাই করা বই", category: "ক্যাটাগরি", publisher: "প্রকাশনী", author: "লেখক", all: "সব বই" };

/** ওয়েবসাইটের ক্যাম্পেইন / অফার — ছাড় শুধু ওয়েবসাইটে */
export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const canEdit = user.perms.has("item-categories.edit");
  const canAdd = user.perms.has("item-categories.create");
  const sp = await searchParams;
  let rows: R[] = [];
  let missing = false;
  type R = {
    id: number;
    title: string;
    slug: string;
    kind: string;
    color: string;
    image_url: string | null;
    pct: number;
    scope: string;
    scope_name: string | null;
    n: number;
    s_at: string | null;
    e_at: string | null;
    state: "live" | "soon" | "over" | "off";
    on_home: boolean;
    active: boolean;
  };
  try {
    const r = await db.execute(sql`
      select c.id, c.title, c.slug, c.kind, c.color, c.image_url, c.discount_pct::float as pct, c.scope, c.active,
             case c.scope when 'category' then (select coalesce(name_bn, name) from item_categories where id = c.scope_id)
                          when 'publisher' then (select coalesce(name_bn, name) from publications where id = c.scope_id)
                          when 'author' then (select coalesce(name_bn, name) from authors where id = c.scope_id) end as scope_name,
             (select count(*)::int from web_campaign_items ci where ci.campaign_id = c.id) as n,
             to_char(c.starts_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM') as s_at,
             to_char(c.ends_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM') as e_at,
             case when not c.active then 'off' when c.ends_at <= now() then 'over' when c.starts_at > now() then 'soon' else 'live' end as state,
             exists (select 1 from web_sections s where s.source = 'campaign' and (s.settings ->> 'campaignId')::int = c.id) as on_home
      from web_campaigns c order by c.sort_order, c.id`);
    rows = r.rows as R[];
  } catch {
    missing = true;
  }
  const ST = { live: ["চলছে", "bg-green-100 text-green-700"], soon: ["আসছে", "bg-amber-100 text-amber-800"], over: ["শেষ", "bg-gray-100 text-gray-500"], off: ["বন্ধ", "bg-red-100 text-red-700"] };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">ক্যাম্পেইন / অফার</h1>
          <p className="text-sm text-gray-500">ফ্ল্যাশ সেল, ফ্রি শিপিং, প্রকাশনী/লেখক/বিষয়ভিত্তিক ছাড় — সময় শেষ হলে নিজে থেকেই উঠে যায়। ছাড় শুধু ওয়েবসাইটে।</p>
        </div>
        {canAdd && !missing && (
          <Link href="/categories/campaigns/new" className="btn-primary ml-auto">
            ＋ নতুন ক্যাম্পেইন
          </Link>
        )}
      </div>
      <CatTabs active="campaigns" />
      <Flash ok={sp.ok === "saved" ? "সেভ হয়েছে" : sp.ok === "deleted" ? "ক্যাম্পেইন মুছে ফেলা হয়েছে" : undefined} />
      {missing && <div className="card border-amber-300 bg-amber-50 text-sm text-amber-900">আগে Neon-এ <b>sql/campaigns.sql</b> চালান, তারপর এই পাতা কাজ করবে।</div>}
      {!missing && rows.length === 0 && (
        <div className="card py-10 text-center text-gray-500">
          এখনো কোনো ক্যাম্পেইন নেই।{" "}
          {canAdd && (
            <Link href="/categories/campaigns/new" className="text-brand underline">
              প্রথমটা বানান
            </Link>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th>ক্যাম্পেইন</th>
                <th>ধরন</th>
                <th>বই</th>
                <th className="text-right">ছাড়</th>
                <th>সময়</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={r.state === "over" || r.state === "off" ? "text-gray-400" : ""}>
                  <td className="text-gray-400">{i + 1}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      {r.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.image_url} alt="" className="h-10 w-10 flex-none rounded border object-cover" />
                      ) : (
                        <span className="h-10 w-10 flex-none rounded" style={{ background: r.color }} />
                      )}
                      <div>
                        <Link href={`/categories/campaigns/${r.id}`} className="font-medium hover:text-brand hover:underline">
                          {r.title}
                        </Link>
                        <div className="font-mono text-[11px] text-gray-400">/offer/{r.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-sm whitespace-nowrap">
                    {KIND[r.kind] ?? r.kind}
                    {r.on_home && <div className="text-[11px] text-blue-600">🏠 হোমপেইজে</div>}
                  </td>
                  <td className="text-sm">
                    {SCOPE[r.scope]}
                    {r.scope_name && `: ${r.scope_name}`}
                    {r.n > 0 && <span className="text-gray-500"> {r.scope === "items" ? `(${r.n}টা)` : `+ ${r.n}টা আলাদা`}</span>}
                  </td>
                  <td className="text-right tabular-nums">{r.pct ? `${r.pct}%` : "—"}</td>
                  <td className="text-xs whitespace-nowrap">
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${ST[r.state][1]}`}>{ST[r.state][0]}</span>
                    <div className="mt-1 text-gray-500">
                      {r.s_at && `${r.s_at} থেকে`} {r.e_at ? `${r.e_at} পর্যন্ত` : !r.s_at ? "সময়সীমা নেই" : ""}
                    </div>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {canEdit && <CampaignRowActions id={r.id} active={r.active} first={i === 0} last={i === rows.length - 1} />}
                    <Link href={`/categories/campaigns/${r.id}`} className="ml-2 rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
                      ✎ এডিট
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-500">ওয়েবসাইটের মেনুর &quot;আজকের অফার&quot; পাতায় চলতি ক্যাম্পেইনগুলো এই ক্রমে দেখাবে।</p>
    </div>
  );
}
