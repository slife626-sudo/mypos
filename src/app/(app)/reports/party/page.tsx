import { redirect } from "next/navigation";

// কাস্টমার/সাপ্লায়ার লেজার এখন মূল লেজারের ভেতরে
export default async function PartyLedger({ searchParams }: { searchParams: Promise<{ type?: string; id?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const p = new URLSearchParams({ type: sp.type === "supplier" ? "supplier" : "customer" });
  if (sp.id) p.set("id", sp.id);
  if (sp.from) p.set("from", sp.from);
  if (sp.to) p.set("to", sp.to);
  redirect(`/reports/ledger?${p}`);
}
