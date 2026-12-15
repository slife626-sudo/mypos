import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { CatTabs } from "../CatTabs";
import { ReviewActions } from "./ReviewActions";

export const metadata = { title: "Reviews" };

const TABS = [
  ["pending", "⏳ অপেক্ষায়"],
  ["approved", "✓ প্রকাশিত"],
  ["hidden", "লুকানো"],
] as const;

/** ওয়েবসাইটের রিভিউ — অনুমোদন দিলে তবেই বইয়ের পাতায় দেখায় */
export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const canEdit = user.perms.has("item-categories.edit");
  const canDel = user.perms.has("item-categories.delete");
  const sp = await searchParams;
  const st = TABS.some(([k]) => k === sp.s) ? sp.s! : "pending";
  type R = { id: number; item_id: number; item: string; name: string; phone: string | null; rating: number; body: string; reply: string | null; status: string; at: string };
  let rows: R[] = [];
  let counts: Record<string, number> = {};
  let missing = false;
  try {
    const [r, c] = await Promise.all([
      db.execute(sql`select r.id, r.item_id, coalesce(nullif(i.name_bn, ''), i.name) as item, r.name, r.phone, r.rating, r.body, r.reply, r.status,
          to_char(r.created_at at time zone 'Asia/Dhaka', 'DD Mon YYYY, HH12:MI AM') as at
        from product_reviews r join items i on i.id = r.item_id where r.status = ${st} order by r.created_at desc limit 300`),
      db.execute(sql`select status, count(*)::int as n from product_reviews group by status`),
    ]);
    rows = r.rows as R[];
    counts = Object.fromEntries((c.rows as { status: string; n: number }[]).map((x) => [x.status, Number(x.n)]));
  } catch {
    missing = true;
  }
  const shopHost = (process.env.SHOP_HOSTS ?? "").split(",")[0]?.trim();
  const shop = shopHost ? `https://${shopHost}` : "/shop";

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-bold">বইয়ের রিভিউ</h1>
        <p className="text-sm text-gray-500">ওয়েবসাইটে পাঠকদের লেখা রিভিউ। &quot;প্রকাশ করুন&quot; দিলে তবেই বইয়ের পাতায় দেখাবে।</p>
      </div>
      <CatTabs active="reviews" />
      {missing ? (
        <div className="card border-amber-300 bg-amber-50 text-sm text-amber-900">
          আগে Neon-এ <b>sql/reviews.sql</b> চালান, তারপর এই পাতা কাজ করবে।
        </div>
      ) : (
        <>
          <div className="flex gap-1">
            {TABS.map(([k, t]) => (
              <Link
                key={k}
                href={`/categories/reviews?s=${k}`}
                className={`rounded-lg border px-3 py-1.5 text-sm ${st === k ? "border-brand bg-brand font-semibold text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}
              >
                {t} <span className="opacity-75">({counts[k] ?? 0})</span>
              </Link>
            ))}
          </div>
          {rows.length === 0 ? (
            <div className="card py-10 text-center text-gray-500">এখানে কোনো রিভিউ নেই।</div>
          ) : (
            <div className="card divide-y p-0">
              {rows.map((r) => (
                <div key={r.id} className="grid gap-2 p-3 md:grid-cols-[1fr_auto]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-amber-500">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                      <b>{r.name}</b>
                      {r.phone && <span className="text-xs text-gray-500">{r.phone}</span>}
                      <span className="text-xs text-gray-400">{r.at}</span>
                    </div>
                    <div className="text-xs">
                      বই:{" "}
                      <a href={`${shop}/product/${r.item_id}#reviews`} target="_blank" rel="noopener" className="text-brand hover:underline">
                        {r.item} ↗
                      </a>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-line text-gray-800">{r.body}</p>
                    {r.reply && <p className="mt-1 rounded bg-green-50 px-2 py-1 text-xs text-green-800">↩ {r.reply}</p>}
                  </div>
                  {canEdit && <ReviewActions id={r.id} status={r.status} reply={r.reply} canDel={canDel} />}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
