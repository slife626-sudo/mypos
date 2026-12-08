"use client";

import { useActionState, useMemo, useState } from "react";
import type { ActionState } from "@/components/DocEditor";

type Acct = { id: number; label: string };
type Party = { id: number; name: string; phone: string | null; balance: number };

const fmt = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function VoucherForm({
  action,
  kind,
  lang,
  today,
  accounts,
  counters,
  parties,
  labels,
  initialPartyId,
  installmentDueId,
  initialAmount,
  noAccount,
  initialAccountId,
  initialCounterId,
  initialNote,
  submitLabel,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  kind: string;
  lang: "bn" | "en";
  today: string;
  accounts: Acct[];
  counters: Acct[] | null;
  parties: Party[] | null;
  labels: { account: string; counter?: string; party?: string };
  initialPartyId?: number;
  installmentDueId?: number;
  initialAmount?: string;
  noAccount?: boolean;
  /** এডিটের জন্য আগের মান */
  initialAccountId?: number | null;
  initialCounterId?: number | null;
  initialNote?: string;
  submitLabel?: string;
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [partyId, setPartyId] = useState<number | "">(initialPartyId ?? "");
  const [filter, setFilter] = useState("");
  const [amount, setAmount] = useState(initialAmount ?? "");

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!parties) return [];
    return f ? parties.filter((p) => p.name.toLowerCase().includes(f) || (p.phone ?? "").includes(f) || p.id === partyId) : parties;
  }, [parties, filter, partyId]);
  const party = parties?.find((p) => p.id === partyId);
  const isCustomer = kind === "receive" || kind === "writeoff" || kind === "refund_customer";
  const isRefund = kind.startsWith("refund_");
  // রিফান্ডে: কাস্টমারের অগ্রিম/জমা বা সাপ্লায়ারের কাছে পাওনা = ঋণাত্মক ব্যালান্স
  const owed = (b: number) => (isRefund ? -b : b);
  const balWord = (b: number) =>
    isRefund
      ? b < 0
        ? isCustomer
          ? bn ? "কাস্টমারের জমা/অগ্রিম" : "customer credit"
          : bn ? "সাপ্লায়ারের কাছে পাওনা" : "receivable from supplier"
        : isCustomer
          ? bn ? "বাকি" : "due"
          : bn ? "দেনা" : "payable"
      : isCustomer
        ? bn ? "বাকি" : "due"
        : bn ? "দেনা" : "payable";

  return (
    <form action={formAction} className="card max-w-2xl space-y-4">
      <input type="hidden" name="kind" value={kind} />
      {installmentDueId && <input type="hidden" name="installmentDueId" value={installmentDueId} />}
      {installmentDueId && (
        <p className="rounded-lg bg-blue-50 p-2 text-sm text-blue-800">{bn ? "কিস্তি আদায় — এই কিস্তির সাথে যুক্ত হবে" : "Installment collection"}</p>
      )}
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="label">{bn ? "তারিখ" : "Date"}</label>
          <input type="date" name="docDate" defaultValue={today} required className="input" />
        </div>
        <div>
          <label className="label">{bn ? "টাকার পরিমাণ" : "Amount"}</label>
          <input name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required className="input text-right text-lg font-semibold tabular-nums" />
        </div>
      </div>

      {parties && (
        <div>
          <label className="label">{labels.party}</label>
          <div className="flex gap-2">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={bn ? "নাম/ফোন দিয়ে খুঁজুন" : "Filter"} className="input w-44 shrink-0" />
            <select name="partyId" value={partyId} onChange={(e) => setPartyId(Number(e.target.value) || "")} required className="input">
              <option value="">—</option>
              {shown.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` — ${p.phone}` : ""}
                  {p.balance ? ` (${balWord(p.balance)} ৳${fmt(Math.abs(p.balance))})` : ""}
                </option>
              ))}
            </select>
          </div>
          {party && (
            <div className="mt-2 flex items-center gap-3 text-sm">
              <span className={owed(party.balance) > 0 ? "font-semibold text-red-600" : "text-gray-600"}>
                {bn ? "বর্তমান " : "Current "}
                {balWord(party.balance)}: ৳ {fmt(Math.abs(party.balance))}
              </span>
              {owed(party.balance) > 0 && (
                <button type="button" onClick={() => setAmount(owed(party.balance).toFixed(2))} className="btn-outline px-2 py-0.5 text-xs">
                  {bn ? "পুরোটা" : "Full"}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className={`grid grid-cols-1 gap-4 ${counters && !noAccount ? "md:grid-cols-2" : ""}`}>
        {!noAccount && (
          <div>
            <label className="label">{labels.account}</label>
            <select name="accountId" required className="input" defaultValue={initialAccountId ?? undefined}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </div>
        )}
        {counters && (
          <div>
            <label className="label">{labels.counter}</label>
            <select name="counterAccountId" required className="input" defaultValue={initialCounterId ? String(initialCounterId) : ""}>
              <option value="">—</option>
              {counters.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div>
        <label className="label">{bn ? "নোট / বিবরণ" : "Note"}</label>
        <textarea name="note" rows={2} className="input" defaultValue={initialNote ?? ""} />
      </div>

      <div className="flex justify-end">
        <button disabled={pending} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
          {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : (submitLabel ?? (bn ? "সেভ করুন" : "Save"))}
        </button>
      </div>
    </form>
  );
}
