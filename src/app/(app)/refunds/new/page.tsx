import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Refunds" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="refund" searchParams={searchParams} />;
}
