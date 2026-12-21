import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, todayDhaka } from "@/lib/docs";
import { getFair } from "@/lib/fairs";
import { entryLines, getList, listQty, LIST_STATUS } from "@/lib/fair-lists";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PrintButton } from "@/components/PrintButton";
import { TransferEditor } from "../../../../transfers/TransferEditor";
import { cancelFairList, listToDraft, saveFairList } from "../../../list-actions";
import { SendButton } from "./SendButton";

export const metadata = { title: "মেলায় পাঠানোর তালিকা" };

const n = (x: number) => (Math.round(x * 1000) / 1000).toLocaleString("bn-BD");
const when = (t: string | null) => (t ? new Date(t).toLocaleString("bn-BD", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const OK: Record<string, string> = {
  saved: "খসড়া সেভ হয়েছে। গুদামে বই গুছিয়ে সংখ্যা মিলিয়ে চূড়ান্ত করুন।",
  final: "তালিকা চূড়ান্ত হয়েছে। এখন মেলায় পাঠাতে পারেন।",
  draft: "তালিকা আবার খসড়ায় ফেরত গেছে, এখন বদলানো যাবে।",
};

export default async function ListPage({ params, searchParams }: { params: Promise<{ id: string; lid: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requireUser();
  const pr = await params;
  const [f, l] = await Promise.all([getFair(Number(pr.id)), getList(Number(pr.lid))]);
  if (!f || !l || l.fair_id !== f.id || !user.perms.has("transfers.manage") || !(await canUseWarehouse(user, f.home_warehouse_id))) notFound();
  const ok = OK[(await searchParams).ok ?? ""];
  const lines = await entryLines(l.lines);
  const open = f.status === "open";
  const st = LIST_STATUS[l.status];
  const head = (
    <div className="space-y-2">
      <Link href={`/fairs/${f.id}#lists`} className="text-sm text-brand hover:underline print:hidden">
        ← {f.name}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">📋 মেলায় পাঠানোর তালিকা #{l.id}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${st.cls}`}>{st.label}</span>
      </div>
      <p className="text-sm text-gray-600">
        {f.home_name} → মেলা: {f.name} · বানিয়েছেন {l.created_by_name ?? "—"} ({when(l.created_at)}){l.final_at && ` · চূড়ান্ত করেছেন ${l.final_by_name ?? "—"} (${when(l.final_at)})`}
        {l.sent_at && ` · পাঠানো ${when(l.sent_at)}`}
      </p>
      {ok && <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800 print:hidden">{ok}</p>}
    </div>
  );

  // খসড়া: এডিটর (স্টকের চেয়ে বেশি হলে লাল চিহ্ন, চূড়ান্ত বন্ধ)
  if (l.status === "draft" && open)
    return (
      <div className="space-y-4">
        {head}
        <p className="text-sm text-gray-600">গুদামে বই বের করার সময় যে বই কম পাওয়া গেল, তার সংখ্যা কমান বা বাদ দিন। সব মিললে "চূড়ান্ত করুন" চাপুন। স্টকে নেই এমন বই থাকলে চূড়ান্ত হবে না।</p>
        <TransferEditor
          lang="bn"
          warehouses={[
            { id: f.home_warehouse_id, name: f.home_name },
            { id: f.warehouse_id, name: `মেলা: ${f.name}` },
          ]}
          today={todayDhaka()}
          action={saveFairList}
          initial={{ from: f.home_warehouse_id, to: f.warehouse_id, note: l.note ?? "", lines }}
          reqLabel={`বইমেলা: ${f.name} · তালিকা #${l.id}`}
          fairDraft={{ fairId: f.id, listId: l.id, back: `/fairs/${f.id}#lists` }}
        />
        <form action={cancelFairList} className="print:hidden">
          <input type="hidden" name="fairId" value={f.id} />
          <input type="hidden" name="listId" value={l.id} />
          <ConfirmButton message="এই খসড়া তালিকা বাতিল করবেন?" className="text-sm text-red-700 hover:underline">
            🗑 খসড়া বাতিল করুন
          </ConfirmButton>
        </form>
      </div>
    );

  // চূড়ান্ত / পাঠানো: শুধু দেখা (চূড়ান্ত হলে প্রধান গুদামের এখনকার স্টক মিলিয়ে)
  const stock = new Map<string, number>();
  if (l.status === "final" && lines.length) {
    const r = await db.execute(sql`select item_id, coalesce(barcode, '') as bc, sum(qty)::float as q from stock_movements
      where warehouse_id = ${f.home_warehouse_id} and item_id in (${sql.join(lines.map((x) => sql`${x.itemId}`), sql`, `)}) group by 1, 2`);
    for (const x of r.rows as { item_id: number; bc: string; q: number }[]) stock.set(`${x.item_id}|${x.bc}`, x.q);
  }
  const have = (x: (typeof lines)[number]) => {
    const exact = stock.get(`${x.itemId}|${x.barcode ?? ""}`);
    return exact ?? [...stock.entries()].filter(([k]) => k.startsWith(`${x.itemId}|`)).reduce((s, [, q]) => s + q, 0);
  };
  const short = l.status === "final" ? lines.filter((x) => Number(x.qty) > have(x) + 0.0005) : [];
  const copies = listQty(l);
  return (
    <div className="space-y-4">
      {head}
      {l.note && <p className="text-sm">নোট: {l.note}</p>}
      <div className="flex flex-wrap items-start gap-2 print:hidden">
        {l.status === "final" && open && <SendButton fairId={f.id} listId={l.id} copies={n(copies)} />}
        {l.status === "final" && open && (
          <form action={listToDraft}>
            <input type="hidden" name="fairId" value={f.id} />
            <input type="hidden" name="listId" value={l.id} />
            <button className="btn-outline">✏️ খসড়ায় ফেরত (বদলাতে)</button>
          </form>
        )}
        <PrintButton label="প্রিন্ট" />
        {l.transfer_id && (
          <Link href={`/transfers/${l.transfer_id}`} className="btn-outline">
            ট্রান্সফার #{l.transfer_id} দেখুন
          </Link>
        )}
        {l.status === "final" && open && (
          <form action={cancelFairList}>
            <input type="hidden" name="fairId" value={f.id} />
            <input type="hidden" name="listId" value={l.id} />
            <ConfirmButton message="এই তালিকা বাতিল করবেন? বই পাঠানো হবে না।" className="btn-outline text-red-700">
              🗑 বাতিল
            </ConfirmButton>
          </form>
        )}
      </div>
      {short.length > 0 && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          ⚠ চূড়ান্ত করার পর {n(short.length)}টা বইয়ের স্টক কমে গেছে (লাল সারি)। "খসড়ায় ফেরত" দিয়ে সংখ্যা ঠিক করুন, নইলে পাঠানো যাবে না।
        </p>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>বই</th>
              {l.status === "final" && <th className="text-right print:hidden">গুদামে স্টক</th>}
              <th className="text-right">কপি</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((x, i) => {
              const bad = short.includes(x);
              return (
                <tr key={`${x.itemId}:${x.barcode}:${x.condition}`} className={bad ? "bg-red-50" : ""}>
                  <td className="text-gray-500">{n(i + 1)}</td>
                  <td>
                    {x.name}
                    {x.condition === "damaged" && <span className="ml-1 text-xs text-amber-700">(ত্রুটিযুক্ত)</span>}
                    <div className="text-xs text-gray-500">{[x.meta, x.barcode].filter(Boolean).join(" · ")}</div>
                  </td>
                  {l.status === "final" && <td className={`text-right tabular-nums print:hidden ${bad ? "font-semibold text-red-700" : ""}`}>{n(have(x))}</td>}
                  <td className="text-right font-semibold tabular-nums">{n(Number(x.qty))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={l.status === "final" ? 3 : 2}>মোট {n(lines.length)}টা বই</td>
              <td className="text-right tabular-nums">{n(copies)} কপি</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
