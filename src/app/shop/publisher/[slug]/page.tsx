import type { Metadata } from "next";
import { personProfile } from "@/lib/web-home";
import { shopBase } from "@/lib/shop";
import { PersonPage } from "../../_c/Person";
import type { SP } from "../../_c/Listing";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await personProfile("publishers", decodeURIComponent((await params).slug));
  return p ? { title: `${p.name} – প্রকাশনী`, openGraph: { images: p.image ? [p.image] : undefined } } : {};
}

export default async function Page({ params, searchParams }: P) {
  const [{ slug }, sp, base] = await Promise.all([params, searchParams, shopBase()]);
  return <PersonPage kind="publishers" slug={slug} sp={sp} base={base} />;
}
