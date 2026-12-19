import { WhatsAppButton } from "@/components/WhatsAppButton";
import { companyName, docImages, phoneIn, shortText } from "@/lib/share";
import { phoneList, waTk } from "@/lib/wa";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { DRAFT_SOURCES } from "@/lib/draft-sources";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteSaleDraft } from "../actions";
import { FlowStrip } from "@/components/FlowStrip";
import { flowCounts } from "@/lib/order-flow";

export const metadata = { title: "Orders & drafts" };

const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SRC_COLOR: Record<string, string> = {
  manual: "#64748b",
  stock: "#dc2626",
  call: "#2563eb",
  whatsapp: "#16a34a",
  messenger: "#7c3aed",
  ecommerce: "#ea580c",
  other: "#6b7280",
};

type Row = {
  id: number;
  created: string;
  updated: string;
  source: string;
  contact: string | null;
  customer: string | null;
  phone: string | null;
  item_count: number;
  total: string;
  note: string | null;
  by: string | null;
  age: number;
  books: string | null;
};

/**
 * অর্ডার ও ড্রাফট বক্স — সব ওয়্যারহাউসের কর্মচারী দেখতে ও ফাইনাল করতে পারে।
 * ফাইনাল করলে যে করছে তার ওয়্যারহাউস থেকে স্টক যায়।
 */
export default async function SaleDrafts({ searchParams }: { searchParams: Promise<{ ok?: string; src?: string; q?: string }> }) {
  const u = await requirePerm("sales.create");
  const { lang } = await getT();
  const bn = lang === "bn";
  const company = await companyName(lang);
  const sp = await searchParams;
  const src = DRAFT_SOURCES.some((x) => x.key === sp.src) ? sp.src! : "";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const digits = q.replace(/\D/g, "");

  const [res, sum, flow] = await Promise.all([
    db.execute(sql`
      select d.id, to_char(d.created_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM') as created,
             to_char(d.updated_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM') as updated,
             d.source, d.contact, c.name as customer, c.phone, d.item_count, d.total::text as total, d.note, u.full_name as by,
             (current_date - (d.created_at at time zone 'Asia/Dhaka')::date)::int as age,
             (select string_agg(x->>'name', ' · ') from (select x from jsonb_array_elements(case when jsonb_typeof(d.data->'lines') = 'array' then d.data->'lines' else '[]'::jsonb end) x limit 3) z) as books
      from sale_drafts d
      left join customers c on c.id = d.customer_id
      left join users u on u.id = d.created_by
      where ${src ? sql`d.source = ${src}` : sql`true`}
        and ${
          q
            ? sql`(c.name ilike ${like} or c.phone ilike ${like} or d.contact ilike ${like} or d.note ilike ${like} or d.data::text ilike ${like}
                  ${digits && digits.length <= 9 ? sql`or d.id = ${Number(digits)}` : sql``})`
            : sql`true`
        }
      order by d.created_at asc
      limit 500`),
    db.execute(sql`
      select d.source, count(*)::int as n, coalesce(sum(d.total), 0)::text as total,
             count(*) filter (where (d.created_at at time zone 'Asia/Dhaka')::date = (now() at time zone 'Asia/Dhaka')::date)::int as today,
             max(current_date - (d.created_at at time zone 'Asia/Dhaka')::date)::int as oldest
      from sale_drafts d group by d.source`),
    flowCounts(u.perms),
  ]);
  const rows = res.rows as Row[];
  const bySrc = new Map((sum.rows as { source: string; n: number; total: string; today: number; oldest: number }[]).map((r) => [r.source, r]));
  const all = [...bySrc.values()].reduce(
    (a, r) => ({ n: a.n + Number(r.n), total: a.total + Number(r.total), today: a.today + Number(r.today), oldest: Math.max(a.oldest, Number(r.oldest)) }),
    { n: 0, total: 0, today: 0, oldest: 0 },
  );
  const link = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(src ? { src } : {}), ...(q ? { q } : {}), ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const s = p.toString();
    return `/sales/drafts${s ? `?${s}` : ""}`;
  };
  const srcOf = (k: string) => DRAFT_SOURCES.find((x) => x.key === k) ?? DRAFT_SOURCES[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="h-9 w-1.5 rounded-full bg-amber-500" />
        <div>
          <h1 className="text-xl leading-tight font-bold">{bn ? "অর্ডার ও ড্রাফট" : "Orders & drafts"}</h1>
          <p className="text-xs text-gray-500">
            {bn
              ? "ফোন/হোয়াটসঅ্যাপ/মেসেঞ্জার/ইকমার্সের অর্ডার ও স্টকের অপেক্ষায় থাকা ভাউচার — যেকোনো ওয়্যারহাউস থেকে খুলে ফাইনাল করা যায়"
              : "Phone/WhatsApp/Messenger/e-commerce orders and vouchers waiting for stock — any warehouse can open and finalize"}
          </p>
        </div>
        <Link href="/sales/new" className="btn-primary ml-auto">
          ＋ {bn ? "নতুন অর্ডার / বিক্রয়" : "New order / sale"}
        </Link>
      </div>
      <FlowStrip f={flow} active="orders" />
      {sp.ok === "deleted" && <p className="rounded-lg border border-green-200 bg-green-50 p-2 text-sm text-green-800">✓ {bn ? "ড্রাফট মুছে ফেলা হয়েছে" : "Draft deleted"}</p>}

      {/* সারসংক্ষেপ */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Kpi k={bn ? "অপেক্ষমাণ অর্ডার" : "Pending orders"} v={String(all.n)} sub={all.today ? `${bn ? "আজ নতুন" : "New today"}: ${all.today}` : undefined} color="#d97706" />
        <Kpi k={bn ? "মোট টাকা" : "Total value"} v={`৳ ${fmt(all.total)}`} color="#2563eb" big />
        <Kpi k={bn ? "সবচেয়ে পুরনো" : "Oldest"} v={all.n ? (bn ? `${all.oldest} দিন` : `${all.oldest} day(s)`) : "—"} color={all.oldest >= 3 ? "#dc2626" : "#64748b"} />
        <Kpi k={bn ? "স্টকের অপেক্ষায়" : "Waiting for stock"} v={String(bySrc.get("stock")?.n ?? 0)} sub={bySrc.get("stock") ? `৳ ${fmt(Number(bySrc.get("stock")!.total))}` : undefined} color="#dc2626" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={link({ src: "" })} className={`rounded-lg border px-3 py-1.5 text-sm ${!src ? "border-gray-800 bg-gray-800 text-white" : "border-gray-200 bg-white hover:border-gray-400"}`}>
          {bn ? "সব" : "All"} <b className="ml-1">{all.n}</b>
        </Link>
        {DRAFT_SOURCES.map((x) => {
          const r = bySrc.get(x.key);
          const on = src === x.key;
          return (
            <Link
              key={x.key}
              href={link({ src: on ? "" : x.key })}
              className={`rounded-lg border bg-white px-3 py-1.5 text-sm hover:border-gray-400 ${on ? "font-semibold" : ""}`}
              style={{ borderColor: on ? SRC_COLOR[x.key] : undefined, borderLeft: `3px solid ${SRC_COLOR[x.key]}` }}
            >
              {x.icon} {bn ? x.bn : x.en} <b className="ml-1">{r?.n ?? 0}</b>
              {r && Number(r.total) > 0 && <span className="ml-1 text-xs text-gray-500">৳ {fmt(Number(r.total))}</span>}
            </Link>
          );
        })}
      </div>

      <form method="get" className="flex gap-2">
        {src && <input type="hidden" name="src" value={src} />}
        <input name="q" defaultValue={q} className="input max-w-md" placeholder={bn ? "কাস্টমার, মোবাইল, যোগাযোগ, বইয়ের নাম, নোট, D-নং…" : "Customer, phone, contact, book, note, D-no…"} />
        <button className="btn-outline">{bn ? "খুঁজুন" : "Search"}</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <tr className="[&_th]:px-3 [&_th]:py-2.5">
              <th>#</th>
              <th>{bn ? "তৈরি" : "Created"}</th>
              <th>{bn ? "উৎস" : "Source"}</th>
              <th>{bn ? "কাস্টমার / যোগাযোগ" : "Customer / contact"}</th>
              <th>{bn ? "বই" : "Items"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
              <th>{bn ? "নোট" : "Note"}</th>
              <th>{bn ? "করেছেন" : "By"}</th>
              <th className="text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12 text-center text-gray-500">
                  {bn ? "কোনো অপেক্ষমাণ অর্ডার বা ড্রাফট নেই" : "No pending orders or drafts"}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const s = srcOf(r.source);
              return (
                <tr key={r.id} className="hover:bg-amber-50/40">
                  <td className="font-mono font-semibold">D-{r.id}</td>
                  <td className="whitespace-nowrap">
                    <div>{r.created}</div>
                    <div className={`text-[11px] ${r.age >= 3 ? "font-semibold text-red-600" : "text-gray-400"}`}>
                      {r.age === 0 ? (bn ? "আজ" : "today") : bn ? `${r.age} দিন আগে` : `${r.age} day(s) ago`}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: SRC_COLOR[s.key] }}>
                      {s.icon} {bn ? s.bn : s.en}
                    </span>
                  </td>
                  <td>
                    <div className="font-medium">{r.customer ?? (r.contact ? "" : bn ? "নগদ কাস্টমার" : "Walk-in")}</div>
                    {r.phone && (
                      <a href={`tel:${r.phone}`} className="text-[11px] text-gray-500 hover:underline">
                        {r.phone}
                      </a>
                    )}
                    {r.contact && <div className="text-[11px] text-gray-600">☎ {r.contact}</div>}
                  </td>
                  <td className="max-w-[260px]">
                    <div className="truncate text-gray-700" title={r.books ?? ""}>
                      {r.books ?? "—"}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {r.item_count} {bn ? "টি আইটেম" : "items"}
                    </div>
                  </td>
                  <td className="text-right font-semibold whitespace-nowrap tabular-nums">{fmt(Number(r.total))}</td>
                  <td className="max-w-[180px] truncate text-gray-600" title={r.note ?? ""}>
                    {r.note || "—"}
                  </td>
                  <td className="text-xs text-gray-500">
                    {r.by ?? "—"}
                    {r.updated !== r.created && <div className="text-[10px] text-gray-400">↻ {r.updated}</div>}
                  </td>
                  <td className="no-print text-center whitespace-nowrap">
                    <Link href={`/sales/new?draft=${r.id}`} className="btn-primary px-3 py-1 text-xs">
                      {bn ? "খুলুন / ফাইনাল" : "Open / finalize"}
                    </Link>
                    <a href={`/print/draft/${r.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "প্রিন্ট (৮০ মিমি / A4 — পরের পেইজে বাছাই)" : "Print (80mm / A4 — choose next)"} className="ml-1 inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      🖨
                    </a>
                    <WhatsAppButton
                      variant="icon"
                      lang={lang}
                      fileName={`D-${r.id}`}
                      images={docImages("draft", r.id, lang)}
                      text={shortText(
                        { company, title: bn ? "অর্ডার" : "Order", no: `D-${r.id}` },
                        [
                          `${bn ? "নাম" : "Name"}: ${r.customer ?? r.contact ?? "—"}`,
                          `${bn ? "বই" : "Items"}: ${r.item_count}`,
                          `*${bn ? "মোট" : "Total"}: ৳ ${waTk(Number(r.total))}*`,
                          r.note && `${bn ? "নোট" : "Note"}: ${r.note}`,
                          bn ? "অর্ডারটি নিশ্চিত করতে এই মেসেজের উত্তর দিন।" : "Please reply to confirm this order.",
                        ],
                        lang,
                      )}
                      phones={phoneList([
                        { label: bn ? "কাস্টমার" : "Customer", phone: r.phone },
                        { label: bn ? "যোগাযোগ" : "Contact", phone: phoneIn(r.contact) },
                      ])}
                    />
                    <form action={deleteSaleDraft} className="ml-1 inline">
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmButton message={bn ? "এই অর্ডার/ড্রাফট মুছে ফেলবেন?" : "Delete this draft?"} className="rounded px-2 py-1 text-red-600 hover:bg-red-50">
                        🗑
                      </ConfirmButton>
                    </form>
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

function Kpi({ k, v, sub, color, big }: { k: string; v: string; sub?: string; color: string; big?: boolean }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] text-gray-500">{k}</div>
      <div className={`leading-tight font-bold tabular-nums ${big ? "text-xl" : "text-lg"}`} style={big ? { color } : undefined}>
        {v}
      </div>
      {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
