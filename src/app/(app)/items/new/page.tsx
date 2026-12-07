import { requirePerm } from "@/lib/auth";
import { ItemEditor } from "../ItemEditor";
import { emptyItem, loadOptions } from "../load";
import { nextItemCode } from "@/lib/item-code";
import { deleteItem, saveItem } from "../actions";

export const metadata = { title: "Add New Item" };

export default async function NewItem() {
  await requirePerm("items.edit");
  const [options, code] = await Promise.all([loadOptions(), nextItemCode()]);
  // কোডটা আগাম দেখানো হয়; সেভের সময় সার্ভার আবার নিশ্চিত করে (একসাথে দুজন যোগ করলেও আলাদা কোড পাবে)
  return <ItemEditor initial={{ ...emptyItem(), sku: code }} options={options} save={saveItem} remove={deleteItem} />;
}
