import Link from "next/link";
import { shopBase } from "@/lib/shop";

export default async function ShopNotFound() {
  const base = await shopBase();
  return (
    <div className="sc empty" style={{ padding: "70px 16px" }}>
      <i className="bi bi-journal-x" style={{ fontSize: 46, color: "var(--pr)" }} />
      <h1 style={{ fontSize: 22, margin: "10px 0" }}>পাতাটা পাওয়া যায়নি</h1>
      <p>বইটা হয়তো সরিয়ে নেওয়া হয়েছে, বা লিংকটা ভুল।</p>
      <p style={{ marginTop: 14 }}>
        <Link className="more" href={base || "/"}>
          হোমে যান
        </Link>{" "}
        <Link className="more" href={`${base}/search`}>
          বই খুঁজুন
        </Link>
      </p>
    </div>
  );
}
