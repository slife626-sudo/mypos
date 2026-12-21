import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, docNo, todayDhaka } from "@/lib/docs";
import { FairAdmin } from "./FairAdmin";
import { Reopen } from "./Reopen";
import { listQty, listsOfFair, LIST_STATUS } from "@/lib/fair-lists";
import { FairExpenseForm } from "./FairExpenseForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { attachFairExpenses, unlinkFairExpense, voidFairExpense } from "../actions";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { looseExpenses, fairDiscLabel, fairExpenses, fairLine, fairReport, fairRows, fairTransfers, getFair } from "@/lib/fairs";

export const metadata = { title: "বইমেলা" };

const n = (x: number) => (Math.round(x * 1000) / 1000).toLocaleString("bn-BD");
const tk = (x: number) => `৳ ${Math.round(x).toLocaleString("bn-BD")}`;
const pc = (x: number) => `${(Math.round(x * 10) / 10).toLocaleString("bn-BD")}%`;
const day = (d: string | null) => (d ? new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric" }) : "");

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3" style={{ borderLeft: `4px solid ${tone}` }}>
      <div className="text-sm text-gray-600">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

export default async function FairPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; exp?: string; dep?: string; attach?: string }> }) {
  const user = await requireUser();
  const f = await getFair(Number((await params).id));
  if (!f) notFound();
  if (!user.isSuperadmin && !(await canUseWarehouse(user, f.warehouse_id)) && !(await canUseWarehouse(user, f.home_warehouse_id))) notFound();
  const sp = await searchParams;
  const open = f.status === "open";
  const can = user.perms.has("transfers.manage");
  // নতুন বছরে আবার শুরু: শুধু এই মেলার সর্বশেষ বছর থেকে
  const newer = !open && ((await db.execute(sql`select exists (select 1 from fairs where warehouse_id = ${f.warehouse_id} and created_at > ${f.created_at}::timestamptz) as n`)).rows[0] as { n: boolean }).n;
  const prevCount = Number(((await db.execute(sql`select count(*)::int as n from fairs where warehouse_id = ${f.warehouse_id} and status = 'closed' and created_at < ${f.created_at}::timestamptz`)).rows[0] as { n: number }).n);
  const [rows, exps, trs, deps, rep] = await Promise.all([open ? fairRows(f, user.id) : Promise.resolve([]), fairExpenses(f.id), fairTransfers(f), fairExpenses(f.id, "receive"), open ? Promise.resolve([]) : fairReport(f)]);
  const lists = await listsOfFair(f.id);
  const canExp = user.perms.has("vouchers.create");
  const canVoid = user.perms.has("vouchers.void");
  const loose = open && canExp && sp.attach ? await looseExpenses(f) : [];
  const expTotal = exps.reduce((s, e) => s + e.amount, 0);
  const depTotal = deps.reduce((s, e) => s + e.amount, 0);
  const sent = trs.filter((t) => t.inbound && t.status === "received").reduce((s, t) => s + t.qty, 0);
  const atFair = rows.reduce((s, r) => s + r.stock, 0);
  const valueAtFair = rows.reduce((s, r) => s + fairLine(r.price, r.stock, r.pct).net / 100, 0);
  const counted = rows.reduce((s, r) => s + r.ret + r.gift + r.damage, 0);
  const sold = rep.reduce((s, r) => s + r.sold, 0);
  const cogs = rep.reduce((s, r) => s + r.cost, 0);
  const grossAll = rep.reduce((s, r) => s + r.gross, 0);
  const amtAll = rep.reduce((s, r) => s + r.amt, 0);
  const giftCost = rep.reduce((s, r) => s + r.gift_cost, 0);
  const dmgCost = rep.reduce((s, r) => s + r.damage_cost, 0);
  const profit = (f.received ?? 0) - cogs - expTotal - giftCost - dmgCost;
  const ok = { dep: "বিক্রির টাকা জমা লেখা হয়েছে।", dep_saved: "জমার পরিবর্তন সেভ হয়েছে।", dep_void: "জমাটা বাতিল হয়েছে, হিসাব থেকে উঠে গেছে।", exp: "খরচ লেখা হয়েছে, মেলার খরচে যোগ হয়েছে।", exp_saved: "খরচের পরিবর্তন সেভ হয়েছে।", exp_void: "খরচটা বাতিল হয়েছে, হিসাব থেকে উঠে গেছে।", exp_unlink: "খরচটা মেলা থেকে সরানো হয়েছে, এখন সাধারণ খরচ।", exp_attach: "বাছাই করা খরচগুলো এই মেলার খরচে যোগ হয়েছে।", reopened: "নতুন বছরের মেলা শুরু হয়েছে, আগের গুদাম আর কাস্টমারেই। এখন বই পাঠান।", saved: "সেভ হয়েছে", opened: "মেলা খোলা হয়েছে। এখন বই পাঠান।", sent: "তালিকার বই মেলায় পাঠানো হয়েছে, মেলার স্টকে যোগ হয়েছে।", list_cancel: "তালিকাটা বাতিল হয়েছে।", closed: "মেলা বন্ধ হয়েছে। নিচে পুরো হিসাব।" }[sp.ok ?? ""];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <Link href="/fairs" className="text-sm text-brand hover:underline">
            ← বইমেলা
          </Link>
          <h1 className="text-xl font-bold">🎪 {f.name}</h1>
          <p className="text-sm text-gray-600">
            {[f.place, `${day(f.start_date)}${f.end_date ? ` – ${day(f.end_date)}` : ""}`, fairDiscLabel(f), f.manager && `দায়িত্বে: ${f.manager}`, `বই যায়: ${f.home_name}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {open ? <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-semibold text-green-800">চলছে</span> : <span className="rounded-full bg-gray-200 px-3 py-1 text-sm font-semibold text-gray-700">বন্ধ · {day(f.closed_at)}</span>}
      </div>
      {ok && <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{ok}</p>}
      {sp.err === "exp" && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">এই কাজের অনুমতি নেই, অথবা মেলা বন্ধ হয়ে গেছে।</p>}
      {open && canExp && sp.exp && <FairExpenseForm fairId={f.id} customerId={f.customer_id} kind="expense" editId={sp.exp === "new" ? null : Number(sp.exp) || null} today={todayDhaka()} />}
      {open && canExp && sp.dep && f.customer_id && <FairExpenseForm fairId={f.id} customerId={f.customer_id} kind="receive" editId={sp.dep === "new" ? null : Number(sp.dep) || null} today={todayDhaka()} />}
      {open && user.isSuperadmin && (
        <FairAdmin
          today={todayDhaka()}
          sent={sent}
          fair={{ id: f.id, name: f.name, place: f.place ?? "", start: f.start_date, end: f.end_date ?? "", tier: f.price_tier ?? "", manager: f.manager ?? "", note: f.note ?? "" }}
        />
      )}

      {open ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat tone="#2563eb" label="মোট পাঠানো" value={`${n(sent)} কপি`} />
            <Stat tone="#d97706" label="এখন মেলায় (হিসাবে)" value={`${n(atFair)} কপি`} sub={`ছাড়ের পর দাম ${tk(valueAtFair)}`} />
            <Stat tone="#16a34a" label="বিক্রির টাকা জমা" value={tk(depTotal)} sub={`${n(deps.length)}টা এন্ট্রি`} />
            <Stat tone="#e11d48" label="মেলার খরচ" value={tk(expTotal)} sub={`${n(exps.length)}টা এন্ট্রি`} />
            <Stat tone="#7c3aed" label="শেষে গোনা হয়েছে" value={`${n(counted)} কপি`} sub={counted ? "ফেরত, সৌজন্য ও নষ্ট মিলে" : "এখনো গোনা শুরু হয়নি"} />
          </div>
          <div className="flex flex-wrap gap-2">
            {can && (
              <Link href={prevCount ? `/fairs/${f.id}/plan` : `/fairs/${f.id}/lists/new`} className="btn-primary">
                📋 বই পাঠানোর তালিকা{prevCount ? " (গতবারের থেকে)" : ""}
              </Link>
            )}
            {user.perms.has("vouchers.create") && (
              <>
                <Link href={`/fairs/${f.id}?exp=new`} scroll={false} className="btn-outline">
                  💳 খরচ লিখুন
                </Link>
                {f.customer_id && (
                  <Link href={`/fairs/${f.id}?dep=new`} scroll={false} className="btn-outline border-green-600 text-green-800">
                    💰 আজকের বিক্রির টাকা জমা
                  </Link>
                )}
              </>
            )}
            <Link href={`/fairs/${f.id}/count`} className="btn-outline">
              🔢 শেষে বাকি বই গুনুন
            </Link>
            {can && user.perms.has("sales.create") && (
              <Link href={`/fairs/${f.id}/close`} className="btn-outline border-green-600 text-green-800">
                ✅ মেলা বন্ধ ও হিসাব
              </Link>
            )}
          </div>
          <p className="text-sm text-gray-600">
            মেলা চলাকালে প্রতিদিনের খরচ আর জমা দেওয়া বিক্রির টাকা লিখবেন, আলাদা করে বিক্রির বিল করতে হবে না। শেষে অবিক্রিত বই গুনবেন, আর যা গোনা যাবে না সেটাই বিক্রি ধরা হবে। কাউকে উপহার দিলে গোনার সময় "সৌজন্য কপি" ঘরে, আর বই নষ্ট হলে "নষ্ট বই" ঘরে গুনবেন।
          </p>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat tone="#059669" label="বিক্রি" value={`${n(sold)} কপি`} sub={`মোট পাঠানো ${n(sent)} কপি`} />
            <Stat tone="#2563eb" label="বিক্রির টাকা" value={tk(f.received ?? 0)} sub={`গড় ছাড় ${pc(grossAll ? (100 * (grossAll - amtAll)) / grossAll : 0)}${f.expected !== null && grossAll ? ` (প্রাইস লিস্টে ছিল ${pc((100 * (grossAll - f.expected)) / grossAll)})` : ""}`} />
            <Stat tone="#e11d48" label="খরচ" value={tk(expTotal)} sub={`বিক্রিত বইয়ের কেনা দাম ${tk(cogs)}${giftCost ? `, সৌজন্য ${tk(giftCost)}` : ""}${dmgCost ? `, নষ্ট ${tk(dmgCost)}` : ""}`} />
            <Stat tone={profit >= 0 ? "#059669" : "#dc2626"} label={profit >= 0 ? "নিট লাভ" : "নিট ক্ষতি"} value={tk(Math.abs(profit))} sub="বিক্রি − বইয়ের কেনা দাম − খরচ − সৌজন্য ও নষ্ট কপি" />
          </div>
          {can && !newer && (
            <Reopen
              today={todayDhaka()}
              fair={(() => {
                const bump = (t: string) => t.replace(/([০-৯]{4}|\d{4})/, (y) => (/\d/.test(y) ? String(+y + 1) : String(+y.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c))) + 1).replace(/\d/g, (c) => "০১২৩৪৫৬৭৮৯"[+c])));
                const next = (d: string | null) => (d ? `${+d.slice(0, 4) + 1}${d.slice(4)}` : "");
                return {
                  id: f.id,
                  series: f.name.replace(/[\s\-–]*([০-৯]{4}|\d{4})\s*$/, "").trim(),
                  name: bump(f.name),
                  place: f.place ?? "",
                  start: next(f.start_date),
                  end: next(f.end_date),
                  tier: f.price_tier ?? "",
                  manager: f.manager ?? "",
                  note: "",
                };
              })()}
            />
          )}
          <div className="flex flex-wrap gap-3 text-sm">
            {f.sale_id && (
              <Link className="text-brand hover:underline" href={`/sales/${f.sale_id}`}>
                বিক্রির বিল {docNo("S", f.sale_id)}
              </Link>
            )}
            {f.return_transfer_id && (
              <Link className="text-brand hover:underline" href={`/transfers/${f.return_transfer_id}`}>
                ফেরত ট্রান্সফার #{f.return_transfer_id}
              </Link>
            )}
            {f.gift_adjust_id && (
              <Link className="text-brand hover:underline" href={`/inventory/adjustments/${f.gift_adjust_id}`}>
                সৌজন্য কপি (প্রচার খরচ) #{f.gift_adjust_id}
              </Link>
            )}
            {f.damage_adjust_id && (
              <Link className="text-brand hover:underline" href={`/inventory/adjustments/${f.damage_adjust_id}`}>
                নষ্ট বইয়ের সমন্বয় #{f.damage_adjust_id}
              </Link>
            )}
            {f.customer_id && (
              <Link className="text-brand hover:underline" href={`/reports/ledger?type=customer&id=${f.customer_id}&from=2000-01-01`}>
                মেলার কাস্টমার লেজার
              </Link>
            )}
          </div>
          <div className="card overflow-x-auto p-0">
            <h2 className="px-4 pt-3 font-semibold">কোন বই কত চলেছে</h2>
            <table className="data-table">
              <thead>
                <tr>
                  <th>বই</th>
                  <th className="text-right">পাঠানো</th>
                  <th className="text-right">ফেরত</th>
                  <th className="text-right">সৌজন্য</th>
                  <th className="text-right">নষ্ট</th>
                  <th className="text-right">বিক্রি</th>
                  <th className="text-right">বিক্রির টাকা</th>
                </tr>
              </thead>
              <tbody>
                {rep.map((r) => (
                  <tr key={r.item_id}>
                    <td>
                      {r.name}
                      {r.publisher && <span className="text-xs text-gray-500"> · {r.publisher}</span>}
                    </td>
                    <td className="text-right tabular-nums">{n(r.sent)}</td>
                    <td className="text-right tabular-nums">{r.back ? n(r.back) : "—"}</td>
                    <td className="text-right tabular-nums">{r.gift ? n(r.gift) : "—"}</td>
                    <td className="text-right tabular-nums">{r.damage ? n(r.damage) : "—"}</td>
                    <td className={`text-right font-semibold tabular-nums ${r.sold ? "" : "text-red-700"}`}>{r.sold ? n(r.sold) : "০ (চলেনি)"}</td>
                    <td className="text-right tabular-nums">{r.amt ? tk(r.amt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {(lists.length > 0 || (open && can)) && (
        <div id="lists" className="card scroll-mt-20 overflow-x-auto p-0">
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
            <h2 className="mr-auto font-semibold">📋 বই পাঠানোর তালিকা</h2>
            {open && can && (
              <Link href={`/fairs/${f.id}/lists/new`} className="btn-outline px-2 py-1 text-sm">
                + নতুন তালিকা
              </Link>
            )}
          </div>
          <p className="px-4 pt-1 text-xs text-gray-600">ধাপ: খসড়া বানান → গুদামে বই গুছিয়ে সংখ্যা মিলিয়ে চূড়ান্ত করুন → মেলায় পাঠান। পাঠানোর আগে স্টক থেকে কিছু কমে না।</p>
          <table className="data-table">
            <tbody>
              {lists.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">
                    <Link href={`/fairs/${f.id}/lists/${l.id}`} className="font-semibold text-brand hover:underline">
                      তালিকা #{l.id}
                    </Link>
                    <div className="text-xs text-gray-500">{l.created_by_name ?? ""}</div>
                  </td>
                  <td>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LIST_STATUS[l.status].cls}`}>{LIST_STATUS[l.status].label}</span>
                    {l.note && <div className="text-xs text-gray-600">{l.note}</div>}
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">
                    {n(l.lines.length)}টা বই · {n(listQty(l))} কপি
                  </td>
                  <td className="text-right">
                    <Link href={`/fairs/${f.id}/lists/${l.id}`} className="btn-outline px-2 py-1 text-sm">
                      {l.status === "draft" && open ? "✏️ যাচাই / চূড়ান্ত" : l.status === "final" && open ? "🚚 পাঠান" : "দেখুন"}
                    </Link>
                  </td>
                </tr>
              ))}
              {!lists.length && (
                <tr>
                  <td className="py-6 text-center text-gray-600">এখনো কোনো তালিকা নেই। &quot;+ নতুন তালিকা&quot; দিয়ে শুরু করুন।</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto p-0">
          <h2 className="px-4 pt-3 font-semibold">📦 বই আসা-যাওয়া</h2>
          <table className="data-table">
            <tbody>
              {trs.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap">{day(t.doc_date)}</td>
                  <td>
                    <Link href={`/transfers/${t.id}`} className="text-brand hover:underline">
                      {t.inbound ? "মেলায় পাঠানো" : "মেলা থেকে ফেরত"} #{t.id}
                    </Link>
                    {t.status === "pending" && <span className="ml-1 text-xs text-amber-700">(পথে)</span>}
                  </td>
                  <td className="text-right tabular-nums">{n(t.qty)} কপি</td>
                </tr>
              ))}
              {!trs.length && (
                <tr>
                  <td className="py-6 text-center text-gray-600">এখনো বই পাঠানো হয়নি</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {(open || deps.length > 0) && (
          <div id="dep" className="card scroll-mt-20 overflow-x-auto p-0">
            <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
              <h2 className="mr-auto font-semibold">💰 প্রতিদিনের বিক্রির টাকা জমা</h2>
              {open && canExp && f.customer_id && (
                <Link href={`/fairs/${f.id}?dep=new`} scroll={false} className="btn-outline px-2 py-1 text-sm">
                  + জমা লিখুন
                </Link>
              )}
            </div>
            <table className="data-table">
              <tbody>
                {deps.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{day(e.doc_date)}</td>
                    <td>
                      <Link href={`/vouchers/${e.id}`} className="text-brand hover:underline">
                        {e.paid_from ?? "জমা"}
                      </Link>
                      {Number(e.bills) > 0 && (
                        <Link href={`/vouchers/${e.id}#bills`} title="ছবি দেখুন" className="ml-1">
                          🧾
                        </Link>
                      )}
                      {e.note && <div className="text-xs text-gray-600">{e.note}</div>}
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">{tk(e.amount)}</td>
                    {open && (canExp || canVoid) && (
                      <td className="whitespace-nowrap text-right text-sm">
                        {canExp && (
                          <Link href={`/fairs/${f.id}?dep=${e.id}`} scroll={false} title="এডিট" aria-label="✏️ এডিট" className="rounded px-1.5 py-0.5 hover:bg-gray-100">
                            ✏️
                          </Link>
                        )}
                        {canVoid && (
                          <form action={voidFairExpense} className="inline">
                            <input type="hidden" name="fairId" value={f.id} />
                            <input type="hidden" name="voucherId" value={e.id} />
                            <ConfirmButton message={`${day(e.doc_date)}-এর জমা ${tk(e.amount)} বাতিল করবেন? হিসাব থেকে উঠে যাবে।`} className="rounded px-1.5 py-0.5 hover:bg-red-50" title="মুছুন (বাতিল)" label="🗑 মুছুন">
                              🗑
                            </ConfirmButton>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {deps.length > 0 && (
                  <tr className="font-semibold">
                    <td colSpan={2}>মোট জমা</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{tk(depTotal)}</td>
                    {open && (canExp || canVoid) && <td />}
                  </tr>
                )}
                {!deps.length && (
                  <tr>
                    <td className="py-6 text-center text-gray-600">এখনো কোনো টাকা জমা লেখা হয়নি। মেলা থেকে প্রতিদিন টাকা জমা দিলে এখানে লিখুন।</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div id="exp" className="card scroll-mt-20 overflow-x-auto p-0">
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
            <h2 className="mr-auto font-semibold">💳 মেলার খরচ</h2>
            {open && canExp && (
              <>
                <Link href={`/fairs/${f.id}?exp=new`} scroll={false} className="btn-outline px-2 py-1 text-sm">
                  + খরচ লিখুন
                </Link>
                <Link href={sp.attach ? `/fairs/${f.id}#exp` : `/fairs/${f.id}?attach=1#exp`} className="btn-outline px-2 py-1 text-sm">
                  {sp.attach ? "✕ বন্ধ" : "↪ সাধারণ খরচ থেকে আনুন"}
                </Link>
              </>
            )}
          </div>
          {sp.attach && open && canExp && (
            <form action={attachFairExpenses} className="m-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <input type="hidden" name="fairId" value={f.id} />
              <p className="mb-2 text-sm text-amber-900">ভুল করে সাধারণ খরচে লেখা মেলার খরচ টিক দিয়ে এই মেলায় আনুন। মেলা শুরুর ৬০ দিন আগে থেকে যেসব খরচ কোনো মেলায় জোড়া নেই, সেগুলো দেখানো হচ্ছে।</p>
              <div className="max-h-72 overflow-y-auto rounded border border-amber-100 bg-white">
                {loose.map((e) => (
                  <label key={e.id} className="flex cursor-pointer items-start gap-2 border-b border-gray-100 px-3 py-2 text-sm last:border-0 hover:bg-gray-50">
                    <input type="checkbox" name="voucherId" value={e.id} className="mt-1" />
                    <span className="w-24 shrink-0 whitespace-nowrap text-gray-600">{day(e.doc_date)}</span>
                    <span className="mr-auto">
                      {e.head ?? "খরচ"} <span className="text-xs text-gray-500">{docNo("EX", e.id)}</span>
                      {e.note && <span className="block text-xs text-gray-600">{e.note}</span>}
                    </span>
                    <span className="tabular-nums">{tk(e.amount)}</span>
                  </label>
                ))}
                {!loose.length && <p className="px-3 py-4 text-center text-sm text-gray-600">আনার মতো কোনো সাধারণ খরচ নেই।</p>}
              </div>
              {loose.length > 0 && (
                <div className="mt-2 flex justify-end">
                  <button className="btn-primary">টিক দেওয়াগুলো এই মেলায় আনুন</button>
                </div>
              )}
            </form>
          )}
          <table className="data-table">
            <tbody>
              {exps.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{day(e.doc_date)}</td>
                  <td>
                    <Link href={`/vouchers/${e.id}`} className="text-brand hover:underline">
                      {e.head ?? "খরচ"}
                    </Link>
                    {Number(e.bills) > 0 && (
                      <Link href={`/vouchers/${e.id}#bills`} title="বিলের ছবি দেখুন" className="ml-1">
                        🧾
                      </Link>
                    )}
                    <div className="text-xs text-gray-600">{[e.paid_from && `দেওয়া: ${e.paid_from}`, e.note].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums">{tk(e.amount)}</td>
                  {open && (canExp || canVoid) && (
                    <td className="whitespace-nowrap text-right text-sm">
                      {canExp && (
                        <Link href={`/fairs/${f.id}?exp=${e.id}`} scroll={false} title="এডিট" aria-label="✏️ এডিট" className="rounded px-1.5 py-0.5 hover:bg-gray-100">
                          ✏️
                        </Link>
                      )}
                      {canVoid && (
                        <form action={voidFairExpense} className="inline">
                          <input type="hidden" name="fairId" value={f.id} />
                          <input type="hidden" name="voucherId" value={e.id} />
                          <ConfirmButton message={`${e.head ?? "খরচ"} ${tk(e.amount)} বাতিল করবেন? হিসাব থেকে উঠে যাবে।`} className="rounded px-1.5 py-0.5 hover:bg-red-50" title="মুছুন (বাতিল)" label="🗑 মুছুন">
                            🗑
                          </ConfirmButton>
                        </form>
                      )}
                      {canExp && (
                        <form action={unlinkFairExpense} className="inline">
                          <input type="hidden" name="fairId" value={f.id} />
                          <input type="hidden" name="voucherId" value={e.id} />
                          <ConfirmButton message="খরচটা মেলা থেকে সরিয়ে সাধারণ খরচ করবেন? হিসাবে খরচ থেকেই যাবে, শুধু এই মেলার খরচে ধরা হবে না।" className="rounded px-1.5 py-0.5 hover:bg-gray-100" title="মেলা থেকে সরান (সাধারণ খরচ হবে)" label="↩ মেলা থেকে সরান">
                            ↩
                          </ConfirmButton>
                        </form>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!exps.length && (
                <tr>
                  <td className="py-6 text-center text-gray-600">এখনো কোনো খরচ লেখা হয়নি</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
