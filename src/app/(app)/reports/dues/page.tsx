import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { fmtDate, isDate, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { partyStatement } from "@/lib/reports";
import { PrintButton } from "@/components/PrintButton";
import { DuesTable } from "./DuesTable";

export const metadata = { title: "Dues" };

const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** কাস্টমারের বাকি / সাপ্লায়ারের দেনা — পূর্বের জের, নতুন বাকি, জমা, ব্যালান্স */
export default async function Dues({ searchParams }: { searchParams: Promise<{ type?: string; from?: string; to?: string; upto?: string; all?: string }> }) {
  const user = await requirePerm("reports.view");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const kind = sp.type === "supplier" ? "supplier" : "customer";
  const cust = kind === "customer";
  const today = todayDhaka();
  const to = isDate(sp.to) ? sp.to : isDate(sp.upto) ? sp.upto : today;
  const from = isDate(sp.from) && sp.from <= to ? sp.from : to.slice(0, 8) + "01";
  const onlyDue = sp.all !== "1";

  const all = await partyStatement(kind, from, to);
  const rows = (onlyDue ? all.filter((r) => Math.round(r.balance * 100) !== 0) : all).sort((a, b) => b.balance - a.balance);
  const old = addDays(to, -30);
  const owing = rows.filter((r) => r.balance > 0.004);
  const total = owing.reduce((a, r) => a + r.balance, 0);
  const oldTotal = owing.filter((r) => r.lastDate < old).reduce((a, r) => a + r.balance, 0);
  const sumAdded = all.reduce((a, r) => a + r.added, 0);
  const sumPaid = all.reduce((a, r) => a + r.paid, 0);

  const BN = "০১২৩৪৫৬৭৮৯";
  const dig = (s: string) => (bn ? s.replace(/\d/g, (d) => BN[Number(d)]) : s);
  const tk = (v: number) => "৳ " + dig(v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const qs = (o: Record<string, string>) => "/reports/dues?" + new URLSearchParams({ type: kind, from, to, ...(onlyDue ? {} : { all: "1" }), ...o });
  const seg = "rounded-lg border px-3 py-[.45rem] text-sm";
  const card = "rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-gray-200";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-bold">{cust ? (bn ? "কাস্টমারের বাকির তালিকা" : "Customer dues (receivable)") : bn ? "সাপ্লায়ারের দেনার তালিকা" : "Supplier dues (payable)"}</h1>
          <p className="text-sm text-gray-500">
            {fmtDate(from, lang)} — {fmtDate(to, lang)}
          </p>
        </div>
        <div className="no-print ml-auto">
          <PrintButton label={bn ? "প্রিন্ট" : "Print"} />
        </div>
      </div>

      <p className="no-print text-sm"><Link href="/collect" className="text-brand hover:underline">{lang === "bn" ? "আজ কাকে ফোন করবেন, বাকির বয়স, অগ্রিম ও ঋণ একসাথে দেখুন" : "See who to call today, ageing, advances and loans"}</Link></p>
      <form action="/reports/dues" className="no-print card flex flex-wrap items-end gap-3 py-3">
        <input type="hidden" name="type" value={kind} />
        <div>
          <label className="label">{bn ? "ধরন" : "Type"}</label>
          <div className="flex gap-1">
            <Link href={qs({ type: "customer" })} className={`${seg} ${cust ? "border-brand bg-brand font-semibold text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}>
              {bn ? "কাস্টমার (পাওনা)" : "Customers (receivable)"}
            </Link>
            <Link href={qs({ type: "supplier" })} className={`${seg} ${!cust ? "border-brand bg-brand font-semibold text-white" : "border-gray-300 bg-white hover:bg-gray-50"}`}>
              {bn ? "সাপ্লায়ার (দেনা)" : "Suppliers (payable)"}
            </Link>
          </div>
        </div>
        <div>
          <label className="label">{bn ? "থেকে" : "From"}</label>
          <input type="date" name="from" defaultValue={from} className="input" />
        </div>
        <div>
          <label className="label">{bn ? "পর্যন্ত" : "To"}</label>
          <input type="date" name="to" defaultValue={to} className="input" />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
          <input type="checkbox" name="all" value="1" defaultChecked={!onlyDue} />
          {bn ? "ব্যালান্স শূন্য হলেও দেখাও" : "Include settled"}
        </label>
        <button className="btn-primary">{bn ? "দেখুন" : "Show"}</button>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={card}>
          <div className="text-xs text-gray-500">{cust ? (bn ? "মোট পাওনা" : "Total receivable") : bn ? "মোট দেনা" : "Total payable"}</div>
          <div className="text-xl font-bold text-red-600 tabular-nums">{tk(total)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-gray-500">{cust ? (bn ? "কতজনের কাছে" : "Customers owing") : bn ? "কতজনকে দিতে হবে" : "Suppliers to pay"}</div>
          <div className="text-xl font-bold tabular-nums">{dig(String(owing.length))} {bn ? "জন" : ""}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-gray-500">{bn ? "৩০ দিনের বেশি লেনদেন নেই" : "No activity for 30+ days"}</div>
          <div className="text-xl font-bold text-red-600 tabular-nums">{tk(oldTotal)}</div>
        </div>
        <div className={card}>
          <div className="text-xs text-gray-500">{cust ? (bn ? "এই সময়ে নতুন বাকি / জমা" : "New dues / collected") : bn ? "এই সময়ে নতুন দেনা / পরিশোধ" : "New payable / paid"}</div>
          <div className="text-base font-bold tabular-nums">
            {tk(sumAdded)} <span className="font-normal text-gray-400">/</span> <span className="text-green-700">{tk(sumPaid)}</span>
          </div>
        </div>
      </div>

      <DuesTable
        rows={rows.map((r) => ({ ...r, old: r.balance > 0.004 && r.lastDate < old }))}
        kind={kind}
        lang={lang}
        from={from}
        to={to}
        canCollect={user.perms.has("vouchers.create")}
      />
      <p className="text-xs text-gray-500">
        {bn
          ? "পূর্বের জের = শুরুর তারিখের আগের ব্যালান্স। বন্ধনীর (সবুজ) টাকা মানে উল্টো হিসাব, যেমন কাস্টমার আগাম দিয়ে রেখেছে। \"পুরনো\" = ৩০ দিনের বেশি কোনো লেনদেন নেই।"
          : "Previous = balance before the start date. Bracketed (green) amounts are advances. \"Old\" = no activity for 30+ days."}
      </p>
    </div>
  );
}
