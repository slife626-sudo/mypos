import { requirePerm } from "@/lib/auth";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor } from "@/components/DocEditor";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createSale } from "../actions";

export const metadata = { title: "New sale" };

export default async function NewSale() {
  const user = await requirePerm("sales.create");
  const { lang } = await getT();
  const [warehouses, parties] = await Promise.all([allowedWarehouses(user), partyOptionsWithBalance("customer")]);
  if (!warehouses.length) return <NoWarehouse lang={lang} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{lang === "bn" ? "নতুন বিক্রয়" : "New sale"}</h1>
      <DocEditor
        mode="sale"
        lang={lang}
        action={createSale}
        warehouses={warehouses}
        parties={parties}
        initial={{ docDate: todayDhaka(), warehouseId: warehouses[0].id, lines: [] }}
      />
    </div>
  );
}
