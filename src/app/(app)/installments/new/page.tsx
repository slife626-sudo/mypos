import { requirePerm } from "@/lib/auth";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { createPlan } from "../actions";
import { PlanForm } from "../PlanForm";

export const metadata = { title: "New installment plan" };

export default async function NewPlan() {
  await requirePerm("installments.manage");
  const { lang } = await getT();
  const customers = await partyOptionsWithBalance("customer");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{lang === "bn" ? "নতুন কিস্তির প্ল্যান" : "New installment plan"}</h1>
      <PlanForm action={createPlan} lang={lang} today={todayDhaka()} customers={customers} />
    </div>
  );
}
