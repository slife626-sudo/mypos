import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { SECTION_LAYOUTS, SECTION_PLACEMENTS, SECTION_SORTS, SECTION_SOURCES, isItemSource } from "@/lib/web-sections-shared";
import { CatTabs } from "../CatTabs";
import { SectionRowActions } from "./SectionRowActions";

export const metadata = { title: "Website sections" };

const lbl = (list: readonly { v: string; bn: string }[], v: string) => list.find((x) => x.v === v)?.bn ?? v;

/** ওয়েবসাইটের সেকশন: হোমপেইজের সারি, ক্যাটাগরি পাতার ব্লক … কোন বই, কোন ক্রমে */
export default async function SectionsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const canEdit = user.perms.has("item-categories.edit");
  const canAdd = user.perms.has("item-categories.create");
  const sp = await searchParams;
  const res = await db.execute(sql`
    select s.*, coalesce(c.name_bn, c.name) as cat_name,
           (select count(*) from web_section_items w where w.section_id = s.id)::int as manual_n
    from web_sections s left join item_categories c on c.id = s.category_id
    order by s.placement, s.sort_order, s.id`);
  type S = {
    id: number;
    title_bn: string;
    slug: string;
    placement: string;
    source: string;
    cat_name: string | null;
    include_sub: boolean;
    sort_by: string;
    item_limit: number;
    layout: string;
    starts_on: string | null;
    ends_on: string | null;
    active: boolean;
    manual_n: number;
  };
  const rows = res.rows as S[];
  const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const groups = SECTION_PLACEMENTS.map((p) => ({ ...p, rows: rows.filter((r) => r.placement === p.v) })).filter((g) => g.rows.length);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">ওয়েবসাইট সেকশন</h1>
          <p className="text-sm text-gray-500">ওয়েবসাইটের হোমপেইজ ও ক্যাটাগরি পাতায় কোন অংশ (ব্যানার, ক্যাটাগরি গ্রিড, বইয়ের সারি, লেখক…) কোন ক্রমে দেখাবে — এখান থেকে ঠিক হয়।</p>
        </div>
        {canAdd && (
          <Link href="/categories/sections/new" className="btn-primary ml-auto">
            ＋ নতুন সেকশন
          </Link>
        )}
      </div>
      <CatTabs active="sections" />
      <Flash ok={sp.ok === "saved" ? "সেভ হয়েছে" : sp.ok === "deleted" ? "সেকশন মুছে ফেলা হয়েছে" : undefined} />

      {groups.length === 0 && <div className="card py-10 text-center text-gray-500">এখনো কোনো সেকশন নেই</div>}
      {groups.map((g) => (
        <div key={g.v} className="card p-0">
          <div className="border-b bg-gray-50 px-4 py-2 font-semibold">
            {g.bn} <span className="text-xs font-normal text-gray-500">({g.rows.length}টা সেকশন, উপর থেকে এই ক্রমে দেখাবে)</span>
          </div>
          <table className="data-table">
            <tbody>
              {g.rows.map((r, i) => {
                const expired = r.ends_on && r.ends_on < today;
                const future = r.starts_on && r.starts_on > today;
                return (
                  <tr key={r.id} className={!r.active || expired ? "bg-gray-50 text-gray-400" : ""}>
                    <td className="w-8 text-gray-400">{i + 1}</td>
                    <td>
                      <Link href={`/categories/sections/${r.id}`} className="font-medium hover:text-brand hover:underline">
                        {r.title_bn}
                      </Link>
                      <div className="font-mono text-[11px] text-gray-400">{r.slug}</div>
                    </td>
                    <td className="text-sm">
                      {r.source === "category" ? (
                        <>
                          📂 {r.cat_name ?? "—"}
                          {r.include_sub && <span className="text-xs text-gray-400"> (সাবসহ)</span>}
                        </>
                      ) : r.source === "catgrid" && r.cat_name ? (
                        `▦ ক্যাটাগরি গ্রিড — ${r.cat_name}-এর সাব`
                      ) : r.source === "manual" ? (
                        `✋ হাতে বাছাই (${r.manual_n}টা)`
                      ) : (
                        lbl(SECTION_SOURCES, r.source)
                      )}
                    </td>
                    <td className="text-xs text-gray-600">
                      {isItemSource(r.source)
                        ? `${lbl(SECTION_SORTS, r.sort_by)} · ${r.item_limit}টা · ${lbl(SECTION_LAYOUTS, r.layout).split(" ")[0]}`
                        : r.source === "catgrid" || r.source === "authors" || r.source === "publishers"
                          ? `${r.item_limit}টা`
                          : ""}
                    </td>
                    <td className="text-xs whitespace-nowrap">
                      {expired ? <span className="text-red-600">মেয়াদ শেষ</span> : future ? <span className="text-amber-700">{r.starts_on} থেকে</span> : null}
                      {r.ends_on && !expired && <span className="text-gray-500"> {r.ends_on} পর্যন্ত</span>}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {canEdit && <SectionRowActions id={r.id} active={r.active} first={i === 0} last={i === g.rows.length - 1} />}
                      <Link href={`/categories/sections/${r.id}`} className="ml-2 rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
                        ✎ এডিট
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}

      <details className="card text-sm">
        <summary className="cursor-pointer font-semibold">🔌 ওয়েবসাইট বানানোর সময় ডেভেলপারের জন্য (API)</summary>
        <div className="mt-2 space-y-1 font-mono text-xs text-gray-700">
          <div>GET /api/public/sections?placement=home — হোমপেইজের সব সেকশন (type: hero / trust / category-grid / books / authors / publishers)</div>
          <div>GET /api/public/banners — হোমপেইজের ব্যানার · ?category=islamic-books ক্যাটাগরি পাতার ব্যানার</div>
          <div>GET /api/public/authors · ?slug=faizy-madani&amp;page=1&amp;subject=salat — লেখকের পাতা</div>
          <div>GET /api/public/publishers · ?slug=wahidiya — প্রকাশনীর পাতা</div>
          <div>GET /api/public/sections?category=islamic-books — ক্যাটাগরি পাতার সেকশন</div>
          <div>GET /api/public/sections?slug=new-arrivals&amp;page=2 — একটা সেকশনের আরও বই</div>
          <div>GET /api/public/categories — পুরো ক্যাটাগরি গাছ (?menu=1 শুধু মেনুর)</div>
          <div>GET /api/public/categories?slug=islamic-books — একটা ক্যাটাগরি: পথ, সাব-ক্যাটাগরি, ফিল্টার</div>
          <div>GET /api/public/items?category=islamic-books&amp;sort=newest&amp;page=1&amp;f.size=XL&amp;q=নামাজ</div>
        </div>
        <p className="mt-2 text-xs text-gray-500">শুধু &quot;অনলাইনে দেখাবে&quot; টিক দেওয়া সক্রিয় বই আসে; ক্রয়মূল্য, স্টকের সংখ্যা বা কোনো হিসাব বাইরে যায় না — শুধু &quot;স্টকে আছে কি না&quot;।</p>
      </details>
    </div>
  );
}
