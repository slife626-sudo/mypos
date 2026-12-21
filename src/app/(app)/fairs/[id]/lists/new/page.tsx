import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, todayDhaka } from "@/lib/docs";
import { getFair } from "@/lib/fairs";
import { entryLines, fairListsReady } from "@/lib/fair-lists";
import { TransferEditor } from "../../../../transfers/TransferEditor";
import { saveFairList } from "../../../list-actions";

export const metadata = { title: "মেলায় পাঠানোর নতুন তালিকা" };

/** নতুন পাঠানোর তালিকা (খসড়া) · ?plan=itemId~qty,… গতবারের তালিকা থেকে পরিকল্পনা */
export default async function NewList({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ plan?: string }> }) {
  const user = await requireUser();
  const f = await getFair(Number((await params).id));
  if (!f || f.status !== "open" || !user.perms.has("transfers.manage") || !(await canUseWarehouse(user, f.home_warehouse_id))) notFound();
  if (!(await fairListsReady()))
    return <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">পাঠানোর তালিকার জন্য আগে Neon-এ fairs-3.sql চালাতে হবে।</p>;
  const plan = String((await searchParams).plan ?? "")
    .split(",")
    .map((x) => x.split("~").map(Number))
    .filter(([id, q]) => Number.isInteger(id) && id > 0 && q > 0)
    .slice(0, 500);
  const lines = await entryLines(plan.map(([itemId, q]) => ({ itemId, qty: String(q), barcode: null, condition: "good" })));
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/fairs/${f.id}`} className="text-sm text-brand hover:underline">
          ← {f.name}
        </Link>
        <h1 className="text-xl font-bold">📋 মেলায় পাঠানোর নতুন তালিকা (খসড়া)</h1>
        <p className="text-sm text-gray-600">কোন বই কত কপি যাবে লিখে খসড়া সেভ করুন। এখনো স্টক থেকে কিছু কমবে না। গুদামে বই গুছিয়ে সংখ্যা মিলিয়ে চূড়ান্ত করবেন, তারপর মেলায় পাঠাবেন।</p>
      </div>
      <TransferEditor
        lang="bn"
        warehouses={[
          { id: f.home_warehouse_id, name: f.home_name ?? "প্রধান গুদাম" },
          { id: f.warehouse_id, name: `মেলা: ${f.name}` },
        ]}
        today={todayDhaka()}
        action={saveFairList}
        initial={{ from: f.home_warehouse_id, to: f.warehouse_id, note: "", lines }}
        reqLabel={`বইমেলা: ${f.name}`}
        fairDraft={{ fairId: f.id, back: `/fairs/${f.id}` }}
      />
    </div>
  );
}
