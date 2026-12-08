import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Cash transfers" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="transfer" searchParams={searchParams} />;
}
