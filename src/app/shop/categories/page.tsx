import type { Metadata } from "next";
import Link from "next/link";
import { catIndex, shopBase } from "@/lib/shop";
import { Crumb } from "../_c/Header";

export const metadata: Metadata = { title: "সব বিষয়" };

/** সব ক্যাটাগরি: মূল ভাগ, তার নিচে সাব-ক্যাটাগরি */
export default async function CategoriesPage() {
  const [idx, base] = await Promise.all([catIndex(), shopBase()]);
  const tops = idx.kids(null);
  // শুধু "বই" এর মতো একটা মূল থাকলে তার নিচের ধাপ থেকে দেখাই
  const groups = tops.length === 1 ? idx.kids(tops[0].id) : tops;
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["সব বিষয়", null]]} />
      <div className="shero">
        <div className="sc">
          <h1>সব বিষয়</h1>
        </div>
      </div>
      <div className="sc catall">
        {groups.map((g) => (
          <section key={g.id} className="catg">
            <h2>
              <Link href={`${base}/category/${g.slug}`}>{g.name}</Link>
            </h2>
            <div className="subs2">
              {idx.kids(g.id).map((k) => (
                <Link key={k.id} href={`${base}/category/${k.slug}`}>
                  {k.name}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
