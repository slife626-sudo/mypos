import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Receives" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="receive" searchParams={searchParams} />;
}
