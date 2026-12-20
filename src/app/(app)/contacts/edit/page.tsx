import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customers, suppliers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { emptyContact } from "@/lib/contact-types";
import { getT } from "@/lib/i18n";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteResource } from "../../m/[resource]/actions";
import { ContactPage } from "../ContactPage";

export const metadata = { title: "Edit customer / supplier" };

export default async function EditContact({ searchParams }: { searchParams: Promise<{ c?: string; s?: string }> }) {
  const user = await requireUser();
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  let cId = Number(sp.c) || null;
  let sId = Number(sp.s) || null;

  const [c] = cId ? await db.select().from(customers).where(eq(customers.id, cId)) : sId ? await db.select().from(customers).where(eq(customers.supplierId, sId)) : [];
  if (c) {
    cId = c.id;
    sId = sId ?? c.supplierId;
  }
  const [s] = sId ? await db.select().from(suppliers).where(eq(suppliers.id, sId)) : [];
  if (!c && !s) notFound();
  const need = [c && "customers.edit", s && "suppliers.edit"].filter(Boolean) as string[];
  if (!need.every((p) => user.perms.has(p))) return <p className="card text-sm text-red-700">{bn ? "এডিট করার অনুমতি নেই" : "Not allowed"}</p>;

  const base = c ?? s!;
  const initial = emptyContact({
    customerId: c?.id ?? null,
    supplierId: s?.id ?? null,
    name: base.name,
    phone: base.phone ?? "",
    email: base.email ?? "",
    address: base.address ?? "",
    code: base.code ?? "",
    active: base.active,
    isCustomer: Boolean(c),
    isSupplier: Boolean(s),
    priceTier: c?.priceTier ?? "",
    custOpening: c ? String(Number(c.openingBalance)) : "0",
    creditLimit: c ? String(Number(c.creditLimit)) : "0",
    suppOpening: s ? String(Number(s.openingBalance)) : "0",
  });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{base.name}</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {c && (
            <Link href={`/reports/ledger?type=customer&id=${c.id}`} className="btn-outline">{bn ? "কাস্টমার লেজার" : "Customer ledger"}</Link>
          )}
          {s && (
            <Link href={`/reports/ledger?type=supplier&id=${s.id}`} className="btn-outline">{bn ? "সাপ্লায়ার লেজার" : "Supplier ledger"}</Link>
          )}
          {c && (
            <form action={deleteResource.bind(null, "customers", c.id)}>
              <ConfirmButton message={bn ? "কাস্টমার মুছবেন? লেনদেন থাকলে মোছা যাবে না।" : "Delete this customer?"}>{bn ? "কাস্টমার মুছুন" : "Delete customer"}</ConfirmButton>
            </form>
          )}
          {s && (
            <form action={deleteResource.bind(null, "suppliers", s.id)}>
              <ConfirmButton message={bn ? "সাপ্লায়ার মুছবেন? লেনদেন থাকলে মোছা যাবে না।" : "Delete this supplier?"}>{bn ? "সাপ্লায়ার মুছুন" : "Delete supplier"}</ConfirmButton>
            </form>
          )}
        </div>
      </div>
      <ContactPage initial={initial} lang={lang} />
    </div>
  );
}
