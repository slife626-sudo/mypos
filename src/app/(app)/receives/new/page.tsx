import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Receives" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="receive" searchParams={searchParams} />;
}
