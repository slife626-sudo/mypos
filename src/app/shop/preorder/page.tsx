import type { Metadata } from "next";
import { shopBase } from "@/lib/shop";
import { Crumb } from "../_c/Header";
import { Listing, type SP } from "../_c/Listing";

export const metadata: Metadata = { title: "প্রি-অর্ডার" };

/** প্রি-অর্ডার চলছে এমন সব বই (সংস্করণে PRE-ORDER দেওয়া) */
export default async function PreorderPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [sp, base] = await Promise.all([searchParams, shopBase()]);
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["প্রি-অর্ডার", null]]} />
      <div className="shero">
        <div className="sc">
          <h1>
            <i className="bi bi-calendar-event" /> প্রি-অর্ডার
          </h1>
          <p style={{ margin: 0, opacity: 0.85 }}>প্রকাশের আগেই অর্ডার করে রাখুন — বই বের হলেই সবার আগে পৌঁছে যাবে।</p>
        </div>
      </div>
      <Listing base={base} path="/preorder" sp={sp} query={{ source: "preorder", sortBy: "newest" }} facets={{ categories: true, authors: true, publishers: true }} />
    </>
  );
}
