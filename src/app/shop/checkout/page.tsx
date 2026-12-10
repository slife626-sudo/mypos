import type { Metadata } from "next";
import { getSite, shopBase } from "@/lib/shop";
import { Checkout } from "../_c/Checkout";
import { Crumb } from "../_c/Header";

export const metadata: Metadata = { title: "অর্ডার করুন", robots: { index: false } };

export default async function CheckoutPage() {
  const [base, site] = await Promise.all([shopBase(), getSite()]);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["কার্ট", "/cart"], ["অর্ডার", null]]} />
      <Checkout
        base={base}
        cfg={{ zones: site.shipZones, freeOver: site.freeShipOver, bkash: site.bkash, hotline: site.hotline, orderNote: site.orderNote, shipNote: site.freeShipNote }}
      />
    </>
  );
}
