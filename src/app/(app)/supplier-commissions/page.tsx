import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Supplier commissions" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="commission" searchParams={searchParams} />;
}
