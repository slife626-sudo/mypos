import { requirePerm } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { DocReport, type ReportSP } from "../DocReport";

export const metadata = { title: "Sales report" };

/** বিক্রয় রিপোর্ট — আইটেম/কাস্টমার/প্রকাশনী/দিন/ইনভয়েস ধরে; বই-কাস্টমার-প্রকাশনী ফিল্টার */
export default async function SalesReport({ searchParams }: { searchParams: Promise<ReportSP> }) {
  await requirePerm("reports.view");
  const { lang } = await getT();
  const sp = await searchParams;
  if (sp.mode === "customer") sp.mode = "party";
  return <DocReport kind="sale" sp={sp} lang={lang} />;
}
