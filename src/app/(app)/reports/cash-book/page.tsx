import { redirect } from "next/navigation";

// ক্যাশ বুক এখন ক্যাশ ফ্লো স্টেটমেন্ট; একটি হিসাবের প্রতিটা লেনদেন দেখতে লেজার
export default async function CashBook({ searchParams }: { searchParams: Promise<{ account?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const p = new URLSearchParams();
  if (sp.from) p.set("from", sp.from);
  if (sp.to) p.set("to", sp.to);
  if (sp.account) {
    p.set("type", "account");
    p.set("id", sp.account);
    redirect(`/reports/ledger?${p}`);
  }
  redirect(`/reports/cash-flow?${p}`);
}
