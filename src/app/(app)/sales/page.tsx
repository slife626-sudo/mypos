import { DocList, type DocListSP } from "@/components/DocList";

export const metadata = { title: "Sales" };

export default function SalesList({ searchParams }: { searchParams: Promise<DocListSP> }) {
  return <DocList kind="sale" searchParams={searchParams} />;
}
