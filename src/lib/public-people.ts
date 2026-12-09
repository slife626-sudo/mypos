import { sql } from "drizzle-orm";
import { db } from "@/db";
import { publicJson } from "./public-api";
import { webItems } from "./web-catalog";
import { personProfile, popularPeople, type PersonKind } from "./web-home";

/**
 * লেখক / প্রকাশনীর পাবলিক API
 *  GET ?                      → সবার তালিকা (যাদের অনলাইনে বই আছে) · &popular=1 শুধু জনপ্রিয় · &limit=
 *  GET ?slug=faizy-madani     → পরিচিতি + বিষয় + বই (&page= &sort= &subject=ক্যাটাগরির-slug)
 */
export async function peopleGET(kind: PersonKind, req: Request) {
  const u = new URL(req.url);
  const slug = u.searchParams.get("slug");
  if (!slug) {
    const limit = Math.max(1, Math.min(100, Number(u.searchParams.get("limit")) || 100));
    return publicJson({ [kind]: await popularPeople(kind, limit, u.searchParams.get("popular") === "1") });
  }
  const p = await personProfile(kind, slug);
  if (!p) return publicJson({ error: "not found" }, 404);
  const limit = Math.max(1, Math.min(60, Number(u.searchParams.get("limit")) || 24));
  const page = Math.max(1, Number(u.searchParams.get("page")) || 1);
  const subj = u.searchParams.getAll("subject").map((x) => x.toLowerCase().slice(0, 120)).filter(Boolean).slice(0, 10);
  let categoryIds: number[] = [];
  if (subj.length) {
    const r = await db.execute(sql`select id from item_categories where lower(slug) in (${sql.join(subj.map((x) => sql`${x}`), sql`, `)})`);
    categoryIds = (r.rows as { id: number }[]).map((x) => Number(x.id));
  }
  const r = await webItems({
    source: "all",
    sortBy: u.searchParams.get("sort") || "newest",
    limit,
    offset: (page - 1) * limit,
    ...(kind === "authors" ? { authorId: p.id } : { publicationId: p.id }),
    categoryIds,
  });
  return publicJson({ ...p, page, limit, total: r.total, pages: Math.ceil(r.total / limit), items: r.items });
}
