import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Payments" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="payment" searchParams={searchParams} />;
}
