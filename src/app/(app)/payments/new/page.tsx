import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Payments" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="payment" searchParams={searchParams} />;
}
