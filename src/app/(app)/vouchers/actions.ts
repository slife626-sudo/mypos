"use server";

import { fairsReady } from "@/lib/fairs";
import { addAttachments, parseAttach } from "@/lib/attachments";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, customers, installmentDues, installmentPlans, suppliers, vouchers } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { moneyStr, parseMoney } from "@/lib/amount";
import { isDate, nextIds } from "@/lib/docs";
import { docNo } from "@/lib/docs";
import { asBatch } from "@/lib/doc-actions";
import { counterFits, isVoucherKind, VOUCHER_KINDS } from "@/lib/accounting";
import { getT } from "@/lib/i18n";
import type { ActionState } from "@/components/DocEditor";
import { SPLIT_MSG, parseSplit, splitOps, splitOut, splitReady } from "@/lib/pay-split-server";

const M = {
  kind: { bn: "ভাউচারের ধরন সঠিক নয়", en: "Invalid voucher kind" },
  date: { bn: "সঠিক তারিখ দিন", en: "Enter a valid date" },
  amount: { bn: "সঠিক টাকার পরিমাণ দিন (০-এর বেশি)", en: "Enter an amount greater than 0" },
  account: { bn: "নগদ/ব্যাংক হিসাব বাছুন", en: "Select a cash/bank account" },
  counter: { bn: "খাত বাছুন", en: "Select the head / destination" },
  same: { bn: "একই হিসাবে ট্রান্সফার করা যায় না", en: "From and To must differ" },
  party: { bn: "কাস্টমার/সাপ্লায়ার বাছুন", en: "Select the customer/supplier" },
};

type VoucherVals = {
  docDate: string;
  kind: string;
  accountId: number | null;
  counterAccountId: number | null;
  installmentDueId: number | null;
  partyType: string | null;
  partyId: number | null;
  amount: string;
  note: string | null;
  /** একাধিক নগদ/ব্যাংক হিসাব: JSON, না থাকলে null */
  paySplit: string | null;
};

/** ভাউচার ফর্ম যাচাই (নতুন ও এডিট দুই জায়গায়) */
async function readVoucher(fd: FormData, lang: "bn" | "en"): Promise<{ error: string } | VoucherVals> {
  const kind = String(fd.get("kind") ?? "");
  if (!isVoucherKind(kind)) return { error: M.kind[lang] };
  const meta = VOUCHER_KINDS[kind];

  const docDate = String(fd.get("docDate") ?? "");
  if (!isDate(docDate)) return { error: M.date[lang] };
  let amount = parseMoney(fd.get("amount"));
  let accountId = Number(fd.get("accountId"));
  // একাধিক হিসাব (নগদ + বিকাশ): টাকা = ভাগের যোগফল, মূল হিসাব = সবচেয়ে বড় ভাগ
  let paySplit: string | null = null;
  const rawSplit = (() => {
    try {
      return JSON.parse(String(fd.get("paySplit") ?? "null")) as unknown;
    } catch {
      return null;
    }
  })();
  if (rawSplit && !meta.noAccount && kind !== "transfer") {
    const cashIds = new Set(
      (await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.isCash, true), eq(accounts.active, true)))).map((a) => a.id),
    );
    const sp = await parseSplit(rawSplit, async (m) => (/^acc:\d{1,9}$/.test(m) && cashIds.has(Number(m.slice(4))) ? m : null));
    if (sp && "error" in sp) return { error: SPLIT_MSG[sp.error][lang] };
    if (sp) {
      const o = splitOut(sp.parts);
      if (o.json && !(await splitReady())) return { error: SPLIT_MSG.sql[lang] };
      amount = o.total;
      accountId = Number(o.main.slice(4));
      paySplit = o.json;
    }
  }
  if (amount === null || amount <= 0n) return { error: M.amount[lang] };
  const counterId = Number(fd.get("counterAccountId")) || null;
  const partyId = Number(fd.get("partyId")) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000) || null;

  // নগদ/ব্যাংক হিসাব ও খাত যাচাই
  const ids = [accountId, ...(counterId ? [counterId] : [])].filter((n) => Number.isInteger(n) && n > 0);
  const dueId = Number(fd.get("installmentDueId")) || null;
  const pt = meta.party === "customer" ? customers : suppliers;
  // দ্রুত সেভ: খাত, পার্টি আর কিস্তি — তিনটা খোঁজ একসাথে
  const [accts, partyRows, dueRows] = await Promise.all([
    ids.length ? db.select().from(accounts).where(and(inArray(accounts.id, ids), eq(accounts.active, true))) : Promise.resolve([] as (typeof accounts.$inferSelect)[]),
    meta.party && partyId ? db.select({ id: pt.id }).from(pt).where(eq(pt.id, partyId)) : Promise.resolve([] as { id: number }[]),
    dueId && kind === "receive"
      ? db
          .select({ id: installmentDues.id, customerId: installmentPlans.customerId })
          .from(installmentDues)
          .innerJoin(installmentPlans, eq(installmentPlans.id, installmentDues.planId))
          .where(eq(installmentDues.id, dueId))
      : Promise.resolve([] as { id: number; customerId: number }[]),
  ]);
  const acc = accts.find((a) => a.id === accountId);
  if (!meta.noAccount && (!acc || !acc.isCash)) return { error: M.account[lang] };

  if (meta.counter) {
    const c = accts.find((a) => a.id === counterId);
    if (!c || !counterFits(meta.counter, c)) return { error: M.counter[lang] };
    if (kind === "transfer" && c.id === acc?.id) return { error: M.same[lang] };
  }
  if (meta.party && !partyRows[0]) return { error: M.party[lang] };

  // কিস্তি আদায় হলে সেই কিস্তি এই কাস্টমারের কিনা
  let installmentDueId: number | null = null;
  const due = dueRows[0];
  if (due && due.customerId === partyId) installmentDueId = due.id;

  return {
    docDate,
    kind,
    accountId: meta.noAccount ? null : accountId,
    counterAccountId: meta.counter ? counterId : null,
    installmentDueId,
    partyType: meta.party,
    partyId: meta.party ? partyId : null,
    amount: moneyStr(amount),
    note,
    paySplit,
  };
}

const noSplit = ({ paySplit: _p, ...v }: VoucherVals) => v;

/** পরিশোধের সাথে দেওয়া কমিশনের টাকা (না থাকলে ০) */
function readCommission(fd: FormData, kind: string): bigint | null {
  if (kind !== "payment" && kind !== "receive") return 0n;
  const raw = String(fd.get("commission") ?? "").trim();
  if (!raw) return 0n;
  const c = parseMoney(raw);
  return c === null || c < 0n ? null : c;
}
/** সাথে যুক্ত ভাউচার: পরিশোধ → কমিশন; আদায় → ছাড় বা রাইট-অফ */
const LINKABLE = ["commission", "collect_discount", "writeoff"];
function adjKindOf(fd: FormData, kind: string): "commission" | "collect_discount" | "writeoff" {
  if (kind === "payment") return "commission";
  return String(fd.get("adjustKind")) === "writeoff" ? "writeoff" : "collect_discount";
}
const commNote = (parentId: number, parentKind: string, adj: string, note: string | null, lang: "bn" | "en") => {
  const ref = docNo(parentKind === "payment" ? "PV" : "RV", parentId);
  const what =
    adj === "commission"
      ? lang === "bn" ? "কমিশন / ছাড়" : "Commission"
      : adj === "writeoff"
        ? lang === "bn" ? "মাফ (আদায় হবে না)" : "Write-off"
        : lang === "bn" ? "আদায়ে ছাড়" : "Collection discount";
  return `${what} — ${ref} ${lang === "bn" ? (parentKind === "payment" ? "পরিশোধের সাথে" : "আদায়ের সাথে") : "linked"}` + (note ? ` · ${note}` : "");
};

export async function createVoucher(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requirePerm("vouchers.create");
  const { lang } = await getT();
  const v = await readVoucher(fd, lang);
  if ("error" in v) return v;
  const comm = readCommission(fd, v.kind);
  if (comm === null) return { error: lang === "bn" ? "কমিশনের টাকা সঠিক নয়" : "Invalid commission amount" };
  const installmentDueId = v.installmentDueId;
  // বইমেলার পাতা থেকে খরচ: শুধু চলমান মেলায়
  // (খরচ, অথবা মেলার কাস্টমারের কাছ থেকে প্রতিদিনের বিক্রির টাকা জমা)
  const fairId = v.kind === "expense" || v.kind === "receive" ? Number(fd.get("fairId")) || 0 : 0;
  if (
    fairId &&
    !(
      (await fairsReady()) &&
      (await db.execute(sql`select 1 from fairs where id = ${fairId} and status = 'open' and (${v.kind} = 'expense' or customer_id = ${v.partyId ?? 0})`)).rows.length
    )
  )
    return { error: lang === "bn" ? "এই মেলা আর চলছে না, তাই এখানে লেখা যাবে না" : "This fair is no longer open" };
  // পরিশোধ + কমিশন এক সাথে (আলাদা দুই রেফারেন্স, linked_id দিয়ে যুক্ত)
  const [id, cid] = await nextIds("vouchers", comm > 0n ? 2 : 1);
  await db.batch(
    asBatch([
      db.insert(vouchers).values({ ...noSplit(v), id, createdBy: user.id }),
      ...(await splitOps("vouchers", id, v.paySplit)),
      ...(comm > 0n
        ? [
            db.insert(vouchers).values({
              id: cid,
              docDate: v.docDate,
              kind: adjKindOf(fd, v.kind),
              accountId: null,
              counterAccountId: null,
              partyType: v.partyType,
              partyId: v.partyId,
              amount: moneyStr(comm),
              note: commNote(id, v.kind, adjKindOf(fd, v.kind), v.note, lang),
              linkedId: id,
              createdBy: user.id,
            }),
          ]
        : []),
    ]),
  );
  await addAttachments("voucher", id, parseAttach(fd.get("attach")), user.id).catch(() => {});
  // বইমেলার খরচ হলে মেলার সাথে জোড়া, তারপর মেলার পাতাতেই ফেরা
  if (fairId) {
    await db.execute(sql`update vouchers set fair_id = ${fairId} where id = ${id}`);
    revalidatePath(`/fairs/${fairId}`);
  }
  revalidatePath("/vouchers");
  if (installmentDueId) revalidatePath("/installments");
  if (fairId) redirect(v.kind === "receive" ? `/fairs/${fairId}?ok=dep#dep` : `/fairs/${fairId}?ok=exp#exp`);
  redirect(`/vouchers/${id}?ok=saved`);
}

/** ভাউচার এডিট — ধরন একই থাকে; হিসাব নিজে থেকে নতুন করে পোস্ট হয় */
export async function updateVoucher(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requirePerm("vouchers.create");
  const { lang } = await getT();
  const [cur] = await db.select().from(vouchers).where(eq(vouchers.id, id));
  if (!cur || cur.status !== "posted") return { error: lang === "bn" ? "এই ভাউচার এডিট করা যায় না" : "This voucher cannot be edited" };
  fd.set("kind", cur.kind);
  if (cur.installmentDueId) fd.set("installmentDueId", String(cur.installmentDueId));
  const v = await readVoucher(fd, lang);
  if ("error" in v) return v;
  const comm = readCommission(fd, v.kind);
  if (comm === null) return { error: lang === "bn" ? "কমিশনের টাকা সঠিক নয়" : "Invalid commission amount" };
  await db.batch(asBatch([db.update(vouchers).set({ ...noSplit(v), updatedAt: new Date() }).where(eq(vouchers.id, id)), ...(await splitOps("vouchers", id, v.paySplit))]));
  // সাথে যুক্ত কমিশন/ছাড়/মাফ: থাকলে আপডেট, নতুন হলে তৈরি, ০ হলে বাতিল
  if (v.kind === "payment" || v.kind === "receive") {
    const adj = adjKindOf(fd, v.kind);
    const [lc] = await db.select().from(vouchers).where(and(eq(vouchers.linkedId, id), inArray(vouchers.kind, LINKABLE), eq(vouchers.status, "posted")));
    if (comm > 0n && lc) {
      await db
        .update(vouchers)
        .set({ docDate: v.docDate, kind: adj, partyId: v.partyId, amount: moneyStr(comm), note: commNote(id, v.kind, adj, v.note, lang), updatedAt: new Date() })
        .where(eq(vouchers.id, lc.id));
    } else if (comm > 0n) {
      await db.insert(vouchers).values({
        docDate: v.docDate,
        kind: adj,
        partyType: v.partyType,
        partyId: v.partyId,
        amount: moneyStr(comm),
        note: commNote(id, v.kind, adj, v.note, lang),
        linkedId: id,
        createdBy: cur.createdBy,
      });
    } else if (lc) {
      await db.update(vouchers).set({ status: "void", updatedAt: new Date() }).where(eq(vouchers.id, lc.id));
    }
  }
  revalidatePath("/vouchers");
  revalidatePath("/transactions");
  // মেলার পাতা থেকে এডিট হলে সেখানেই ফেরা (মেলার সংযোগ এডিটে বদলায় না)
  const backFair = Number(fd.get("fairId")) || 0;
  if (backFair) {
    revalidatePath(`/fairs/${backFair}`);
    redirect(cur.kind === "receive" ? `/fairs/${backFair}?ok=dep_saved#dep` : `/fairs/${backFair}?ok=exp_saved#exp`);
  }
  redirect(`/vouchers/${id}?ok=saved`);
}

/** ভাউচার বাতিল — হিসাব থেকে উঠে যায়, রেকর্ড থেকে যায় */
export async function voidVoucher(id: number) {
  await requirePerm("vouchers.void");
  await db.update(vouchers).set({ status: "void", updatedAt: new Date() }).where(eq(vouchers.id, id));
  // পরিশোধ বাতিল হলে তার সাথে দেওয়া কমিশনও বাতিল
  await db
    .update(vouchers)
    .set({ status: "void", updatedAt: new Date() })
    .where(and(eq(vouchers.linkedId, id), inArray(vouchers.kind, LINKABLE), eq(vouchers.status, "posted")));
  revalidatePath("/vouchers");
  redirect(`/vouchers/${id}?ok=voided`);
}
