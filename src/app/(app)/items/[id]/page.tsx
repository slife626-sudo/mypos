import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { ItemEditor } from "../ItemEditor";
import { loadItem, loadOptions } from "../load";
import { deleteItem, saveItem } from "../actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const it = Number.isInteger(id) && id > 0 ? await loadItem(id) : null;
  return { title: it ? `${it.name} — Edit item` : "Item" };
}

export default async function EditItem({ params }: { params: Promise<{ id: string }> }) {
  await requirePerm("items.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [item, options] = await Promise.all([loadItem(id), loadOptions()]);
  if (!item) notFound();
  return <ItemEditor initial={item} options={options} save={saveItem} remove={deleteItem} />;
}
