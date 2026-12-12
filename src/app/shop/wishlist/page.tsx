import type { Metadata } from "next";
import { shopBase } from "@/lib/shop";
import { Crumb } from "../_c/Header";
import { WishView } from "../_c/WishView";

export const metadata: Metadata = { title: "উইশলিস্ট", robots: { index: false } };

export default async function WishlistPage() {
  const base = await shopBase();
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["উইশলিস্ট", null]]} />
      <WishView base={base} />
    </>
  );
}
