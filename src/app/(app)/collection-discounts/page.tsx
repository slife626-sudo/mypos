import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Collection discounts" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="cdiscount" searchParams={searchParams} />;
}
