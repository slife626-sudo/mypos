import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { likeEscape } from "@/lib/crud";
import { brandSql } from "@/lib/brand";

/** রিপোর্টের ফিল্টারে লিখতে লিখতে নাম সাজেস্ট: বই, কাস্টমার, সাপ্লায়ার, প্রকাশনী/ব্র্যান্ড, ইউজার */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.perms.has("reports.view")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const kind = req.nextUrl.searchParams.get("kind");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (!q) return NextResponse.json({ hits: [] });
  const like = `%${likeEscape(q)}%`;
  const digits = q.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 2534)).replace(/\D/g, "");
  let r;
  if (kind === "item")
    r = await db.execute(sql`select i.id, coalesce(nullif(i.name_bn, ''), i.name) as label, concat_ws(' · ', i.sku, (select coalesce(nullif(name_bn, ''), name) from publications where id = i.publication_id)) as sub
      from items i where i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q} or i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like}
        or i.id in (select v.item_id from item_variants v where v.barcode = ${q})
      order by (i.barcode = ${q} or i.sku = ${q} or i.isbn = ${q}) desc nulls last, i.active desc, 2 limit 20`);
  else if (kind === "customer" || kind === "supplier") {
    const t = sql.raw(kind === "customer" ? "customers" : "suppliers");
    r = await db.execute(sql`select p.id, p.name as label, concat_ws(' · ', p.phone, left(p.address, 40)) as sub from ${t} p
      where p.name ilike ${like} ${digits.length >= 4 ? sql`or regexp_replace(coalesce(p.phone, ''), '\\D', '', 'g') like ${`%${digits}%`}` : sql``}
      order by (lower(p.name) = lower(${q})) desc, p.name limit 20`);
  } else if (kind === "pub") {
    // প্রকাশনী আর স্টেশনারির ব্র্যান্ড একসাথে; id: p12 = প্রকাশনী, b:নাম = ব্র্যান্ড
    const brand = await brandSql("i");
    r = await db.execute(sql`select id, label, sub from (
        select 'p' || id as id, coalesce(nullif(name_bn, ''), name) as label, case when name_bn is not null and name_bn <> name then name end as sub, active, 0 as o
        from publications where name ilike ${like} or name_bn ilike ${like} or short_name ilike ${like}
        union all
        select 'b:' || lower(b), min(b), 'ব্র্যান্ড', true, 1 from (select ${brand} as b from items i where i.publication_id is null) z where b ilike ${like} group by lower(b)
      ) t order by active desc, o, label limit 20`);
  }  else if (kind === "user")
    r = await db.execute(sql`select id, coalesce(nullif(full_name, ''), username) as label, username as sub from users
      where username ilike ${like} or full_name ilike ${like} order by active desc, 2 limit 20`);
  else return NextResponse.json({ error: "bad kind" }, { status: 400 });
  return NextResponse.json({ hits: r.rows }, { headers: { "Cache-Control": "no-store" } });
}
