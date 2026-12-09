import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { prettyQty } from "@/lib/amount";
import { likeEscape } from "@/lib/crud";
import { allowedWarehouses } from "@/lib/docs";
import { getT, money } from "@/lib/i18n";
import { NoWarehouse } from "@/components/NoWarehouse";
import { saveReorderLevels } from "./reorder-actions";
import { ReorderSaveButton } from "./ReorderSaveButton";

export const metadata = { title: "Inventory" };
const PAGE = 100;

type Row = {
  id: number;
  sku: string;
  name: string;
  unit: string;
  sale_price: string;
  purchase_price: string;
  pub: string | null;
  author: string | null;
  codes: string | null;
  bc: string | null;
  wh_id: number | null;
  wh: string | null;
  init: string;
  inq: string;
  outq: string;
  qty: string;
  reorder_level: number;
  eff_wh: number | null;
  wh_level: number | null;
  def_level: number;
};

export default async function Inventory({ searchParams }: { searchParams: Promise<{ wh?: string; q?: string; low?: string; status?: string; page?: string; rl?: string; rlbad?: string }> }) {
  const user = await requirePerm("inventory.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;

  const whs = await allowedWarehouses(user);
  if (!whs.length) return <NoWarehouse lang={lang} />;
  const whParam = Number(sp.wh);
  const selected = whs.some((w) => w.id === whParam) ? [whParam] : whs.map((w) => w.id);
  const q = (sp.q ?? "").trim().slice(0, 100);
  // অবস্থা ফিল্টার: low = কম স্টক (স্টক আউটসহ), out = স্টক আউট, ok = ঠিক আছে
  // low=1 = "কম স্টক / রিঅর্ডার" মেনু — রিঅর্ডার লেভেল শুধু এখানেই বদলানো যায়; status না দিলে লো স্টক দেখায়
  const rlMode = sp.low === "1";
  const status =
    sp.status === "out" || sp.status === "ok" || sp.status === "low" ? sp.status : rlMode && sp.status === undefined ? "low" : "";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const single = selected.length === 1 ? selected[0] : null;
  // রিঅর্ডার লেভেল লেখা/সেভ শুধু "কম স্টক / রিঅর্ডার" মেনুতে; স্টক পেইজে শুধু দেখায়
  const canEditRl = (user.perms.has("items.edit") || user.perms.has("inventory.adjust")) && rlMode;
  const whList = sql.join(selected.map((id) => sql`${id}`), sql`, `);
  const like = `%${likeEscape(q)}%`;
  const search = q
    ? sql`and (i.name ilike ${like} or i.name_bn ilike ${like} or i.sku ilike ${like} or i.barcode = ${q} or i.isbn = ${q}
          or p.name ilike ${like} or p.name_bn ilike ${like} or au.name ilike ${like} or au.name_bn ilike ${like}
          or exists (select 1 from item_variants v where v.item_id = i.id and v.barcode = ${q}))`
    : sql``;
  const itemFilter = sql`i.active and not i.is_package and i.item_type = 'product' ${search}`;

  // আইটেম × ওয়্যারহাউস (× বারকোড, একাধিক বারকোডের বইয়ে): প্রারম্ভিক (ওপেনিং স্টক), এসেছে, গেছে, বর্তমান স্টক
  const baseSql = sql`
    with multi as (select item_id from item_variants group by item_id having count(*) > 1),
    mv as (
      select m.item_id, m.warehouse_id, case when mu.item_id is not null then m.barcode end as bc,
             coalesce(sum(m.qty) filter (where a.kind = 'opening'), 0) as init,
             coalesce(sum(m.qty) filter (where m.qty > 0 and a.kind is distinct from 'opening'), 0) as inq,
             coalesce(-sum(m.qty) filter (where m.qty < 0 and a.kind is distinct from 'opening'), 0) as outq,
             sum(m.qty) as qty
      from stock_movements m
      left join stock_adjustments a on m.ref_type = 'adjust' and a.id = m.ref_id
      left join multi mu on mu.item_id = m.item_id
      where m.warehouse_id in (${whList})
      group by m.item_id, m.warehouse_id, 3
    )
    select i.id, i.sku, i.name, i.unit, coalesce(bv.price, i.sale_price) as sale_price, i.purchase_price,
           coalesce(p.name_bn, p.name) as pub, coalesce(au.name_bn, au.name) as author,
           mv.bc,
           case when mv.bc is not null then nullif(btrim(coalesce(bv.description, '')), '')
                else (select string_agg(distinct btrim(v.description), ' · ') from item_variants v
                      where v.item_id = i.id and btrim(coalesce(v.description, '')) <> '') end as codes,
           mv.warehouse_id as wh_id, w.name as wh,
           coalesce(mv.init, 0)::text as init, coalesce(mv.inq, 0)::text as inq, coalesce(mv.outq, 0)::text as outq, coalesce(mv.qty, 0)::text as qty,
           coalesce(r.level, i.reorder_level) as reorder_level,
           coalesce(mv.warehouse_id, ${single}::int) as eff_wh, r.level as wh_level, i.reorder_level as def_level
    from items i
    left join mv on mv.item_id = i.id
    left join warehouses w on w.id = mv.warehouse_id
    left join item_variants bv on bv.item_id = i.id and bv.barcode = mv.bc
    left join publications p on p.id = i.publication_id
    left join authors au on au.id = i.author_id
    left join item_reorder_levels r on r.item_id = i.id and r.warehouse_id = coalesce(mv.warehouse_id, ${single}::int)
    where ${itemFilter}`;
  // অবস্থা: স্টক আউট (০ বা কম), লো স্টক (রিঅর্ডার লেভেল বা কম), স্টক আছে
  const statusCond =
    status === "low"
      ? sql`and b.qty::numeric > 0 and b.reorder_level > 0 and b.qty::numeric <= b.reorder_level`
      : status === "out"
        ? sql`and b.qty::numeric <= 0`
        : status === "ok"
          ? sql`and b.qty::numeric > 0 and b.qty::numeric > b.reorder_level`
          : sql``;
  const rowsSql = sql`select * from (${baseSql}) b where true ${statusCond}`;

  const [rowsRes, sumRes] = await Promise.all([
    db.execute(sql`${rowsSql} order by name, wh, bc nulls first limit ${PAGE + 1} offset ${(page - 1) * PAGE}`),
    db.execute(sql`
      select count(distinct x.id)::int as n,
             coalesce(sum(greatest(x.qty::numeric, 0) * x.purchase_price), 0)::text as cost_value,
             coalesce(sum(greatest(x.qty::numeric, 0) * x.sale_price), 0)::text as sale_value,
             count(*) filter (where x.qty::numeric < 0)::int as negative,
             coalesce(sum(greatest(x.qty::numeric, 0)), 0)::text as total_qty,
             count(*) filter (where x.qty::numeric <= 0)::int as out_n,
             count(*) filter (where x.qty::numeric > 0 and x.reorder_level > 0 and x.qty::numeric <= x.reorder_level)::int as low_n
      from (${baseSql}) x`),
  ]);
  const rows = rowsRes.rows as Row[];
  const sum = sumRes.rows[0] as { n: number; cost_value: string; sale_value: string; negative: number; total_qty: string; out_n: number; low_n: number };
  const hasNext = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  // শাখা ছাড়া সারি (কোনো লেনদেন নেই, সব ওয়্যারহাউস দেখানো) — প্রতিটা শাখার আলাদা ঘর
  const noWhIds = list.filter((r) => !r.eff_wh).map((r) => Number(r.id));
  const lvRes = noWhIds.length
    ? await db.execute(sql`select item_id, warehouse_id, level from item_reorder_levels
        where item_id in (${sql.join(noWhIds.map((x) => sql`${x}`), sql`, `)}) and warehouse_id in (${whList})`)
    : { rows: [] };
  const lvMap = new Map((lvRes.rows as { item_id: number; warehouse_id: number; level: number }[]).map((x) => [`${x.item_id}:${x.warehouse_id}`, Number(x.level)]));
  const selWhs = whs.filter((w) => selected.includes(w.id));
  const rlSeen = new Set<string>();
  const shortWh = (n: string) => n.replace(/^(WIL|ওয়াহীদিয়া)\s*/i, "").slice(0, 14);

  const params = (p: number) =>
    `/inventory?${new URLSearchParams({ ...(sp.wh ? { wh: sp.wh } : {}), ...(q ? { q } : {}), ...(rlMode ? { low: "1", status } : status ? { status } : {}), page: String(p) })}`;
  const stHref = (st: string) => `/inventory?${new URLSearchParams({ ...(sp.wh ? { wh: sp.wh } : {}), ...(q ? { q } : {}), ...(rlMode ? { low: "1", status: st && st !== status ? st : "" } : st && st !== status ? { status: st } : {}) })}`;
  const n0 = (v: string) => (Number(v) ? prettyQty(v) : "");

  const transitRes = await db.execute(sql`
    select count(distinct t.id)::int as n, coalesce(sum(l.qty), 0)::text as q, coalesce(sum(l.qty * l.unit_cost), 0)::text as cost
    from transfers t join transfer_lines l on l.transfer_id = t.id
    where t.status = 'pending'`);
  const transit = transitRes.rows[0] as { n: number; q: string; cost: string };

  return (
    <div className="space-y-4">
      <style>{`.rl-in{width:4.5rem;text-align:right;padding:2px 6px;border:1px solid #d1d5db;border-radius:6px;font-variant-numeric:tabular-nums;background:#fff}
        .rl-in:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 2px #bfdbfe}
        .rl-dirty{background:#fef3c7!important;border-color:#f59e0b!important;font-weight:700}`}</style>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-xl font-bold">
          {rlMode ? (bn ? "কম স্টক / রিঅর্ডার" : "Low stock / reorder") : status === "low" ? (bn ? "লো স্টক" : "Low stock") : status === "out" ? (bn ? "স্টক আউট" : "Out of stock") : bn ? "স্টক" : "Stock"}
        </h1>
        <div className="ml-auto" />
        {canEditRl && <ReorderSaveButton formId="reorder-form" lang={lang} />}
        <form className="flex flex-wrap items-center gap-2" action="/inventory">
          {rlMode && <input type="hidden" name="low" value="1" />}
          <select name="wh" defaultValue={selected.length === 1 ? String(selected[0]) : ""} className="input w-48">
            <option value="">{bn ? "সব ওয়্যারহাউস" : "All warehouses"}</option>
            {whs.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <input name="q" defaultValue={q} placeholder={bn ? "বই / কোড / বারকোড / লেখক / প্রকাশনী" : "Title / code / barcode / author / publisher"} className="input w-72" />
          <select name="status" defaultValue={status} className="input w-36">
            <option value="">{bn ? "সব অবস্থা" : "All statuses"}</option>
            <option value="ok">{bn ? "স্টক আছে" : "In stock"}</option>
            <option value="low">{bn ? "লো স্টক" : "Low stock"}</option>
            <option value="out">{bn ? "স্টক আউট" : "Out of stock"}</option>
          </select>
          <button className="btn-outline">{bn ? "দেখুন" : "Show"}</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={bn ? "আইটেম" : "Items"} value={String(sum.n)} />
        <Stat label={bn ? "মোট স্টক (কপি)" : "Total stock (pcs)"} value={prettyQty(sum.total_qty)} />
        <Stat label={bn ? "লো স্টক" : "Low stock"} value={String(sum.low_n)} tone="amber" href={stHref("low")} active={status === "low"} />
        <Stat label={bn ? "স্টক আউট" : "Out of stock"} value={String(sum.out_n)} tone="red" href={stHref("out")} active={status === "out"} />
        <Stat label={bn ? "স্টকের মূল্য (ক্রয়মূল্যে)" : "Stock value (cost)"} value={money(sum.cost_value, lang)} />
        <Stat label={bn ? "স্টকের মূল্য (মুদ্রিত মূল্যে)" : "Stock value (printed)"} value={money(sum.sale_value, lang)} />
      </div>

      {transit.n > 0 && (
        <Link href="/transfers?st=pending" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 hover:bg-amber-100">
          <span>⏳</span>
          <b>{bn ? `${transit.n}টি ট্রান্সফার পথে আছে` : `${transit.n} transfer(s) in transit`}</b>
          <span>
            · {prettyQty(transit.q)} {bn ? "কপি" : "pcs"} · {bn ? "ক্রয়মূল্যে" : "at cost"} {money(transit.cost, lang)}
          </span>
          <span className="text-xs text-amber-700">{bn ? "— গ্রহণ না হওয়া পর্যন্ত কোনো ওয়্যারহাউসের স্টকে ধরা নেই" : "— not counted in any warehouse until received"}</span>
          <span className="ml-auto text-xs underline">{bn ? "দেখুন →" : "View →"}</span>
        </Link>
      )}

      {sp.rl && (
        <div className={`rounded-lg border px-3 py-2 text-sm ${sp.rl === "denied" || sp.rl === "too_many" ? "border-red-200 bg-red-50 text-red-700" : "border-green-200 bg-green-50 text-green-800"}`}>
          {sp.rl === "denied"
            ? bn ? "রিঅর্ডার লেভেল বদলানোর অনুমতি নেই" : "No permission to change reorder levels"
            : sp.rl === "too_many"
              ? bn ? "একবারে অনেক বেশি পরিবর্তন — কয়েক ভাগে সেভ করুন" : "Too many changes at once"
              : bn ? `✓ ${sp.rl}টি রিঅর্ডার লেভেল সেভ হয়েছে — আইটেমের পেইজেও দেখাবে` : `✓ ${sp.rl} reorder level(s) saved`}
          {sp.rlbad ? (bn ? ` · ${sp.rlbad}টি ঘরে ভুল সংখ্যা ছিল, বাদ দেওয়া হয়েছে` : ` · ${sp.rlbad} invalid skipped`) : ""}
        </div>
      )}
      {canEditRl && (
        <p className="text-xs text-gray-500">
          {bn
            ? "✏️ রিঅর্ডার লেভেলের ঘরে সংখ্যা লিখে উপরের \"পরিবর্তন সেভ করুন\" চাপুন। প্রতিটা শাখার লেভেল আলাদা। ঘর খালি রাখলে আইটেমের সাধারণ লেভেল (ধূসর লেখা) প্রযোজ্য। নতুন আইটেমের লেভেল বসাতে অবস্থা \"সব অবস্থা\" বেছে নিন।"
            : "✏️ Type reorder levels and press \"Save changes\". Each warehouse has its own level; blank = item default (grey)."}
        </p>
      )}
      <form id="reorder-form" action={saveReorderLevels}>
      <input type="hidden" name="back" value={params(page).replace(/&?page=1$/, "")} />
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>{bn ? "আইটেম কোড" : "Item code"}</th>
              <th>{bn ? "বইয়ের নাম" : "Title"}</th>
              <th>{bn ? "প্রকাশনী" : "Publisher"}</th>
              <th>{bn ? "লেখক" : "Author"}</th>
              <th className="text-right">{bn ? "মুদ্রিত মূল্য" : "Printed price"}</th>
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "প্রারম্ভিক" : "Init. qty"}</th>
              <th className="text-right">{bn ? "এসেছে" : "In"}</th>
              <th className="text-right">{bn ? "গেছে" : "Out"}</th>
              <th className="text-right">{bn ? "স্টক" : "Stock qty"}</th>
              <th className="text-right">{bn ? "রিঅর্ডার লেভেল" : "Reorder level"}</th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
              <th>{bn ? "ওয়্যারহাউস" : "Warehouse"}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={13} className="py-8 text-center text-gray-500">{bn ? "কিছু পাওয়া যায়নি" : "Nothing found"}</td>
              </tr>
            )}
            {list.map((r) => {
              // একাধিক বারকোডের বইয়ে রিঅর্ডার লেভেলের ঘর শুধু প্রথম সারিতে (লেভেল বই × শাখা ধরে)
              const rlKey = `${r.id}:${r.eff_wh ?? 0}`;
              const firstRl = !rlSeen.has(rlKey);
              rlSeen.add(rlKey);
              const qty = Number(r.qty);
              const isOut = qty <= 0;
              const isLow = !isOut && r.reorder_level > 0 && qty <= r.reorder_level;
              const href = `/inventory/${r.id}${r.wh_id ? `?wh=${r.wh_id}` : selected.length === 1 ? `?wh=${selected[0]}` : ""}`;
              return (
                <tr key={`${r.id}-${r.wh_id ?? 0}-${r.bc ?? ""}`} className="hover:bg-blue-50/40">
                  <td className="font-mono text-xs whitespace-nowrap">
                    <Link href={href} className="text-brand hover:underline">{r.sku}</Link>
                  </td>
                  <td>
                    <Link href={href} className="font-medium hover:text-brand hover:underline">{r.name}</Link>
                  </td>
                  <td className="text-gray-600">{r.pub}</td>
                  <td className="text-gray-600">{r.author}</td>
                  <td className="text-right tabular-nums">{money(r.sale_price, lang)}</td>
                  <td className="max-w-[14rem] text-xs text-gray-600">{r.codes}</td>
                  <td className="text-right text-gray-600 tabular-nums">{n0(r.init)}</td>
                  <td className="text-right text-green-700 tabular-nums">{n0(r.inq)}</td>
                  <td className="text-right text-red-700 tabular-nums">{n0(r.outq)}</td>
                  <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${isOut ? "text-red-700" : isLow ? "text-amber-700" : ""}`}>
                    {prettyQty(r.qty)}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {!canEditRl || !firstRl ? (
                      <span className="text-gray-500 tabular-nums">{r.reorder_level || ""}</span>
                    ) : r.eff_wh ? (
                      <RlInput itemId={Number(r.id)} whId={Number(r.eff_wh)} value={r.wh_level} def={Number(r.def_level)} />
                    ) : (
                      <div className="flex flex-col items-end gap-0.5">
                        {selWhs.map((w) => (
                          <label key={w.id} className="flex items-center gap-1 text-[10px] text-gray-500">
                            {shortWh(w.name)}
                            <RlInput itemId={Number(r.id)} whId={w.id} value={lvMap.get(`${r.id}:${w.id}`) ?? null} def={Number(r.def_level)} />
                          </label>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>
                    {isOut ? (
                      <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-red-700">{bn ? "স্টক আউট" : "Out"}</span>
                    ) : isLow ? (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-800">{bn ? "লো স্টক" : "Low"}</span>
                    ) : (
                      <span className="rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-green-700">{bn ? "স্টক আছে" : "In stock"}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-gray-600">{r.wh ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </form>

      <div className="flex justify-between">
        {page > 1 ? <Link className="btn-outline" href={params(page - 1)}>← {bn ? "আগের" : "Previous"}</Link> : <span />}
        {hasNext && <Link className="btn-outline" href={params(page + 1)}>{bn ? "পরের" : "Next"} →</Link>}
      </div>
    </div>
  );
}

function Stat({ label, value, tone, href, active }: { label: string; value: string; tone?: "red" | "amber"; href?: string; active?: boolean }) {
  const color = tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : "text-gray-900";
  const bar = tone === "red" ? "bg-red-500" : tone === "amber" ? "bg-amber-500" : "bg-brand";
  const cls = `relative block overflow-hidden rounded-lg border bg-white py-2 pr-3 pl-4 ${active ? "border-brand ring-2 ring-brand/20" : "border-gray-200"} ${href ? "hover:border-brand/60" : ""}`;
  const body = (
    <>
      <span className={`absolute inset-y-0 left-0 w-[3px] ${bar}`} />
      <div className="text-[.72rem] font-semibold text-gray-500">{label}</div>
      <div className={`text-lg leading-tight font-bold tabular-nums ${color}`}>{value}</div>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** একটা শাখার রিঅর্ডার লেভেলের ঘর (খালি = আইটেমের সাধারণ লেভেল, ধূসর placeholder) */
function RlInput({ itemId, whId, value, def }: { itemId: number; whId: number; value: number | null; def: number }) {
  const v = value === null || value === undefined ? "" : String(value);
  return (
    <>
      <input type="hidden" name={`o:${itemId}:${whId}`} value={v} />
      <input name={`rl:${itemId}:${whId}`} defaultValue={v} data-orig={v} inputMode="numeric" placeholder={def > 0 ? String(def) : ""} className="rl-in" />
    </>
  );
}
