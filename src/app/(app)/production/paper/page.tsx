import { requirePerm } from "@/lib/auth";
import { loadRunning, paperPlan, pressReady, quotesFor } from "@/lib/press";
import { productionReady } from "@/lib/production";
import { rateItems } from "@/lib/rate-items";
import { NotReady } from "../NotReady";
import { NeedSql6, ProdNav } from "../ProdNav";
import { PaperBoard } from "./PaperBoard";

export const metadata = { title: "কাগজ" };

export default async function PaperPage() {
  const user = await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  const ok = (await pressReady()) && (await rateItems()) !== null;
  const run = ok ? await loadRunning() : [];
  const { rows, unknown } = ok ? await paperPlan(run, await quotesFor(run.map((p) => p.order.quoteId))) : { rows: [], unknown: [] };
  // যিনি দর দেখতে পারেন না, তাঁকে টাকা দেখানো হয় না
  const money = user.perms.has("production.quote");
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="paper" />
      <div>
        <h1 className="text-xl font-bold">কাগজ</h1>
        <p className="text-sm text-gray-700">চলতি অর্ডারের জন্য কত কাগজ ধরা, হাতে কত আছে, আর কত কিনতে হবে। প্রেসে দেওয়া লিখলে ধরা কাগজ নিজে কমে।</p>
      </div>
      {!ok ? <NeedSql6 /> : <PaperBoard rows={rows.map((r) => (money ? r : { ...r, rate: 0 }))} unknown={unknown.map((p) => ({ id: p.order.id, title: p.order.title, inner: p.order.innerQty > 0, cover: p.order.coverQty > 0 }))} canEdit={user.perms.has("production.work")} canRates={money} />}
    </div>
  );
}
