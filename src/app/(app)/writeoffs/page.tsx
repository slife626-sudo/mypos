import { SectionList } from "../vouchers/SectionList";

export const metadata = { title: "Write-offs" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionList secKey="writeoff" searchParams={searchParams} />;
}
