import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Expenses" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="expense" searchParams={searchParams} />;
}
