import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, customers, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { createJournal } from "../actions";
import { JournalEditor } from "../JournalEditor";

export const metadata = { title: "New journal" };

export default async function NewJournal({ searchParams }: { searchParams: Promise<{ preset?: string }> }) {
  await requirePerm("journals.manage");
  const { lang } = await getT();
  const bn = lang === "bn";
  const { preset } = await searchParams;
  const [accts, cus, sup] = await Promise.all([
    db.select().from(accounts).where(eq(accounts.active, true)).orderBy(asc(accounts.code)),
    db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.active, true)).orderBy(asc(suppliers.name)),
  ]);
  const opts = accts.map((a) => ({
    id: a.id,
    label: `${a.code} — ${bn && a.nameBn ? a.nameBn : a.name}`,
    party: a.sysKey === "ar" ? ("customer" as const) : a.sysKey === "ap" ? ("supplier" as const) : null,
  }));

  // শুরুর ব্যালান্স: প্রতিটা নগদ/ব্যাংক হিসাবের একটা লাইন + শেষে "প্রারম্ভিক ব্যালান্স" (মেলানোর জন্য)
  const opening = preset === "opening";
  const openingAcct = accts.find((a) => a.sysKey === "opening");
  const rows = opening
    ? [
        ...accts.filter((a) => a.isCash).map((a) => ({ accountId: String(a.id), partyId: "", debit: "", credit: "", note: "" })),
        { accountId: String(openingAcct?.id ?? ""), partyId: "", debit: "", credit: "", note: "" },
      ]
    : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link href="/journals/new" className={opening ? "btn-outline" : "btn-primary"}>{bn ? "সাধারণ জার্নাল" : "General journal"}</Link>
        <Link href="/journals/new?preset=opening" className={opening ? "btn-primary" : "btn-outline"}>{bn ? "ক্যাশ/ব্যাংকের শুরুর ব্যালান্স" : "Opening cash & bank balances"}</Link>
      </div>
      <h1 className="text-xl font-bold">{opening ? (bn ? "ক্যাশ/ব্যাংকের শুরুর ব্যালান্স" : "Opening balances") : bn ? "নতুন জার্নাল" : "New journal"}</h1>
      {opening && (
        <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
          {bn
            ? "প্রতিটা নগদ/ব্যাংক হিসাবে শুরুর দিনে কত টাকা ছিল তা ডেবিট ঘরে লিখুন। তারপর শেষ লাইনের (প্রারম্ভিক ব্যালান্স) \"⇄ মেলাও\" চাপুন — মোট টাকাটা নিজে থেকে বসে যাবে। যেগুলোতে টাকা নেই সেগুলো ফাঁকা রাখলেই হবে, অথবা ✕ দিয়ে সরিয়ে দিন।"
            : "Enter each cash/bank balance as a debit, then press “Balance” on the last line (Opening balance equity)."}
        </p>
      )}
      <JournalEditor
        key={preset ?? "general"}
        action={createJournal}
        lang={lang}
        today={todayDhaka()}
        accounts={opts}
        customers={cus}
        suppliers={sup}
        initialRows={rows}
        initialMemo={opening ? (bn ? "শুরুর ব্যালান্স" : "Opening balances") : ""}
      />
    </div>
  );
}
