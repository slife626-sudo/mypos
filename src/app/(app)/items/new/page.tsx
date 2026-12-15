import { requirePerm } from "@/lib/auth";
import { ItemEditor } from "../ItemEditor";
import { emptyItem, loadItem, loadOptions } from "../load";
import { nextItemCode } from "@/lib/item-code";
import { deleteItem, saveItem } from "../actions";
import type { ItemFormData } from "../types";

export const metadata = { title: "Add New Item" };

/** 8940 + ৮ ডিজিট + চেক ডিজিট (EAN-13) — ডুপ্লিকেটের নতুন বারকোড */
function newBarcode() {
  const b = "8940" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(b[i]) * (i % 2 ? 3 : 1);
  return b + ((10 - (sum % 10)) % 10);
}

/**
 * নতুন আইটেম; ?from=ID দিলে সেই আইটেমের কপি (ডুপ্লিকেট)।
 * যা কপি হয় না: আইটেম আইডি, আইটেম কোড (নতুন কোড), বারকোড (নতুন বারকোড) — এগুলো একই হলে সমস্যা;
 * আর ছবি, গ্যালারি, ভিডিও, Look inside (PDF / Drive) — প্রতিটা বইয়ের আলাদা।
 * স্টক, বিক্রয়, রিভিউ ইত্যাদি লেনদেনও কপি হয় না (এগুলো আইটেমের সাথে নয়, আলাদা থাকে)।
 */
export default async function NewItem({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  await requirePerm("items.create");
  const fromId = Number((await searchParams).from) || 0;
  const [options, code, src] = await Promise.all([loadOptions(), nextItemCode(), fromId > 0 ? loadItem(fromId) : Promise.resolve(null)]);
  // কোডটা আগাম দেখানো হয়; সেভের সময় সার্ভার আবার নিশ্চিত করে (একসাথে দুজন যোগ করলেও আলাদা কোড পাবে)
  const initial: ItemFormData = src
    ? {
        ...src,
        id: null,
        sku: code,
        name: `${src.name} (কপি)`,
        // ছবি ও Look inside প্রতিটা বইয়ের আলাদা — কপিতে খালি
        imageUrl: null,
        gallery: [],
        videoUrl: "",
        samplePdfUrl: null,
        sampleDriveUrl: "",
        variants: src.variants.map((v) => ({
          ...v,
          barcode: newBarcode(),
          // নতুন আইটেমে স্টক নেই — বন্ধ/স্টক আউট থাকলে LIVE থেকে শুরু
          status: v.status === "CLOSED" || v.status === "STOCK-OUT" ? "LIVE" : v.status,
        })),
      }
    : { ...emptyItem(), sku: code };
  return <ItemEditor initial={initial} options={options} save={saveItem} remove={deleteItem} copiedFrom={src ? { id: fromId, name: src.name } : undefined} />;
}
