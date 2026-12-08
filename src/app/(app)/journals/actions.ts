"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, customers, manualJournalLines, manualJournals, suppliers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney } from "@/lib/amount";
import { asBatch } from "@/lib/doc-actions";
import { isDate, nextIds } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";

type InLine = { accountId: unknown; partyId?: unknown; debit?: unknown; credit?: unknown; note?: unknown };

const M = {
  bad: { bn: "ফর্ম পড়া যায়নি", en: "Could not read the form" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  few: { bn: "অন্তত দুটো লাইন লাগবে", en: "At least two lines are needed" },
  line: { bn: "লাইন {n}: খাত বাছুন এবং হয় ডেবিট নয় ক্রেডিটে টাকা দিন", en: "Line {n}: pick an account and enter either a debit or a credit" },
  acct: { bn: "একটা খাত পাওয়া যায়নি বা নিষ্ক্রিয়", en: "An account was not found or is inactive" },
  party: { bn: "লাইন {n}: কাস্টমার/সাপ্লায়ার পাওয়া যায়নি", en: "Line {n}: customer/supplier not found" },
  unbalanced: { bn: "মোট ডেবিট আর মোট ক্রেডিট সমান হতে হবে", en: "Total debit must equal total credit" },
};

type JLine = { accountId: number; debit: string; credit: string; partyType: string | null; partyId: number | null; note: string | null };

/** জার্নাল ফর্ম যাচাই (নতুন ও এডিট দুই জায়গায়) */
async function parseJournal(fd: FormData, lang: "bn" | "en"): Promise<{ error: string } | { docDate: string; memo: string | null; lines: JLine[] }> {
  let p: { docDate?: unknown; memo?: unknown; lines?: InLine[] };
  try {
    p = JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return { error: M.bad[lang] };
  }
  if (!isDate(p.docDate)) return { error: M.date[lang] };
  // টাকা নেই এমন লাইন বাদ (যেমন শুরুর ব্যালান্সে যে হিসাবে টাকা নেই)
  const hasAmt = (v: unknown) => Number(String(v ?? "").replace(/,/g, "")) !== 0 && String(v ?? "").trim() !== "";
  const raw = (Array.isArray(p.lines) ? p.lines : []).filter((l) => hasAmt(l.debit) || hasAmt(l.credit));
  if (raw.length < 2) return { error: M.few[lang] };
  if (raw.length > 200) return { error: M.bad[lang] };

  const ids = [...new Set(raw.map((l) => Number(l.accountId)))].filter((n) => Number.isInteger(n) && n > 0);
  const accts = ids.length ? await db.select().from(accounts).where(and(inArray(accounts.id, ids), eq(accounts.active, true))) : [];
  const byId = new Map(accts.map((a) => [a.id, a]));

  const lines: JLine[] = [];
  let dr = 0n,
    cr = 0n;
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i];
    const a = byId.get(Number(l.accountId));
    const d = parseMoney(String(l.debit ?? "").trim() || "0");
    const c = parseMoney(String(l.credit ?? "").trim() || "0");
    if (!a || d === null || c === null || d < 0n || c < 0n || (d > 0n) === (c > 0n)) return { error: M.line[lang].replace("{n}", String(i + 1)) };
    // পাওনা/দেনার খাতে কাস্টমার/সাপ্লায়ার রাখা যায়
    const pt = a.sysKey === "ar" ? "customer" : a.sysKey === "ap" ? "supplier" : null;
    let pid: number | null = Number(l.partyId) || null;
    if (pt && pid) {
      const t = pt === "customer" ? customers : suppliers;
      const [x] = await db.select({ id: t.id }).from(t).where(eq(t.id, pid));
      if (!x) return { error: M.party[lang].replace("{n}", String(i + 1)) };
    } else pid = null;
    dr += d;
    cr += c;
    lines.push({ accountId: a.id, debit: moneyStr(d), credit: moneyStr(c), partyType: pid ? pt : null, partyId: pid, note: String(l.note ?? "").trim().slice(0, 300) || null });
  }
  if (dr !== cr || dr === 0n) return { error: M.unbalanced[lang] };
  return { docDate: p.docDate as string, memo: String(p.memo ?? "").trim().slice(0, 2000) || null, lines };
}

export async function createJournal(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("journals.manage");
  const { lang } = await getT();
  const j = await parseJournal(fd, lang);
  if ("error" in j) return j;
  const lines = j.lines;

  const [id] = await nextIds("manual_journals");
  await db.batch(
    asBatch([
      db.insert(manualJournals).values({ id, docDate: j.docDate, memo: j.memo, createdBy: user.id }),
      db.insert(manualJournalLines).values(lines.map((l) => ({ journalId: id, ...l }))),
    ]),
  );
  revalidatePath("/journals");
  redirect(`/journals/${id}?ok=saved`);
}

/** জার্নাল এডিট — লাইন মুছে নতুন করে, হিসাব নিজে থেকে নতুন করে পোস্ট হয় */
export async function updateJournal(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requirePerm("journals.manage");
  const { lang } = await getT();
  const [cur] = await db.select({ status: manualJournals.status }).from(manualJournals).where(eq(manualJournals.id, id));
  if (!cur || cur.status !== "posted") return { error: lang === "bn" ? "এই জার্নাল এডিট করা যায় না" : "This journal cannot be edited" };
  const j = await parseJournal(fd, lang);
  if ("error" in j) return j;
  await db.batch(
    asBatch([
      db.delete(manualJournalLines).where(eq(manualJournalLines.journalId, id)),
      db.insert(manualJournalLines).values(j.lines.map((l) => ({ journalId: id, ...l }))),
      db.update(manualJournals).set({ docDate: j.docDate, memo: j.memo, updatedAt: new Date() }).where(eq(manualJournals.id, id)),
    ]),
  );
  revalidatePath("/transactions");
  redirect(`/journals/${id}?ok=saved`);
}

export async function voidJournal(id: number) {
  await requirePerm("journals.manage");
  await db.update(manualJournals).set({ status: "void", updatedAt: new Date() }).where(eq(manualJournals.id, id));
  revalidatePath("/journals");
  redirect(`/journals/${id}?ok=voided`);
}
