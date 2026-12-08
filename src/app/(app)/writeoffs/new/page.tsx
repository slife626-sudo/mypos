import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Write-offs" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="writeoff" searchParams={searchParams} />;
}
