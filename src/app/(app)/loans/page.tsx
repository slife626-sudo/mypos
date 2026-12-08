import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Loans" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="loan" searchParams={searchParams} />;
}
