import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { DocReport, type ReportSP } from "../DocReport";

export const metadata = { title: "Purchase report" };

/** ক্রয় রিপোর্ট — আইটেম/সাপ্লায়ার/প্রকাশনী/দিন/ইনভয়েস ধরে; বই-সাপ্লায়ার-প্রকাশনী ফিল্টার */
export default async function PurchaseReport({ searchParams }: { searchParams: Promise<ReportSP> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const sp = await searchParams;
  if (sp.mode === "supplier") sp.mode = "party";
  return <DocReport kind="purchase" sp={sp} lang={lang} />;
}
