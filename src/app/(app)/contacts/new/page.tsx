import { requireUser } from "@/lib/auth";
import { emptyContact } from "@/lib/contact-types";
import { getT } from "@/lib/i18n";
import { ContactPage } from "../ContactPage";

export const metadata = { title: "New customer / supplier" };

export default async function NewContact({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const user = await requireUser();
  const { lang } = await getT();
  const sp = await searchParams;
  const canC = user.perms.has("customers.create");
  const canS = user.perms.has("suppliers.create");
  const bn = lang === "bn";
  if (!canC && !canS) return <p className="card text-sm text-red-700">{bn ? "যোগ করার অনুমতি নেই" : "Not allowed"}</p>;
  const supp = sp.type === "supplier" ? canS : !canC;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{bn ? "নতুন কাস্টমার / সাপ্লায়ার" : "New customer / supplier"}</h1>
      <ContactPage initial={emptyContact({ isCustomer: !supp, isSupplier: supp })} lang={lang} />
    </div>
  );
}
