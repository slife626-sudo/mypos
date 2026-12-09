import type { Metadata } from "next";
import { popularPeople } from "@/lib/web-home";
import { shopBase } from "@/lib/shop";
import { PeopleIndex } from "../_c/Person";

export const metadata: Metadata = { title: "প্রকাশনীসমূহ" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [sp, base, list] = await Promise.all([searchParams, shopBase(), popularPeople("publishers", 3000)]);
  return <PeopleIndex kind="publishers" list={list} base={base} q={String(sp.q ?? "").slice(0, 60)} />;
}
