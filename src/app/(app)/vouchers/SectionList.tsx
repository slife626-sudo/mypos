import { WhatsAppButton } from "@/components/WhatsAppButton";
import { attachReady } from "@/lib/attachments";
import { companyName, docImages, shortText } from "@/lib/share";
import { phoneList, waTk } from "@/lib/wa";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { cashAccounts, VOUCHER_KINDS, type AcctOpt, type VoucherKind } from "@/lib/accounting";
import { docNo, fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT, tr } from "@/lib/i18n";
import { sectionByKey, type SectionKey } from "@/lib/voucher-sections";
import { PrintButton } from "@/components/PrintButton";
import { SectionHead } from "./SectionHead";

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Row = {
  bills?: number;
  parts?: { id: number; n: string; a: number }[] | null;
  id: number;
  doc_date: string;
  tm: string;
  kind: VoucherKind;
  amount: string;
  note: string | null;
  status: string;
  acc_id: number | null;
  acc: string | null;
  ctr_id: number | null;
  ctr: string | null;
  party: string | null;
  phone: string | null;
  party_type: string | null;
  party_id: number | null;
  by: string | null;
  linked_amt: string | null;
  link_to: number | null;
  link_kind: string | null;
};

type SP = { q?: string; from?: string; to?: string; kind?: string; acc?: string; ctr?: string; grp?: string; void?: string };

/** অংশের তালিকা পেইজ (আদায়, পরিশোধ, খরচ, আয়, ট্রান্সফার, ঋণ, রিফান্ড, রাইট-অফ) */
export async function SectionList({ secKey, searchParams }: { secKey: SectionKey; searchParams: Promise<SP> }) {
  const user = await requirePerm("vouchers.view");
  const sec = sectionByKey(secKey)!;
  const { lang } = await getT();
  const bn = lang === "bn";
  const company = await companyName(lang);
  const sp = await searchParams;
  const today = todayDhaka();
  const from = isDate(sp.from) ? sp.from : addDays(today, -6);
  const to = isDate(sp.to) ? sp.to : today;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const kindF = (sec.kinds as string[]).includes(sp.kind ?? "") ? (sp.kind as VoucherKind) : null;
  const accF = Number(sp.acc) || 0;
  const ctrF = Number(sp.ctr) || 0;
  const grp = (sp.grp ?? "").slice(0, 20);
  const showVoid = sp.void === "1";
  const kinds = kindF ? [kindF] : sec.kinds;
  const metas = sec.kinds.map((k) => VOUCHER_KINDS[k]);
  const hasParty = metas.some((m) => m.party);
  const customerParty = metas.every((m) => m.party === "customer");
  const hasCounter = metas.some((m) => m.counterLabel);
  const hasAccount = metas.some((m) => !m.noAccount);
  const m0 = VOUCHER_KINDS[sec.kinds[0]];
  const nameCol = (t: string) => (bn ? sql.raw(`coalesce(${t}.name_bn, ${t}.name)`) : sql.raw(`${t}.name`));

  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  const digits = q.replace(/\D/g, "");
  const qCond = !q
    ? sql`true`
    : sql`(v.note ilike ${like} or cu.name ilike ${like} or su.name ilike ${like} or cu.phone ilike ${like} or su.phone ilike ${like}
           or a.name ilike ${like} or c.name ilike ${like} or v.amount::text = ${q.replace(/,/g, "")}
           ${digits && digits.length <= 9 ? sql`or v.id = ${Number(digits)}` : sql``})`;

  const res = await db.execute(sql`
    select v.id, v.doc_date::text as doc_date, to_char(v.created_at at time zone 'Asia/Dhaka', 'HH12:MI AM') as tm,
           v.kind, v.amount::text as amount, v.note, v.status, v.party_type, v.party_id,
           a.id as acc_id, ${nameCol("a")} as acc,
           -- একাধিক হিসাব থেকে হলে প্রতিটা ভাগ: [{ id, n, a }]
           (select jsonb_agg(jsonb_build_object('id', x.id, 'n', ${nameCol("x")}, 'a', (e->>'a')::numeric) order by (e->>'a')::numeric desc)
              from jsonb_array_elements(case when jsonb_typeof(to_jsonb(v)->'pay_split') = 'array' then to_jsonb(v)->'pay_split' end) e
              join accounts x on 'acc:' || x.id = e->>'m') as parts, c.id as ctr_id, ${nameCol("c")} as ctr,
           coalesce(cu.name, su.name) as party, coalesce(cu.phone, su.phone) as phone, u.full_name as by,
           (select sum(c.amount) from vouchers c where c.linked_id = v.id and c.status = 'posted')::text as linked_amt,
           (select p.id from vouchers p where p.id = v.linked_id) as link_to,
           (select p.kind from vouchers p where p.id = v.linked_id) as link_kind,
           ${(await attachReady()) ? sql`(select count(*)::int from doc_attachments x where x.ref_type = 'voucher' and x.ref_id = v.id)` : sql`0`} as bills
    from vouchers v
    left join accounts a on a.id = v.account_id
    left join accounts c on c.id = v.counter_account_id
    left join customers cu on v.party_type = 'customer' and cu.id = v.party_id
    left join suppliers su on v.party_type = 'supplier' and su.id = v.party_id
    left join users u on u.id = v.created_by
    where v.kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})
      and v.doc_date between ${from} and ${to}
      ${showVoid ? sql`` : sql`and v.status = 'posted'`}
      ${accF ? sql`and (v.account_id = ${accF} or coalesce(to_jsonb(v)->'pay_split', '[]') @> jsonb_build_array(jsonb_build_object('m', ${"acc:" + accF}::text)))` : sql``}
      ${ctrF ? sql`and v.counter_account_id = ${ctrF}` : sql``}
      ${grp ? sql`and cu.price_tier = ${grp}` : sql``}
      and ${qCond}
    order by v.doc_date desc, v.id desc
    limit 2000`);
  const rows = (res.rows as Row[]).map((r) => ({ ...r, id: Number(r.id), amt: Number(r.amount) }));
  const posted = rows.filter((r) => r.status === "posted");
  const total = posted.reduce((a, r) => a + r.amt, 0);
  const todayTotal = posted.filter((r) => r.doc_date === today).reduce((a, r) => a + r.amt, 0);
  const parties = new Set(posted.filter((r) => r.party_id).map((r) => `${r.party_type}:${r.party_id}`)).size;

  // ভাগ করে মোট (কোথায় জমা / কোন খাত / কোন ধরন)
  const groups = new Map<string, { label: string; sum: number; n: number; href: Record<string, string> }>();
  for (const r0 of posted) {
    // হিসাব ধরে ভাগ করলে: কয়েক হিসাব থেকে দেওয়া ভাউচারের প্রতিটা ভাগ তার নিজের হিসাবে
    for (const r of sec.groupBy === "account" && r0.parts?.length ? r0.parts.map((p) => ({ ...r0, acc_id: p.id, acc: p.n, amt: Number(p.a) })) : [r0]) {
    const key =
      sec.groupBy === "account" ? `a${r.acc_id}` : sec.groupBy === "counter" ? `c${r.ctr_id}` : sec.groupBy === "party" ? `p${r.party_type}${r.party_id}` : `k${r.kind}`;
    const label =
      sec.groupBy === "account"
        ? (r.acc ?? "—")
        : sec.groupBy === "counter"
          ? (r.ctr ?? "—")
          : sec.groupBy === "party"
            ? (r.party ?? "—")
            : tr(VOUCHER_KINDS[r.kind].label, lang);
    const href: Record<string, string> =
      sec.groupBy === "account"
        ? { acc: String(r.acc_id ?? "") }
        : sec.groupBy === "counter"
          ? { ctr: String(r.ctr_id ?? "") }
          : sec.groupBy === "party"
            ? { q: r.party ?? "" }
            : { kind: r.kind };
    const g = groups.get(key) ?? { label, sum: 0, n: 0, href };
    g.sum += r.amt;
    g.n++;
    groups.set(key, g);
    }
  }
  const groupList = [...groups.values()].sort((a, b) => b.sum - a.sum);

  const [cash, tiersRes] = await Promise.all([
    hasAccount ? cashAccounts() : Promise.resolve([] as AcctOpt[]),
    customerParty
      ? db.execute(sql`select distinct price_tier as t from customers where price_tier is not null and price_tier <> '' order by 1`).then((r) => r.rows as { t: string }[])
      : Promise.resolve([] as { t: string }[]),
  ]);
  const tiers = tiersRes.map((r) => r.t);

  const link = (o: Record<string, string>) => {
    const base: Record<string, string> = { from, to };
    if (q) base.q = q;
    if (kindF) base.kind = kindF;
    if (accF) base.acc = String(accF);
    if (ctrF) base.ctr = String(ctrF);
    if (grp) base.grp = grp;
    if (showVoid) base.void = "1";
    const p = new URLSearchParams({ ...base, ...o });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `${sec.path}?${p}`;
  };
  const presets: [string, string, string][] = [
    [bn ? "আজ" : "Today", today, today],
    [bn ? "গতকাল" : "Yesterday", addDays(today, -1), addDays(today, -1)],
    [bn ? "৭ দিন" : "7 days", addDays(today, -6), today],
    [bn ? "৩০ দিন" : "30 days", addDays(today, -29), today],
    [bn ? "এই মাস" : "This month", today.slice(0, 8) + "01", today],
  ];
  const canCreate = user.perms.has("vouchers.create");
  const filtered = !!(q || kindF || accF || ctrF || grp);
  const partyHead = m0.party === "customer" ? (bn ? "যার থেকে আদায়" : "Received from") : m0.party === "supplier" ? (bn ? "যাকে দেওয়া" : "Paid to") : bn ? "পার্টি" : "Party";
  const partyLabel = sec.key === "receive" ? partyHead : sec.key === "payment" ? partyHead : sec.key === "refund" ? (bn ? "কাস্টমার / সাপ্লায়ার" : "Customer / supplier") : bn ? "কাস্টমার" : "Customer";
  const cols = 5 + (sec.kinds.length > 1 ? 1 : 0) + (hasParty ? 1 : 0) + (hasCounter ? 1 : 0) + (hasAccount ? 1 : 0) + 1;

  return (
    <div className="space-y-3">
      <SectionHead
        sec={sec}
        lang={lang}
        active="list"
        canCreate={canCreate}
        right={<PrintButton label={bn ? "প্রিন্ট" : "Print"} />}
      />

      {/* ফিল্টার */}
      <form method="get" className="no-print card space-y-2 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.7fr_.85fr_.85fr_1fr_auto]">
          <div>
            <label className="label">{bn ? "খুঁজুন" : "Search"}</label>
            <input name="q" defaultValue={q} className="input" placeholder={bn ? "নাম, মোবাইল, বিবরণ, নং বা টাকার পরিমাণ…" : "Name, phone, description, no or amount…"} />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ থেকে" : "From"}</label>
            <input type="date" name="from" defaultValue={from} className="input" />
          </div>
          <div>
            <label className="label">{bn ? "তারিখ পর্যন্ত" : "To"}</label>
            <input type="date" name="to" defaultValue={to} className="input" />
          </div>
          {customerParty && tiers.length > 0 ? (
            <div>
              <label className="label">{bn ? "কাস্টমার গ্রুপ" : "Customer group"}</label>
              <select name="grp" defaultValue={grp} className="input">
                <option value="">{bn ? "সব গ্রুপ" : "All groups"}</option>
                {tiers.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          ) : hasAccount ? (
            <div>
              <label className="label">{tr(m0.accountLabel, lang)}</label>
              <select name="acc" defaultValue={accF || ""} className="input">
                <option value="">{bn ? "সব হিসাব" : "All accounts"}</option>
                {cash.map((a) => (
                  <option key={a.id} value={a.id}>
                    {bn && a.nameBn ? a.nameBn : a.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}
          <div className="flex items-end gap-2">
            {kindF && <input type="hidden" name="kind" value={kindF} />}
            {customerParty && tiers.length > 0 && accF > 0 && <input type="hidden" name="acc" value={accF} />}
            {ctrF > 0 && <input type="hidden" name="ctr" value={ctrF} />}
            {showVoid && <input type="hidden" name="void" value="1" />}
            <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
            {(filtered || sp.from || sp.to) && (
              <Link href={sec.path} className="btn-outline">
                {bn ? "রিসেট" : "Reset"}
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {presets.map(([l, f, t]) => (
            <Link
              key={l}
              href={link({ from: f, to: t })}
              className={`rounded-full border px-2.5 py-0.5 ${from === f && to === t ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </Link>
          ))}
          {sec.kinds.length > 1 && (
            <>
              <span className="mx-1 text-gray-300">|</span>
              {[null, ...sec.kinds].map((k) => (
                <Link
                  key={k ?? "all"}
                  href={link({ kind: k ?? "" })}
                  className={`rounded-full border px-2.5 py-0.5 ${kindF === k ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}
                >
                  {k ? tr(VOUCHER_KINDS[k].label, lang) : bn ? "সব ধরন" : "All types"}
                </Link>
              ))}
            </>
          )}
          <span className="ml-auto" />
          <Link href={link({ void: showVoid ? "" : "1" })} className={`rounded-full border px-2.5 py-0.5 ${showVoid ? "border-red-400 bg-red-50 text-red-700" : "border-gray-300 text-gray-500 hover:bg-gray-50"}`}>
            {showVoid ? "✓ " : ""}
            {bn ? "বাতিলগুলোও দেখাও" : "Show voided"}
          </Link>
        </div>
      </form>

      {/* সারসংক্ষেপ */}
      <div className="no-print grid grid-cols-2 gap-2 md:grid-cols-4">
        <Kpi k={bn ? "মোট টাকা" : "Total amount"} v={`৳ ${fmt(total)}`} color={sec.color} big />
        <Kpi k={bn ? "এন্ট্রি" : "Entries"} v={String(posted.length)} sub={hasParty ? `${parties} ${bn ? "জন পার্টি" : "parties"}` : undefined} color="#64748b" />
        <Kpi k={bn ? "গড়" : "Average"} v={`৳ ${fmt(posted.length ? total / posted.length : 0)}`} color="#64748b" />
        <Kpi k={bn ? "আজ" : "Today"} v={`৳ ${fmt(todayTotal)}`} color="#0891b2" />
      </div>

      {groupList.length > 1 && (
        <div className="no-print card p-3">
          <div className="mb-2 text-xs font-semibold text-gray-500">
            {sec.groupBy === "account"
              ? tr(m0.accountLabel, lang)
              : sec.groupBy === "counter"
                ? m0.counterLabel ? tr(m0.counterLabel, lang) : ""
                : sec.groupBy === "party"
                  ? bn ? "সাপ্লায়ার অনুযায়ী" : "By supplier"
                  : bn ? "ধরন অনুযায়ী" : "By type"}
            {bn ? " — ভাগ করে মোট (চাপলে শুধু সেগুলো দেখাবে)" : " — breakdown (click to filter)"}
          </div>
          <div className="flex flex-wrap gap-2">
            {groupList.map((g) => {
              const pct = total ? (g.sum / total) * 100 : 0;
              return (
                <Link key={g.label} href={link(g.href)} className="group min-w-[170px] flex-1 rounded-lg border border-gray-200 px-3 py-2 hover:border-gray-400 sm:flex-none">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm text-gray-700">{g.label}</span>
                    <span className="text-[11px] text-gray-400">{g.n}</span>
                  </div>
                  <div className="font-bold tabular-nums">৳ {fmt(g.sum)}</div>
                  <div className="mt-1 h-1 rounded bg-gray-100">
                    <div className="h-1 rounded" style={{ width: `${pct}%`, background: sec.color }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* তালিকা */}
      <div className="card overflow-x-auto p-0 print:border-0 print:shadow-none">
        <div className="hidden px-1 pb-2 print:block">
          <div className="text-[14pt] font-bold">{tr(sec.title, lang)}</div>
          <div className="text-[9pt] text-gray-600">
            {fmtDate(from, lang)} – {fmtDate(to, lang)}
            {q ? ` · "${q}"` : ""}
            {kindF ? ` · ${tr(VOUCHER_KINDS[kindF].label, lang)}` : ""}
          </div>
        </div>
        <table className="w-full min-w-[900px] text-sm print:min-w-0 print:text-[8.5pt]">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 print:border-y-2 print:border-gray-800 print:bg-white [&_th]:px-3 [&_th]:py-2.5">
              <th>{bn ? "তারিখ" : "Date"}</th>
              <th>{bn ? "নং" : "Reference"}</th>
              {sec.kinds.length > 1 && <th>{bn ? "ধরন" : "Type"}</th>}
              {hasParty && <th>{partyLabel}</th>}
              {hasCounter && <th>{m0.counterLabel ? tr(m0.counterLabel, lang) : ""}</th>}
              {hasAccount && <th>{tr(m0.accountLabel, lang)}</th>}
              <th>{bn ? "বিবরণ" : "Description"}</th>
              <th className="text-right">{bn ? "টাকা" : "Amount"}</th>
              <th>{bn ? "এন্ট্রি" : "By"}</th>
              <th className="no-print text-center">{bn ? "অ্যাকশন" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 [&_td]:px-3 [&_td]:py-2">
            {rows.length === 0 && (
              <tr>
                <td colSpan={cols} className="py-14 text-center text-gray-500">
                  {bn ? "এই সময়ে কোনো এন্ট্রি নেই" : "No entries for this period"}
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const meta = VOUCHER_KINDS[r.kind];
              const voided = r.status !== "posted";
              return (
                <tr key={r.id} className={voided ? "bg-gray-50 text-gray-400" : "hover:bg-blue-50/40"}>
                  <td className="whitespace-nowrap">
                    <div>{fmtDate(r.doc_date, lang)}</div>
                    <div className="text-[11px] text-gray-400">{r.tm}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    <Link href={`/vouchers/${r.id}`} className={`font-mono font-semibold hover:underline ${voided ? "line-through" : "text-brand"}`}>
                      {docNo(meta.prefix, r.id)}
                    </Link>
                    {voided && <div className="text-[10px] font-bold text-red-600">{bn ? "বাতিল" : "VOID"}</div>}
                  </td>
                  {sec.kinds.length > 1 && (
                    <td className="whitespace-nowrap">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">{tr(meta.label, lang)}</span>
                    </td>
                  )}
                  {hasParty && (
                    <td>
                      {r.party ? (
                        <>
                          <Link
                            href={`/reports/ledger?type=${r.party_type}&id=${r.party_id}`}
                            className="font-medium text-gray-900 hover:text-brand hover:underline"
                            title={bn ? "লেজার দেখুন" : "View ledger"}
                          >
                            {r.party}
                          </Link>
                          {r.phone && <div className="text-[11px] text-gray-500">{r.phone}</div>}
                        </>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  )}
                  {hasCounter && <td>{r.ctr ?? <span className="text-gray-300">—</span>}</td>}
                  {hasAccount && (
                    <td className="whitespace-nowrap">
                      {r.parts?.length ? (
                        <span className="flex flex-wrap gap-1">
                          {r.parts.map((p) => (
                            <span key={p.id} className="rounded-md bg-gray-100 px-2 py-0.5 text-[13px] whitespace-nowrap">
                              {p.n} {Number(p.a).toLocaleString("en-IN")}
                            </span>
                          ))}
                        </span>
                      ) : r.acc ? (
                        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[13px]">{r.acc}</span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  )}
                  <td className="max-w-[320px]">
                    <div className="line-clamp-2 text-gray-700" title={r.note ?? ""}>
                      {r.note || <span className="text-gray-300">—</span>}
                    </div>
                  </td>
                  <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${voided ? "line-through" : ""}`}>
                    {fmt(r.amt)}
                    {Number(r.linked_amt) > 0 && (
                      <div className="text-[11px] font-normal text-teal-700">
                        + {r.kind === "receive" ? (bn ? "ছাড়/মাফ" : "disc.") : bn ? "কমিশন" : "comm."} {fmt(Number(r.linked_amt))}
                      </div>
                    )}
                    {r.link_to && (
                      <Link href={`/vouchers/${r.link_to}`} className="block text-[11px] font-normal text-gray-500 hover:underline">
                        ↔ {r.link_kind === "receive" ? "RV" : "PV"}-{String(r.link_to).padStart(6, "0")}
                      </Link>
                    )}
                  </td>
                  <td className="text-xs whitespace-nowrap text-gray-500">{r.by ?? "—"}</td>
                  <td className="no-print text-center whitespace-nowrap">
                    <Link href={`/vouchers/${r.id}`} title={bn ? "দেখুন" : "View"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                      👁
                    </Link>
                    {Number(r.bills) > 0 && (
                      <Link href={`/vouchers/${r.id}#bills`} title={bn ? `বিলের ছবি (${r.bills}টা)` : `Bill photos (${r.bills})`} className="relative inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        🧾
                        {Number(r.bills) > 1 && <span className="absolute -top-1 -right-1 rounded-full bg-amber-500 px-1 text-[10px] leading-4 font-bold text-white">{r.bills}</span>}
                      </Link>
                    )}
                    {!voided && (
                      <a href={`/print/voucher/${r.id}?size=pos`} target="_blank" rel="noreferrer" title={bn ? "রিসিট প্রিন্ট" : "Print receipt"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        🖨
                      </a>
                    )}
                    {!voided && (
                      <WhatsAppButton
                        variant="icon"
                        lang={lang}
                        fileName={docNo(meta.prefix, r.id)}
                        images={docImages("voucher", r.id, lang)}
                        text={shortText(
                          { company, title: tr(meta.label, lang), no: docNo(meta.prefix, r.id), date: r.doc_date },
                          [
                            r.party && `${bn ? "নাম" : "Name"}: ${r.party}`,
                            `*${bn ? "টাকা" : "Amount"}: ৳ ${waTk(Number(r.amount))}*`,
                            r.linked_amt && Number(r.linked_amt) > 0 && `${bn ? "সাথে ছাড়/কমিশন" : "With discount/commission"}: ৳ ${waTk(Number(r.linked_amt))}`,
                            r.note && `${bn ? "বিবরণ" : "Note"}: ${r.note}`,
                          ],
                          lang,
                        )}
                        phones={phoneList([{ label: r.party ?? (bn ? "পার্টি" : "Party"), phone: r.phone }])}
                      />
                    )}
                    {!voided && canCreate && (
                      <Link href={`/vouchers/${r.id}/edit`} title={bn ? "এডিট" : "Edit"} className="inline-block rounded px-1.5 py-0.5 hover:bg-gray-100">
                        ✏️
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {posted.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold print:border-gray-800 print:bg-white [&_td]:px-3 [&_td]:py-2.5">
                <td colSpan={cols - 3} className="text-right">
                  {bn ? `মোট (${posted.length}টি এন্ট্রি)` : `Total (${posted.length} entries)`}
                </td>
                <td className="text-right tabular-nums">৳ {fmt(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
        {rows.length === 2000 && <p className="px-3 py-2 text-xs text-gray-500">{bn ? "প্রথম ২০০০টি দেখানো হচ্ছে — তারিখের সীমা ছোট করুন" : "Showing first 2000 — narrow the dates"}</p>}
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
