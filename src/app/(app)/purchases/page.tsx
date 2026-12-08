import { DocList, type DocListSP } from "@/components/DocList";

export const metadata = { title: "Purchases" };

export default function PurchaseList({ searchParams }: { searchParams: Promise<DocListSP> }) {
  return <DocList kind="purchase" searchParams={searchParams} />;
}
