"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers, installmentDues, installmentPlans, sales } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney } from "@/lib/amount";
import { asBatch } from "@/lib/doc-actions";
import { isDate, nextIds } from "@/lib/docs";
import { scheduleDates, splitAmount } from "@/lib/installments";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";

const M = {
  customer: { bn: "কাস্টমার বাছুন", en: "Select a customer" },
  total: { bn: "মোট টাকা সঠিক নয়", en: "Invalid total" },
  count: { bn: "কিস্তির সংখ্যা ১ থেকে ১২০", en: "Number of installments must be 1–120" },
  date: { bn: "প্রথম কিস্তির সঠিক তারিখ দিন", en: "Enter a valid first due date" },
  sale: { bn: "ইনভয়েসটা এই কাস্টমারের নয়", en: "That invoice is not this customer's" },
};

export async function createPlan(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("installments.manage");
  const { lang } = await getT();
  const customerId = Number(fd.get("customerId"));
  const total = parseMoney(fd.get("total"));
  const count = Number(fd.get("count"));
  const firstDue = String(fd.get("firstDue") ?? "");
  const interval = fd.get("interval") === "weekly" ? "weekly" : "monthly";
  const saleId = Number(String(fd.get("saleNo") ?? "").replace(/^S-0*/i, "")) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000) || null;

  const [c] = customerId ? await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId)) : [];
  if (!c) return { error: M.customer[lang] };
  if (total === null || total <= 0n) return { error: M.total[lang] };
  if (!Number.isInteger(count) || count < 1 || count > 120) return { error: M.count[lang] };
  if (!isDate(firstDue)) return { error: M.date[lang] };
  if (saleId) {
    const [s] = await db.select({ customerId: sales.customerId }).from(sales).where(eq(sales.id, saleId));
    if (!s || s.customerId !== customerId) return { error: M.sale[lang] };
  }

  const dates = scheduleDates(firstDue, count, interval);
  const amounts = splitAmount(total, count);
  const [id] = await nextIds("installment_plans");
  await db.batch(
    asBatch([
      db.insert(installmentPlans).values({ id, customerId, saleId, total: moneyStr(total), count, firstDue, interval, note, createdBy: user.id }),
      db.insert(installmentDues).values(dates.map((d, i) => ({ planId: id, seq: i + 1, dueDate: d, amount: moneyStr(amounts[i]) }))),
    ]),
  );
  revalidatePath("/installments");
  redirect(`/installments/${id}?ok=saved`);
}

export async function setPlanStatus(id: number, status: "active" | "closed") {
  await requirePerm("installments.manage");
  await db.update(installmentPlans).set({ status, updatedAt: new Date() }).where(eq(installmentPlans.id, id));
  revalidatePath("/installments");
  redirect(`/installments/${id}`);
}
