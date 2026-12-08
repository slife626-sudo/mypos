import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Cash transfers" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="transfer" searchParams={searchParams} />;
}
