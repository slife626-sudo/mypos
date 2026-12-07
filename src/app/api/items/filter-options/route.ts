import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";

/**
 * GET /api/items/filter-options?level=publisher|author|category&publisher_id=&author_id=
 * প্রকাশনী → লেখক → ক্যাটাগরি — আগের বাছাই অনুযায়ী পরের তালিকা ছোট হয়
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !user.perms.has("items.view")) return NextResponse.json([], { status: 401 });

  const sp = req.nextUrl.searchParams;
  const level = sp.get("level");
  const pub = /^\d+$/.test(sp.get("publisher_id") ?? "") ? Number(sp.get("publisher_id")) : null;
  const aut = /^\d+$/.test(sp.get("author_id") ?? "") ? Number(sp.get("author_id")) : null;

  let res;
  if (level === "publisher") {
    res = await db.execute(sql`
      select p.id, p.name from publications p
      where exists (select 1 from items i where i.publication_id = p.id) order by p.name`);
  } else if (level === "author") {
    res = await db.execute(sql`
      select a.id, a.name from authors a
      where exists (select 1 from items i where i.author_id = a.id ${pub ? sql`and i.publication_id = ${pub}` : sql``})
      order by a.name`);
  } else if (level === "category") {
    res = await db.execute(sql`
      select c.id, c.name from item_categories c
      where exists (select 1 from items i where i.category_id = c.id
        ${pub ? sql`and i.publication_id = ${pub}` : sql``} ${aut ? sql`and i.author_id = ${aut}` : sql``})
      order by c.name`);
  } else {
    return NextResponse.json([]);
  }
  return NextResponse.json(res.rows, { headers: { "Cache-Control": "no-store" } });
}
