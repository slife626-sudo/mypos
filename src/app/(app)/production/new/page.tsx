import { sql } from "drizzle-orm";
import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { loadProduction, productionReady } from "@/lib/production";
import { isFixedStep } from "@/lib/production-calc";
import { searchProdBooks } from "../actions";
import { NotReady } from "../NotReady";
import { OrderForm } from "../OrderForm";

export const metadata = { title: "নতুন প্রোডাকশন অর্ডার" };

export default async function NewProduction({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  await requirePerm("production.work");
  if (!(await productionReady())) return <NotReady />;
  const item = Number((await searchParams).item) || 0;
  // ধাপগুলো সর্বশেষ অর্ডার থেকে নেওয়া (এই বইয়ের থাকলে সেটার), যাতে বারবার লিখতে না হয়
  const [[book], [last]] = await Promise.all([item ? searchProdBooks("", item) : [], loadProduction(sql`o.status <> 'cancelled' and o.customer_id is null`, sql`(o.item_id = ${item}) desc, o.id desc`, 1)]);
  const names = (lane: string, def: string[]) => (last ? last.steps.filter((s) => s.lane === lane && s.kind === "work" && !isFixedStep(s.name)).map((s) => s.name) : def).map((name) => ({ name }));
  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <h1 className="text-xl font-bold">নতুন প্রোডাকশন অর্ডার</h1>
      <OrderForm
        init={{
          date: todayDhaka(), due: "", book: book ?? null, barcode: book?.variants[0]?.barcode ?? "", edition: "", pages: book?.pages ? String(book.pages) : "", formaPages: String(last?.order.formaPages ?? 16),
          innerQty: "", coverQty: "", note: "", inner: names("inner", ["ফর্মা ভাঁজ", "সেলাই"]), cover: names("cover", ["লেমিনেশন (ম্যাট)", "স্পট ইউভি", "ফয়েল"]),
        }}
      />
    </div>
  );
}
