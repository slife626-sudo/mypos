import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createTransfer } from "../../inventory/actions";
import { TransferEditor } from "../TransferEditor";

export const metadata = { title: "New transfer" };

export default async function NewTransfer() {
  const user = await requirePerm("transfers.manage");
  const { lang } = await getT();
  const warehouses = await allowedWarehouses(user);
  if (warehouses.length < 2) {
    if (!warehouses.length) return <NoWarehouse lang={lang} />;
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        {lang === "bn"
          ? "ট্রান্সফারের জন্য আপনাকে অন্তত দুটো ওয়্যারহাউস অ্যাসাইন করা থাকতে হবে।"
          : "You need at least two assigned warehouses to make a transfer."}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{lang === "bn" ? "নতুন ওয়্যারহাউস ট্রান্সফার" : "New warehouse transfer"}</h1>
          <p className="text-sm text-gray-500">
            {lang === "bn"
              ? "এক ওয়্যারহাউস থেকে আরেক ওয়্যারহাউসে বই পাঠান — স্টক সাথে সাথে আপডেট হবে"
              : "Move stock between warehouses — stock updates instantly"}
          </p>
        </div>
      </div>
      <TransferEditor lang={lang} warehouses={warehouses.map((w) => ({ id: w.id, name: w.name }))} today={todayDhaka()} action={createTransfer} />
    </div>
  );
}
