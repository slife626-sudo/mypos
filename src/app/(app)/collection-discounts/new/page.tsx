import { SectionNew } from "../../vouchers/SectionNew";

export const metadata = { title: "New — Collection discount" };

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <SectionNew secKey="cdiscount" searchParams={searchParams} />;
}
