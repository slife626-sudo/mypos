import type { Metadata } from "next";
import { popularPeople } from "@/lib/web-home";
import { shopBase } from "@/lib/shop";
import { PeopleIndex } from "../_c/Person";

export const metadata: Metadata = { title: "লেখকসমূহ" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [sp, base, list] = await Promise.all([searchParams, shopBase(), popularPeople("authors", 3000)]);
  return <PeopleIndex kind="authors" list={list} base={base} q={String(sp.q ?? "").slice(0, 60)} />;
}
