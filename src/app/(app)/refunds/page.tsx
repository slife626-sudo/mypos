import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Refunds" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="refund" searchParams={searchParams} />;
}
