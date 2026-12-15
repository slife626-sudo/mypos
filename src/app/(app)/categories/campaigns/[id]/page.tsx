import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requirePerm } from "@/lib/auth";
import { deleteCampaign, saveCampaign } from "../../campaign-actions";
import { CampaignEditor } from "../CampaignEditor";
import { campBooks } from "../books";
import { campaignFormOptions } from "../opts";

export const metadata = { title: "Edit campaign" };

const local = `'YYYY-MM-DD"T"HH24:MI'`;

export default async function EditCampaign({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePerm("item-categories.edit");
  const canDel = me.perms.has("item-categories.delete");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [r, li, sec, o] = await Promise.all([
    db.execute(sql`select *, discount_pct::float as pct,
      to_char(starts_at at time zone 'Asia/Dhaka', ${sql.raw(local)}) as s_at, to_char(ends_at at time zone 'Asia/Dhaka', ${sql.raw(local)}) as e_at
      from web_campaigns where id = ${id}`),
    db.execute(sql`select item_id as id, discount_pct::float as pct from web_campaign_items where campaign_id = ${id} order by sort_order, item_id`),
    db.execute(sql`select 1 from web_sections where source = 'campaign' and (settings ->> 'campaignId')::int = ${id} limit 1`),
    campaignFormOptions(),
  ]);
  type C = {
    title: string;
    slug: string;
    kind: string;
    badge: string | null;
    color: string;
    subtitle: string | null;
    description: string | null;
    pct: number;
    scope: string;
    scope_id: number | null;
    image_url: string | null;
    banner_url: string | null;
    s_at: string | null;
    e_at: string | null;
    active: boolean;
  };
  const c = r.rows[0] as C | undefined;
  if (!c) notFound();
  const rows = li.rows as { id: number; pct: number | null }[];
  const books = new Map((rows.length ? await campBooks(sql`i.id in (select item_id from web_campaign_items where campaign_id = ${id})`, sql`i.id`, 1000) : []).map((b) => [b.id, b]));
  return (
    <div className="max-w-4xl space-y-3">
      <Link href="/categories/campaigns" className="text-sm text-brand hover:underline">
        ← ক্যাম্পেইন
      </Link>
      <h1 className="text-xl font-bold">
        {c.title} <span className="text-sm font-normal text-gray-400">#{id}</span>
      </h1>
      <CampaignEditor
        {...o}
        action={saveCampaign.bind(null, id)}
        initial={{
          title: c.title,
          slug: c.slug,
          kind: c.kind,
          badge: c.badge ?? "",
          color: c.color,
          subtitle: c.subtitle ?? "",
          description: c.description ?? "",
          discountPct: c.pct ? String(c.pct) : "",
          scope: c.scope,
          scopeId: c.scope_id ? String(c.scope_id) : "",
          lines: rows.flatMap((x) => {
            const book = books.get(Number(x.id));
            return book ? [{ book, pct: x.pct === null ? "" : String(x.pct) }] : [];
          }),
          imageUrl: c.image_url ?? "",
          bannerUrl: c.banner_url ?? "",
          startsAt: c.s_at ?? "",
          endsAt: c.e_at ?? "",
          active: c.active,
          showHome: sec.rows.length > 0,
        }}
      />
      {canDel && (
        <form action={deleteCampaign.bind(null, id)} className="card">
          <ConfirmButton message={`"${c.title}" ক্যাম্পেইন মুছবেন? বইগুলোর দাম আগের মতো হয়ে যাবে।`}>🗑 ক্যাম্পেইন মুছুন</ConfirmButton>
        </form>
      )}
    </div>
  );
}
