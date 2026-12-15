import Link from "next/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { partyBalances } from "@/lib/accounting";
import { likeEscape } from "@/lib/crud";
import { getT } from "@/lib/i18n";
import { TIERS } from "@/lib/tiers";
import { Flash } from "@/components/Flash";

export const metadata = { title: "Customers / Suppliers" };
const PAGE = 50;

type Row = { cid: number | null; sid: number | null; name: string; phone: string | null; address: string | null; price_tier: string | null; active: boolean };

/** কাস্টমার ও সাপ্লায়ার এক তালিকায় (একই মানুষ দুটোই হলে এক সারিতে) */
export default async function Contacts({ searchParams }: { searchParams: Promise<{ type?: string; q?: string; page?: string; ok?: string }> }) {
  const user = await requireUser();
  const canCv = user.perms.has("customers.view"), canSv = user.perms.has("suppliers.view");
  if (!canCv && !canSv) redirect("/dashboard?denied=1");
  const canAdd = user.perms.has("customers.create") || user.perms.has("suppliers.create");
  const { lang, t } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const type = sp.type === "customer" && canCv ? "customer" : sp.type === "supplier" && canSv ? "supplier" : !canSv ? "customer" : !canCv ? "supplier" : "all";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const base = sql`
    select c.id as cid, c.supplier_id as sid, c.name, c.phone, c.address, c.price_tier, c.active from customers c
    union all
    select null, s.id, s.name, s.phone, s.address, null, s.active from suppliers s
    where not exists (select 1 from customers c2 where c2.supplier_id = s.id)`;
  const like = `%${likeEscape(q)}%`;
  const digits = q.replace(/\D/g, "");
  const search = q
    ? sql`and (x.name ilike ${like} ${digits.length >= 3 ? sql`or regexp_replace(coalesce(x.phone, ''), '\\D', '', 'g') like ${"%" + digits + "%"}` : sql``})`
    : sql``;
  const typeCond = type === "customer" ? sql`and x.cid is not null` : type === "supplier" ? sql`and x.sid is not null` : sql``;

  const [list, counts] = await Promise.all([
    db.execute(sql`select * from (${base}) x where true ${typeCond} ${search} order by x.name, x.cid limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`select count(*) filter (where x.cid is not null)::int as c, count(*) filter (where x.sid is not null)::int as s, count(*)::int as a from (${base}) x where true ${search}`),
  ]);
  const all = list.rows as Row[];
  const hasNext = all.length > PAGE;
  const rows = all.slice(0, PAGE).map((r) => ({ ...r, cid: r.cid == null ? null : Number(r.cid), sid: r.sid == null ? null : Number(r.sid) }));
  const cnt = counts.rows[0] as { c: number; s: number; a: number };

  const [cb, sb] = await Promise.all([
    canCv ? partyBalances("customer", rows.filter((r) => r.cid).map((r) => r.cid!)) : new Map<number, number>(),
    canSv ? partyBalances("supplier", rows.filter((r) => r.sid).map((r) => r.sid!)) : new Map<number, number>(),
  ]);

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (s: string) => (bn ? s.replace(/\d/g, (d) => BN[Number(d)]) : s);
  const fm = (v: number) => "৳ " + dig(Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const href = (o: Record<string, string>) => "/contacts?" + new URLSearchParams({ ...(type !== "all" ? { type } : {}), ...(q ? { q } : {}), ...o });
  const tab = (k: string, label: string, n: number, show: boolean) =>
    show && (
      <Link
        key={k}
        href={"/contacts?" + new URLSearchParams({ ...(k !== "all" ? { type: k } : {}), ...(q ? { q } : {}) })}
        className={`rounded-full border px-4 py-1.5 text-sm ${type === k ? "border-brand bg-brand font-semibold text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}
      >
        {label} <span className="opacity-70">{dig(String(n))}</span>
      </Link>
    );
  const editHref = (r: (typeof rows)[number]) => (r.cid ? `/contacts/edit?c=${r.cid}` : `/contacts/edit?s=${r.sid}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{bn ? "কাস্টমার / সাপ্লায়ার" : "Customers / Suppliers"}</h1>
        <form className="ml-auto flex gap-2" action="/contacts">
          {type !== "all" && <input type="hidden" name="type" value={type} />}
          <input name="q" defaultValue={q} placeholder={bn ? "নাম বা মোবাইল দিয়ে খুঁজুন" : "Search name or mobile"} className="input w-64" />
          <button className="btn-outline">{t("search")}</button>
        </form>
        {canAdd && (
          <Link href={`/contacts/new${type === "supplier" ? "?type=supplier" : ""}`} className="btn-primary">+ {bn ? "নতুন যোগ করুন" : "Add new"}</Link>
        )}
      </div>
      <Flash ok={sp.ok === "saved" ? t("saved") : sp.ok === "deleted" ? t("deleted") : undefined} />
      <div className="flex flex-wrap gap-2">
        {tab("all", bn ? "সব" : "All", cnt.a, canCv && canSv)}
        {tab("customer", bn ? "কাস্টমার" : "Customers", cnt.c, canCv)}
        {tab("supplier", bn ? "সাপ্লায়ার" : "Suppliers", cnt.s, canSv)}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th className="w-12">#</th>
              <th>{bn ? "নাম" : "Name"}</th>
              <th>{bn ? "মোবাইল" : "Mobile"}</th>
              <th>{bn ? "ঠিকানা" : "Address"}</th>
              <th>{bn ? "দামের ক্যাটাগরি" : "Price list"}</th>
              <th className="text-right">{bn ? "পাওনা (কাস্টমার)" : "Receivable"}</th>
              <th className="text-right">{bn ? "দেনা (সাপ্লায়ার)" : "Payable"}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-gray-500">{t("noRows")}</td>
              </tr>
            )}
            {rows.map((r, i) => {
              const rc = r.cid ? (cb.get(r.cid) ?? 0) : null;
              const rs = r.sid ? (sb.get(r.sid) ?? 0) : null;
              return (
                <tr key={`${r.cid}-${r.sid}`} className={r.active ? "" : "text-gray-400"}>
                  <td className="text-gray-400">{dig(String((page - 1) * PAGE + i + 1))}</td>
                  <td>
                    <Link href={editHref(r)} className="font-medium text-brand hover:underline">{r.name}</Link>
                    <span className="ml-2 inline-flex gap-1 align-middle">
                      {r.cid && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">{bn ? "কাস্টমার" : "Customer"}</span>}
                      {r.sid && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">{bn ? "সাপ্লায়ার" : "Supplier"}</span>}
                      {!r.active && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">{bn ? "নিষ্ক্রিয়" : "Inactive"}</span>}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-gray-600">{r.phone}</td>
                  <td className="max-w-xs truncate text-gray-600">{r.address}</td>
                  <td>{r.price_tier ? (TIERS.find((x) => x.key === r.price_tier)?.label ?? r.price_tier) : r.cid ? <span className="text-gray-400">{bn ? "পূর্ণ দাম" : "Full price"}</span> : ""}</td>
                  <td className="text-right tabular-nums">
                    {rc == null ? "" : (
                      <Link href={`/reports/ledger?type=customer&id=${r.cid}`} className={rc > 0.004 ? "text-green-700 hover:underline" : rc < -0.004 ? "text-red-700 hover:underline" : "text-gray-400"}>
                        {Math.abs(rc) < 0.005 ? "—" : (rc < 0 ? (bn ? "অগ্রিম " : "adv ") : "") + fm(rc)}
                      </Link>
                    )}
                  </td>
                  <td className="text-right tabular-nums">
                    {rs == null ? "" : (
                      <Link href={`/reports/ledger?type=supplier&id=${r.sid}`} className={rs > 0.004 ? "text-red-700 hover:underline" : rs < -0.004 ? "text-green-700 hover:underline" : "text-gray-400"}>
                        {Math.abs(rs) < 0.005 ? "—" : (rs < 0 ? (bn ? "অগ্রিম " : "adv ") : "") + fm(rs)}
                      </Link>
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <Link href={editHref(r)} className="text-brand hover:underline">{t("edit")}</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end gap-2">
        {page > 1 && <Link href={href({ page: String(page - 1) })} className="btn-outline">← {bn ? "আগের" : "Prev"}</Link>}
        {hasNext && <Link href={href({ page: String(page + 1) })} className="btn-outline">{bn ? "পরের" : "Next"} →</Link>}
      </div>
    </div>
  );
}
