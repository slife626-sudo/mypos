import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse } from "@/lib/docs";
import { fairRows, getFair } from "@/lib/fairs";
import { CountSheet } from "./CountSheet";

export const metadata = { title: "বাকি বই গোনা" };

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const f = await getFair(Number((await params).id));
  if (!f || !(await canUseWarehouse(user, f.warehouse_id)) || (!user.perms.has("transfers.manage") && !user.perms.has("transfers.receive"))) notFound();
  if (f.status !== "open")
    return (
      <p className="card">
        মেলা বন্ধ হয়ে গেছে। <Link href={`/fairs/${f.id}`} className="text-brand underline">হিসাব দেখুন</Link>
      </p>
    );
  return (
    <div className="space-y-3">
      <div>
        <Link href={`/fairs/${f.id}`} className="text-sm text-brand hover:underline">
          ← {f.name}
        </Link>
        <h1 className="text-xl font-bold">🔢 মেলা শেষে বাকি বই গোনা</h1>
        <p className="text-sm text-gray-600">অবিক্রিত প্রতিটা বই স্ক্যান করুন। একই বই আবার স্ক্যান করলে সংখ্যা ১ বাড়বে। কয়েকজন নিজের নিজের মোবাইলে একসাথে গুনতে পারবেন, সবার গোনা যোগ হবে। প্রতিটা স্ক্যান সাথে সাথে সেভ হয়।</p>
      </div>
      <CountSheet fairId={f.id} wh={f.warehouse_id} initial={await fairRows(f, user.id)} locked={Boolean(f.return_transfer_id || f.gift_adjust_id)} />
    </div>
  );
}
