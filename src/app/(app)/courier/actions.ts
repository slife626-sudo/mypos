"use server";

import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { bookSales, courierReady, refreshParcels, type BookIn, type BookOut } from "@/lib/courier";
import { sfReady } from "@/lib/steadfast";

export async function bookAction(list: BookIn[]): Promise<{ error?: string; res?: BookOut[] }> {
  const u = await requirePerm("sales.create");
  if (!(await courierReady())) return { error: "আগে Neon-এ steadfast.sql চালাতে হবে" };
  if (!sfReady()) return { error: "Steadfast-এর চাবি এখনো বসানো হয়নি" };
  const clean = (Array.isArray(list) ? list : [])
    .slice(0, 100)
    .map((x) => ({ saleId: Number(x?.saleId), name: String(x?.name ?? ""), phone: String(x?.phone ?? ""), address: String(x?.address ?? ""), cod: Number(x?.cod), note: String(x?.note ?? "") }))
    .filter((x) => Number.isInteger(x.saleId) && x.saleId > 0);
  if (!clean.length) return { error: "কোনো বিল বাছা হয়নি" };
  const res = await bookSales(clean, u.id);
  revalidatePath("/courier");
  for (const x of clean) revalidatePath(`/sales/${x.saleId}`);
  return { res };
}

export async function refreshAction(ids?: number[]): Promise<{ n?: number; error?: string }> {
  await requirePerm("sales.view");
  if (!(await courierReady()) || !sfReady()) return { error: "Steadfast চালু করা হয়নি" };
  const r = await refreshParcels(Array.isArray(ids) ? ids.map(Number).filter((x) => x > 0).slice(0, 40) : undefined);
  revalidatePath("/courier");
  return r;
}
