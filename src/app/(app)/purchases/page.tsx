import { CostAlert } from "@/components/CostAlert";
import { DocList, type DocListSP } from "@/components/DocList";

export const metadata = { title: "Purchases" };

export default function PurchaseList({ searchParams }: { searchParams: Promise<DocListSP> }) {
  return (
    <>
      <CostAlert />
      <DocList kind="purchase" searchParams={searchParams} />
    </>
  );
}
