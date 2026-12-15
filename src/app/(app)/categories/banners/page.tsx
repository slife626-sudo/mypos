import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { CatTabs } from "../CatTabs";
import { BannerRowActions } from "./BannerRowActions";

export const metadata = { title: "Website banners" };

/** ওয়েবসাইটের ব্যানার: হোমপেইজের স্লাইডার আর ক্যাটাগরি পাতার উপরের ছবি */
export default async function BannersPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const canEdit = user.perms.has("item-categories.edit");
  const canAdd = user.perms.has("item-categories.create");
  const sp = await searchParams;
  const res = await db.execute(sql`
    select b.*, coalesce(c.name_bn, c.name) as cat_name
    from web_banners b left join item_categories c on c.id = b.category_id
    order by b.placement desc, c.name, b.sort_order, b.id`);
  type B = {
    id: number;
    title_bn: string;
    subtitle: string | null;
    tag: string | null;
    image_url: string | null;
    link_url: string | null;
    bg_color: string | null;
    placement: string;
    category_id: number | null;
    cat_name: string | null;
    starts_on: string | null;
    ends_on: string | null;
    active: boolean;
  };
  const rows = res.rows as B[];
  const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const groups = new Map<string, { title: string; rows: B[] }>();
  for (const r of rows) {
    const k = r.placement === "home" ? "home" : `c${r.category_id}`;
    if (!groups.has(k)) groups.set(k, { title: r.placement === "home" ? "🏠 হোমপেইজের স্লাইডার" : `📂 ক্যাটাগরি পাতা — ${r.cat_name ?? "?"}`, rows: [] });
    groups.get(k)!.rows.push(r);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">ওয়েবসাইটের ব্যানার</h1>
          <p className="text-sm text-gray-500">হোমপেইজের বড় স্লাইডার আর ক্যাটাগরি পাতার উপরের ব্যানার — অফার, নতুন বই, মৌসুমি প্রচার। শেষ তারিখ দিলে নিজে থেকেই সরে যায়।</p>
        </div>
        {canAdd && (
          <Link href="/categories/banners/new" className="btn-primary ml-auto">
            ＋ নতুন ব্যানার
          </Link>
        )}
      </div>
      <CatTabs active="banners" />
      <Flash ok={sp.ok === "saved" ? "সেভ হয়েছে" : sp.ok === "deleted" ? "ব্যানার মুছে ফেলা হয়েছে" : undefined} />

      {groups.size === 0 && (
        <div className="card py-10 text-center text-gray-500">
          এখনো কোনো ব্যানার নেই।{" "}
          {canAdd && (
            <Link href="/categories/banners/new" className="text-brand underline">
              প্রথমটা যোগ করুন
            </Link>
          )}
        </div>
      )}
      {[...groups.values()].map((g) => (
        <div key={g.title} className="card p-0">
          <div className="border-b bg-gray-50 px-4 py-2 font-semibold">
            {g.title} <span className="text-xs font-normal text-gray-500">({g.rows.length}টা, এই ক্রমে ঘুরবে)</span>
          </div>
          <table className="data-table">
            <tbody>
              {g.rows.map((r, i) => {
                const expired = r.ends_on && r.ends_on < today;
                const future = r.starts_on && r.starts_on > today;
                return (
                  <tr key={r.id} className={!r.active || expired ? "bg-gray-50 text-gray-400" : ""}>
                    <td className="w-8 text-gray-400">{i + 1}</td>
                    <td className="w-28">
                      {r.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.image_url} alt="" className="h-12 w-24 rounded border object-cover" />
                      ) : (
                        <div className="flex h-12 w-24 items-center justify-center rounded px-1 text-center text-[10px] leading-tight text-white" style={{ background: r.bg_color || "#134621" }}>
                          {r.title_bn}
                        </div>
                      )}
                    </td>
                    <td>
                      <Link href={`/categories/banners/${r.id}`} className="font-medium hover:text-brand hover:underline">
                        {r.title_bn}
                      </Link>
                      {r.subtitle && <div className="text-xs text-gray-500">{r.subtitle}</div>}
                      {r.link_url && <div className="font-mono text-[11px] text-gray-400">→ {r.link_url}</div>}
                    </td>
                    <td className="text-xs whitespace-nowrap">
                      {expired ? <span className="text-red-600">মেয়াদ শেষ</span> : future ? <span className="text-amber-700">{r.starts_on} থেকে</span> : null}
                      {r.ends_on && !expired && <span className="text-gray-500"> {r.ends_on} পর্যন্ত</span>}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {canEdit && <BannerRowActions id={r.id} active={r.active} first={i === 0} last={i === g.rows.length - 1} />}
                      <Link href={`/categories/banners/${r.id}`} className="ml-2 rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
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
      <p className="text-xs text-gray-500">
        হোমপেইজে স্লাইডারটা কোথায় বসবে, সেটা <Link href="/categories/sections" className="text-brand underline">🌐 ওয়েবসাইট সেকশন</Link>-এ &quot;ব্যানার স্লাইডার&quot; সারি দিয়ে ঠিক হয়।
      </p>
    </div>
  );
}
