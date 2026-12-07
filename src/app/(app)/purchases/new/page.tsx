import { requirePerm } from "@/lib/auth";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor } from "@/components/DocEditor";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createPurchase } from "../actions";

export const metadata = { title: "New purchase" };

export default async function NewPurchase() {
  const user = await requirePerm("purchases.create");
  const { lang } = await getT();
  const [warehouses, parties] = await Promise.all([allowedWarehouses(user), partyOptionsWithBalance("supplier")]);
  if (!warehouses.length) return <NoWarehouse lang={lang} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{lang === "bn" ? "নতুন ক্রয়" : "New purchase"}</h1>
      <DocEditor
        mode="purchase"
        lang={lang}
        action={createPurchase}
        warehouses={warehouses}
        parties={parties}
        initial={{ docDate: todayDhaka(), warehouseId: warehouses[0].id, lines: [] }}
      />
    </div>
  );
}
