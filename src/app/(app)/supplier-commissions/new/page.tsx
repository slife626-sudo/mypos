import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Supplier commission" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="commission" searchParams={searchParams} />;
}
