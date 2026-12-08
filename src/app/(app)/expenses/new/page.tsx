import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Expenses" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="expense" searchParams={searchParams} />;
}
