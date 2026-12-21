import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor } from "@/components/DocEditor";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createAdjustment } from "../../actions";

export const metadata = { title: "New stock adjustment" };

export default async function NewAdjustment() {
  const user = await requirePerm("inventory.adjust");
  const { lang } = await getT();
  const warehouses = await allowedWarehouses(user, { noFair: true });
  if (!warehouses.length) return <NoWarehouse lang={lang} />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{lang === "bn" ? "নতুন স্টক সমন্বয় / ওপেনিং স্টক" : "New stock adjustment / opening stock"}</h1>
      <DocEditor
        mode="adjust"
        lang={lang}
        action={createAdjustment}
        warehouses={warehouses}
        initial={{ docDate: todayDhaka(), warehouseId: warehouses[0].id, lines: [] }}
      />
    </div>
  );
}
