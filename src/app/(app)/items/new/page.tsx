import { requirePerm } from "@/lib/auth";
import { ItemEditor } from "../ItemEditor";
import { emptyItem, loadOptions } from "../load";
import { deleteItem, saveItem } from "../actions";

export const metadata = { title: "Add New Item" };

export default async function NewItem() {
  await requirePerm("items.edit");
  return <ItemEditor initial={emptyItem()} options={await loadOptions()} save={saveItem} remove={deleteItem} />;
}
