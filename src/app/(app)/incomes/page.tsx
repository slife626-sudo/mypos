import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Incomes" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="income" searchParams={searchParams} />;
}
