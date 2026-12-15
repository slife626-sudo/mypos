import { requirePerm } from "@/lib/auth";
import { lpFonts } from "../shop/_lp/fonts";
import "../shop/shop.css";
import "../shop/_lp/lp.css";
import "./frame.css";
import { Frame } from "./Frame";

export const metadata = { title: "Landing canvas", robots: { index: false, follow: false } };

/** বিল্ডারের ক্যানভাস — iframe-এ খোলে, তাই ওয়েবসাইটের CSS আর মোবাইলের মাপ হুবহু আসল পেইজের মতো */
export default async function LpFrame() {
  await requirePerm("item-categories.view");
  return (
    <div className={`shop ${lpFonts}`} style={{ "--font-shop": "var(--lf-serif)" } as React.CSSProperties}>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" precedence="default" />
      <Frame />
    </div>
  );
}
