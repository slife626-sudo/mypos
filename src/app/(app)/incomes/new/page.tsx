import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Incomes" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="income" searchParams={searchParams} />;
}
