import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { ITEM_FROM, STAT_SQL, STATS, itemWhere, type ItemListParams } from "@/lib/item-list";
import { bs, Icon, type IconName } from "@/components/bs";
import { ItemFilters } from "./ItemFilters";
import { ListMemory } from "./ListMemory";

export const metadata = { title: "Items Management" };
const PER_PAGE = 100;

/* কার্ড: [stat, লেবেল, আইকন, রঙ] — ৬ + ৬ */
const CARDS1: [string, string, IconName, string][] = [
  ["", "মোট আইটেম", "box", "bg-[#cfe2ff] text-[#0d6efd]"],
  ["ecom_on", "ইকমার্সে ON", "globe", "bg-[#d1e7dd] text-[#198754]"],
  ["ecom_off", "ইকমার্সে OFF", "globeOff", "bg-[#e2e3e5] text-[#6c757d]"],
  ["out_of_stock", "Out of stock", "octagonX", "bg-[#f8d7da] text-[#dc3545]"],
  ["low_stock", "Low stock (≤৫)", "warn", "bg-[#fff3cd] text-[#997404]"],
  ["closed", "Closed", "lock", "bg-[#ced4da] text-[#212529]"],
];
const CARDS2: [string, string, IconName, string][] = [
  ["ebook", "E-book আছে", "tablet", "bg-[#cff4fc] text-[#055160]"],
  ["zero_price", "দাম ০", "cash", "bg-[#f8d7da] text-[#dc3545]"],
  ["no_description", "Description নেই", "fileText", "bg-[#fff3cd] text-[#997404]"],
  ["no_look_inside", "Look inside নেই", "book", "bg-[#fff3cd] text-[#997404]"],
  ["no_image", "ছবি নেই", "image", "bg-[#fff3cd] text-[#997404]"],
  ["no_category", "Category নেই", "tags", "bg-[#fff3cd] text-[#997404]"],
];

type Row = {
  id: number;
  sku: string;
  name: string;
  author: string | null;
  publisher: string | null;
  category: string | null;
  sale_price: string;
  look_inside: boolean;
  is_ecommerce: boolean;
  image_url: string | null;
};

const num = (n: number) => n.toLocaleString("en-IN");
const money = (v: string | number) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function YN({ v }: { v: boolean }) {
  return v ? (
    <span className="inline-block rounded-[.375rem] bg-[#d1e7dd] px-[.6em] py-[.25em] text-[.75rem] font-bold text-[#198754]">Yes</span>
  ) : (
    <span className="inline-block rounded-[.375rem] bg-[#e2e3e5] px-[.6em] py-[.25em] text-[.75rem] font-bold text-[#6c757d]">No</span>
  );
}

export default async function ItemsManagement({ searchParams }: { searchParams: Promise<ItemListParams & { hl?: string }> }) {
  const user = await requirePerm("items.view");
  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const where = itemWhere(sp);

  const statCols = sql.join(
    STATS.map((k) => sql`count(*) filter (where ${STAT_SQL[k]})::int as ${sql.raw(k)}`),
    sql`, `,
  );

  const [statsRes, countRes, rowsRes] = await Promise.all([
    db.execute(sql`select count(*)::int as total, ${statCols} ${ITEM_FROM}`),
    db.execute(sql`select count(*)::int as n ${ITEM_FROM} where ${where}`),
    db.execute(sql`
      select i.id, i.sku, i.name, i.image_url, a.name as author, p.name as publisher, c.name as category, i.sale_price,
             (coalesce(i.sample_pdf_url, '') <> '' or coalesce(i.sample_drive_url, '') <> '') as look_inside, i.is_ecommerce
      ${ITEM_FROM} where ${where}
      order by i.sku
      limit ${PER_PAGE} offset ${(page - 1) * PER_PAGE}`),
  ]);
  const stats = statsRes.rows[0] as Record<string, number>;
  const total = (countRes.rows[0] as { n: number }).n;
  const rows = rowsRes.rows as Row[];
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const from = total ? (page - 1) * PER_PAGE + 1 : 0;
  const to = Math.min(page * PER_PAGE, total);

  // বর্তমান অবস্থা (hl বাদে) — পেজিং লিংক ও "ফিরে আসা"-র জন্য
  const keep = new URLSearchParams();
  for (const k of ["q", "publisher_id", "author_id", "category_id", "ecommerce", "look_inside", "min_price", "max_price", "stat"] as const) {
    const v = sp[k];
    if (v) keep.set(k, v);
  }
  const qsWithPage = (p: number) => {
    const u = new URLSearchParams(keep);
    if (p > 1) u.set("page", String(p));
    return u.toString();
  };
  const statHref = (stat: string) => {
    const u = new URLSearchParams(keep);
    u.delete("stat");
    if (stat) u.set("stat", stat);
    return `/items${u.size ? "?" + u : ""}`;
  };
  const curStat = sp.stat ?? "";
  const canEdit = user.perms.has("items.edit");

  const card = ([stat, label, icon, cls]: [string, string, IconName, string]) => (
    <div key={stat || "total"} className="col-span-6 md:col-span-4 xl:col-span-2">
      <Link
        href={statHref(stat)}
        className={`flex h-full items-center gap-2 rounded-xl bg-white px-3 py-2 transition hover:-translate-y-0.5 ${
          curStat === stat ? "border-2 border-[#0d6efd]" : "border border-[#e5e7eb] hover:border-[#0d6efd]"
        }`}
      >
        <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-[9px] text-[17px] ${cls}`}>
          <Icon name={icon} />
        </div>
        <div className="min-w-0">
          <p className="m-0 truncate text-[.78rem] text-[#6c757d]">{label}</p>
          <p className="m-0 text-[1.25rem] leading-tight font-semibold">{num(stat ? (stats[stat] ?? 0) : stats.total)}</p>
        </div>
      </Link>
    </div>
  );

  return (
    <div className="-mx-4 -mt-4 bg-[#f5f6f8] px-6 py-4 text-[#212529] md:-mt-6">
      <ListMemory qs={qsWithPage(page)} hl={sp.hl ?? ""} />

      {/* হেডার */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="m-0 flex items-center gap-2 text-[1.75rem] font-medium">
          <Icon name="box" /> Items Management
        </h2>
        {canEdit && (
          <div className="flex gap-2">
            <Link href="/items/import" className={`${bs.btn} ${bs.light}`}>
              ⇪ Import
            </Link>
            <Link href="/items/new" className={`${bs.btn} ${bs.primary}`}>
              <Icon name="plus" /> Add New Item
            </Link>
          </div>
        )}
      </div>

      {/* ১) স্ট্যাটাস কার্ড */}
      <div className="mb-6">
        <div className="mb-2 grid grid-cols-12 gap-2">{CARDS1.map(card)}</div>
        <div className="grid grid-cols-12 gap-2">{CARDS2.map(card)}</div>
      </div>

      {/* ২) সার্চ ও ফিল্টার */}
      <ItemFilters
        key={keep.toString()}
        init={{
          q: sp.q ?? "",
          publisher_id: sp.publisher_id ?? "",
          author_id: sp.author_id ?? "",
          category_id: sp.category_id ?? "",
          ecommerce: sp.ecommerce ?? "",
          look_inside: sp.look_inside ?? "",
          min_price: sp.min_price ?? "",
          max_price: sp.max_price ?? "",
          stat: curStat,
        }}
      />

      {/* ৩) টেবিল */}
      <div className="mb-2 rounded-lg bg-white shadow-[0_.125rem_.25rem_rgba(0,0,0,.075)]">
        <div className="flex items-center justify-between px-4 py-2">
          <div>
            <strong>Total Items:</strong> {num(total)}{" "}
            <span className="text-[#6c757d]">
              (Showing {num(from)} - {num(to)})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <strong>
              Page {page} of {pages}
            </strong>
            {page > 1 ? (
              <Link href={`/items?${qsWithPage(page - 1)}`} className={`${bs.btnSm} ${bs.outPrimary}`} aria-label="Previous">
                <Icon name="left" />
              </Link>
            ) : (
              <span className={`${bs.btnSm} ${bs.outPrimary} pointer-events-none opacity-65`}>
                <Icon name="left" />
              </span>
            )}
            {page < pages ? (
              <Link href={`/items?${qsWithPage(page + 1)}`} className={`${bs.btnSm} ${bs.outPrimary}`} aria-label="Next">
                <Icon name="right" />
              </Link>
            ) : (
              <span className={`${bs.btnSm} ${bs.outPrimary} pointer-events-none opacity-65`}>
                <Icon name="right" />
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg bg-white shadow-[0_.125rem_.25rem_rgba(0,0,0,.075)]">
        <table id="itemTable" className="w-full border-collapse text-[.95rem]">
          <thead className="bg-[#f8f9fa]">
            <tr className="border-b border-[#dee2e6] text-left text-[.78rem] whitespace-nowrap text-[#374151] uppercase">
              <th className="w-[52px] px-2 py-2" aria-label="ছবি" />
              <th className="px-2 py-2 font-bold">Item Code</th>
              <th className="px-2 py-2 font-bold">Item Name</th>
              <th className="px-2 py-2 font-bold">Author</th>
              <th className="px-2 py-2 font-bold">Publication</th>
              <th className="px-2 py-2 font-bold">Category</th>
              <th className="px-2 py-2 text-right font-bold">Price</th>
              <th className="px-2 py-2 text-center font-bold">Look inside</th>
              <th className="px-2 py-2 text-center font-bold">eCommerce</th>
              <th className="px-2 py-2 text-center font-bold">Actions</th>
            </tr>
          </thead>
          <tbody id="itemRows">
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-[#6c757d]">কোনো আইটেম পাওয়া যায়নি</td>
              </tr>
            )}
            {rows.map((d) => {
              const href = `/items/${d.id}`;
              return (
                <tr key={d.id} data-code={d.sku} className="border-b border-[#dee2e6] align-middle hover:bg-[#f5f5f5]">
                  <td className="px-2 py-1.5">
                    {/* ছোট ছবি; মাউস রাখলে বড় */}
                    {d.image_url ? (
                      <Link href={href} className="group relative block h-10 w-10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={d.image_url} alt="" loading="lazy" decoding="async" className="h-10 w-10 rounded-md border border-[#e5e7eb] bg-white object-cover" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={d.image_url}
                          alt=""
                          loading="lazy"
                          className="pointer-events-none absolute top-0 left-12 z-20 hidden w-40 rounded-md border border-[#dee2e6] bg-white shadow-lg group-hover:block"
                        />
                      </Link>
                    ) : (
                      <span className="grid h-10 w-10 place-items-center rounded-md bg-[#f1f3f5] text-[#adb5bd]">
                        <Icon name="image" />
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2">{d.sku}</td>
                  <td className="px-2 py-2">
                    {canEdit ? (
                      <Link href={href} className="text-inherit no-underline hover:text-[#0d6efd] hover:underline">{d.name}</Link>
                    ) : (
                      d.name
                    )}
                  </td>
                  <td className="px-2 py-2">{d.author}</td>
                  <td className="px-2 py-2">{d.publisher}</td>
                  <td className="px-2 py-2">{d.category}</td>
                  <td className="px-2 py-2 text-right">{money(d.sale_price)}</td>
                  <td className="px-2 py-2 text-center"><YN v={d.look_inside} /></td>
                  <td className="px-2 py-2 text-center"><YN v={d.is_ecommerce} /></td>
                  <td className="px-2 py-2 text-center">
                    {canEdit && (
                      <span className="inline-flex items-center gap-3">
                        <Link href={href} className="text-[#6c757d] hover:text-[#0d6efd]" title="Edit">
                          <Icon name="pencil" />
                        </Link>
                        <Link href={`/items/new?from=${d.id}`} className="text-[#6c757d] hover:text-[#198754]" title="ডুপ্লিকেট — এই আইটেমের কপি থেকে নতুন আইটেম">
                          <Icon name="copy" />
                        </Link>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
