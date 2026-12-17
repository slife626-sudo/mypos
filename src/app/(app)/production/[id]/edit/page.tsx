import { notFound, redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { loadOrder, productionReady } from "@/lib/production";
import { isFlat, poNo } from "@/lib/production-calc";
import { searchProdBooks } from "../../actions";
import { NotReady } from "../../NotReady";
import { OrderForm } from "../../OrderForm";

export const metadata = { title: "প্রোডাকশন অর্ডার এডিট" };

export default async function EditProduction({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("production.work");
  if (!(await productionReady())) return <NotReady />;
  const id = Number((await params).id);
  const p = Number.isInteger(id) && id > 0 && id < 2e9 ? await loadOrder(id) : null;
  if (!p) notFound();
  const { order: o } = p;
  if (o.status !== "running") redirect(`/production/${id}`);
  const [book] = await searchProdBooks("", o.itemId);
  const used = new Set([...p.jobs.map((x) => x.stepId), ...p.costs.map((x) => x.stepId), ...p.moves.map((x) => x.stepId)]);
  const rows = (lane: string) => p.steps.filter((s) => s.lane === lane && s.kind === "work").map((s) => ({ id: s.id, name: s.name, used: used.has(s.id) }));
  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <h1 className="text-xl font-bold">{poNo(id)} এডিট</h1>
      <OrderForm
        init={{
          id, version: o.version, date: o.date, due: o.due ?? "", client: o.customerId ? { title: o.title, customer: o.customer ?? "", flat: isFlat(p.steps), lastStep: p.steps.find((s) => s.kind === "bind")?.name ?? "" } : null, book: book ?? { id: o.itemId, name: o.title, who: "", sku: o.sku, pages: o.pages, image: o.image, variants: [] }, barcode: o.barcode ?? "", edition: o.edition ?? "",
          pages: o.pages ? String(o.pages) : "", formaPages: String(o.formaPages), innerQty: String(o.innerQty), coverQty: String(o.coverQty), note: o.note ?? "", inner: rows("inner"), cover: rows("cover"),
        }}
      />
    </div>
  );
}
