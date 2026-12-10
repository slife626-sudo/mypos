import type { Metadata } from "next";
import { getSite, shopBase } from "@/lib/shop";
import { CartView } from "../_c/CartView";
import { Crumb } from "../_c/Header";

export const metadata: Metadata = { title: "কার্ট", robots: { index: false } };

export default async function CartPage() {
  const [base, site] = await Promise.all([shopBase(), getSite()]);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["কার্ট", null]]} />
      <CartView base={base} note={[site.freeShipNote, site.hotline && `ফোনে অর্ডার: ${site.hotline}`].filter(Boolean).join(" · ")} />
    </>
  );
}
