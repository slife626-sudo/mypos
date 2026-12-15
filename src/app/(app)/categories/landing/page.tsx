import Link from "next/link";
import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { landingList } from "@/lib/landing";
import { CatTabs } from "../CatTabs";
import { LandingRowActions } from "./LandingRowActions";
import { shopUrlOf } from "./url";

export const metadata = { title: "Landing pages" };
export const dynamic = "force-dynamic";

/** ল্যান্ডিং পেইজের তালিকা */
export default async function LandingPages() {
  const user = await requirePerm("item-categories.view");
  const canEdit = user.perms.has("item-categories.edit");
  const canAdd = user.perms.has("item-categories.create");
  const canDelete = user.perms.has("item-categories.delete");
  const rows = await landingList();
  const shop = shopUrlOf();
  const bn = (n: number) => n.toLocaleString("bn-BD");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">ল্যান্ডিং পেইজ</h1>
          <p className="text-sm text-gray-500">একটা বই, অফার বা প্রি-অর্ডারের জন্য আলাদা পেইজ। ইচ্ছেমতো সাজান, পেইজ থেকেই অর্ডার আসবে &quot;অর্ডার ও ড্রাফট&quot; বক্সে।</p>
        </div>
        {canAdd && rows && (
          <Link href="/categories/landing/new" className="btn-primary ml-auto">
            ＋ নতুন পেইজ
          </Link>
        )}
      </div>
      <CatTabs active="landing" />
      {!rows && (
        <div className="card border-amber-300 bg-amber-50 text-sm text-amber-900">
          আগে Neon-এ <b>sql/landing-pages.sql</b> চালান, তারপর এই পাতা কাজ করবে।
        </div>
      )}
      {!canEdit && !canAdd && !canDelete && <Flash err="শুধু দেখার অনুমতি আছে।" />}
      {rows?.length === 0 && (
        <div className="card py-12 text-center">
          <p className="font-semibold">এখনো কোনো ল্যান্ডিং পেইজ নেই</p>
          <p className="mt-1 text-sm text-gray-500">একটা টেমপ্লেট বেছে বই বসান, তারপর নিজের মতো বদলে নিন।</p>
          {canAdd && (
            <Link href="/categories/landing/new" className="btn-primary mt-4">
              প্রথম পেইজ বানান
            </Link>
          )}
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="data-table">
            <thead>
              <tr>
                <th>পেইজ</th>
                <th>অবস্থা</th>
                <th className="!text-right">দেখেছে</th>
                <th className="!text-right">অর্ডার</th>
                <th>শেষ বদল</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const on = r.published && r.active;
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 flex-none overflow-hidden rounded border" aria-hidden="true">
                          <span className="flex-[2]" style={{ background: r.pr }} />
                          <span className="flex-1" style={{ background: r.ac }} />
                        </span>
                        <div>
                          <Link href={canEdit ? `/categories/landing/${r.id}` : `/shop/lp/${r.slug}`} className="font-medium hover:text-brand hover:underline">
                            {r.title}
                          </Link>
                          <div className="font-mono text-[11px] text-gray-500">/lp/{r.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${on ? "bg-green-100 text-green-700" : r.published ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-600"}`}>{on ? "চালু" : r.published ? "বন্ধ" : "ড্রাফট"}</span>
                      {on && r.dirty && <div className="mt-1 text-xs text-amber-700">নতুন বদল পাবলিশ হয়নি</div>}
                    </td>
                    <td className="text-right tabular-nums">{bn(r.views)}</td>
                    <td className="text-right tabular-nums">{bn(r.orders)}</td>
                    <td className="text-xs whitespace-nowrap text-gray-500">{r.updated}</td>
                    <td className="text-right whitespace-nowrap">
                      <LandingRowActions id={r.id} title={r.title} url={on ? `${shop}/lp/${r.slug}` : `/shop/lp/${r.slug}?draft=1`} live={on} published={r.published} canEdit={canEdit} canAdd={canAdd} canDelete={canDelete} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-500">&quot;দেখেছে&quot; আর &quot;অর্ডার&quot; আনুমানিক হিসাব: একজন এক বসায় একবার গোনা হয়, আর অর্ডার শুধু পেইজের ভেতরের ফর্ম থেকে।</p>
    </div>
  );
}
