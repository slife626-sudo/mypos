import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { ITEM_CODE_PREFIX } from "@/lib/item-code";
import { ImportClient } from "./ImportClient";

export const metadata = { title: "Import items" };

/** পুরনো সিস্টেমের সব আইটেম একবারে ইমপোর্ট */
export default async function ImportItems() {
  await requirePerm("items.create");
  // প্রতিটা প্রিফিক্সের বর্তমান সর্বোচ্চ নম্বর (প্রিভিউতে পরের কোড দেখাতে)
  const res = await db.execute(sql`
    select upper(substring(sku from '^([A-Za-z-]+)[0-9]+$')) as p, max(substring(sku from '[0-9]+$')::bigint)::text as n
    from items where sku ~ '^[A-Za-z-]+[0-9]{1,15}$' group by 1`);
  const nextNumbers: Record<string, number> = {};
  for (const r of res.rows as { p: string | null; n: string }[]) if (r.p) nextNumbers[r.p] = Number(r.n);
  const cnt = await db.execute(sql`select count(*)::int as n from items`);
  const existing = Number((cnt.rows[0] as { n: number }).n);
  // সিস্টেমে MYB কোড থাকলে সেটাই, নাহলে সেটিংসের প্রিফিক্স
  const defaultPrefix = nextNumbers.MYB !== undefined ? "MYB" : ITEM_CODE_PREFIX;

  return (
    <div className="-mx-4 -mt-4 min-h-screen bg-[#f5f6f8] px-6 py-4 text-[#212529] md:-mt-6">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="m-0 text-[1.6rem] font-medium">পুরনো আইটেম ইমপোর্ট</h2>
          <p className="text-sm text-gray-500">পুরনো সিস্টেমের সব বই/আইটেম একবারে নতুন সিস্টেমে আনুন — লেখক, প্রকাশনী, ক্যাটাগরি নিজে থেকে তৈরি হবে</p>
        </div>
        <Link href="/items" className="text-sm text-[#0d6efd] hover:underline">
          ← Items Management
        </Link>
      </div>
      <ImportClient defaultPrefix={defaultPrefix} nextNumbers={nextNumbers} existing={existing} />
    </div>
  );
}
