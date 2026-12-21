"use client";

import { BillPhotos } from "@/components/BillPhotos";
import { scrollHi } from "@/lib/ui-keys";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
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
  initialCommission,
  initialAdjustKind,
  canSplit = false,
  initialSplit,
  bills = false,
  fairs = [],
  initialFair,
}: {
  /** নতুন ভাউচারে বিল/রশিদের ছবি */
  bills?: boolean;
  /** চলমান বইমেলা (খরচ কোন মেলার) */
  fairs?: { id: number; name: string }[];
  initialFair?: number;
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
  /** পরিশোধ: সাথে দেওয়া সাপ্লায়ারের কমিশন (এডিটে আগের মান) */
  initialCommission?: string;
  /** আদায়: collect_discount | writeoff */
  initialAdjustKind?: string;
  /** একাধিক নগদ/ব্যাংক হিসাব থেকে (split-pay.sql চালানো থাকলে) */
  canSplit?: boolean;
  initialSplit?: { id: number; a: string }[] | null;
}) {
  const bn = lang === "bn";
  const [state, formAction, pending] = useActionState(action, null);
  const [partyId, setPartyId] = useState<number | "">(initialPartyId ?? "");
  const [filter, setFilter] = useState("");
  const [amount, setAmountRaw] = useState(initialAmount ?? "");
  // টাকা কোন হিসাব থেকে: একটা, অথবা কয়েকটা ভাগে (নগদ ১০ + বিকাশ ৫)
  const [acc, setAcc] = useState<number>(initialAccountId ?? accounts[0]?.id ?? 0);
  const [split, setSplitRaw] = useState<{ id: number; a: string }[] | null>(initialSplit && initialSplit.length >= 2 ? initialSplit : null);
  const sum = (l: { a: string }[]) => Math.round(l.reduce((s, x) => s + (Number(x.a) || 0), 0) * 100) / 100;
  const setSplit = (l: { id: number; a: string }[] | null) => {
    if (l && l.length < 2) {
      if (l[0]) {
        setAcc(l[0].id);
        setAmountRaw(l[0].a);
      }
      l = null;
    }
    setSplitRaw(l);
    if (l) setAmountRaw(String(sum(l)));
  };
  // "পুরোটা" চাপলে: ভাগ থাকলে শেষ ভাগে বাকিটা বসে
  const setAmount = (v: string) => {
    if (!split) return setAmountRaw(v);
    const rest = sum(split.slice(0, -1));
    setSplit(split.map((x, k) => (k === split.length - 1 ? { ...x, a: String(Math.max(0, Math.round((Number(v) - rest) * 100) / 100)) } : x)));
  };
  const splitOk = canSplit && !noAccount && kind !== "transfer" && accounts.length > 1;
  const main = split ? [...split].sort((a, b) => (Number(b.a) || 0) - (Number(a.a) || 0))[0].id : acc;
  // পরিশোধ: সাপ্লায়ারের কমিশন; আদায়: ছাড় / মাফ (রাইট-অফ)
  const withComm = kind === "payment" || kind === "receive";
  const isRecv = kind === "receive";
  const [comm, setComm] = useState(initialCommission ?? "");
  const [adjKind, setAdjKind] = useState(initialAdjustKind === "writeoff" ? "writeoff" : "collect_discount");
  const commN = Number(comm) || 0;

  // শুধু লিখলে তালিকা দেখায় (ক্লিকে নয়)
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const hits = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!parties || !f) return [];
    const d = f.replace(/\D/g, "");
    return parties.filter((p) => p.name.toLowerCase().includes(f) || (d.length >= 3 && (p.phone ?? "").replace(/\D/g, "").includes(d))).slice(0, 50);
  }, [parties, filter]);
  const choose = (id: number | "") => {
    setPartyId(id);
    setFilter("");
    setOpen(false);
  };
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
    <form action={formAction} className="card mx-auto w-full max-w-2xl space-y-4">
      <input type="hidden" name="kind" value={kind} />
      {installmentDueId && <input type="hidden" name="installmentDueId" value={installmentDueId} />}
      {installmentDueId && (
        <p className="rounded-lg bg-blue-50 p-2 text-sm text-blue-800">{bn ? "কিস্তি আদায় — এই কিস্তির সাথে যুক্ত হবে" : "Installment collection"}</p>
      )}
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      <div className={`grid grid-cols-1 gap-4 ${withComm ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <div>
          <label className="label">{bn ? "তারিখ" : "Date"}</label>
          <input type="date" name="docDate" defaultValue={today} required className="input" />
        </div>
        <div>
          <label className="label">{withComm ? (bn ? "পরিশোধ (নগদ/ব্যাংক)" : "Paid (cash/bank)") : bn ? "টাকার পরিমাণ" : "Amount"}</label>
          <input
            name="amount"
            value={amount}
            onChange={(e) => setAmountRaw(e.target.value)}
            readOnly={Boolean(split)}
            title={split ? (bn ? "নিচের হিসাবগুলোর যোগফল" : "Sum of the accounts below") : undefined}
            inputMode="decimal"
            required
            className={`input text-right text-lg font-semibold tabular-nums ${split ? "bg-gray-50" : ""}`}
          />
        </div>
        {withComm && (
          <div>
            <label className="label flex items-center justify-between gap-2">
              <span>{isRecv ? (bn ? "ছাড় / মাফ" : "Discount / waive") : bn ? "সাপ্লায়ারের কমিশন / ছাড়" : "Supplier commission"}</span>
              {isRecv && (
                <select name="adjustKind" value={adjKind} onChange={(e) => setAdjKind(e.target.value)} className="rounded border border-gray-300 bg-white px-1 py-0 text-xs font-normal">
                  <option value="collect_discount">{bn ? "ছাড়" : "Discount"}</option>
                  <option value="writeoff">{bn ? "আদায় হবে না" : "Bad debt"}</option>
                </select>
              )}
            </label>
            <input
              name="commission"
              value={comm}
              onChange={(e) => setComm(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              className="input border-teal-300 text-right text-lg font-semibold text-teal-800 tabular-nums"
            />
          </div>
        )}
      </div>
      {withComm && commN > 0 && (
        <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">
          {isRecv ? (bn ? "কাস্টমারের বাকি কমবে মোট " : "Due reduces by ") : bn ? "সাপ্লায়ারের দেনা কমবে মোট " : "Payable reduces by "}
          <b>৳ {fmt((Number(amount) || 0) + commN)}</b> ({isRecv ? (bn ? "আদায়" : "received") : bn ? "পরিশোধ" : "paid"} ৳ {fmt(Number(amount) || 0)} +{" "}
          {isRecv ? (adjKind === "writeoff" ? (bn ? "মাফ (আদায় হবে না)" : "written off") : bn ? "ছাড়" : "discount") : bn ? "কমিশন" : "commission"} ৳ {fmt(commN)})
          <span className="block text-xs text-teal-700">
            {isRecv
              ? bn
                ? `ছাড়/মাফ আলাদা রেফারেন্সে (${adjKind === "writeoff" ? "WO" : "CD"}) সেভ হবে, এই আদায়ের সাথে যুক্ত থাকবে।`
                : "Saved as a linked voucher."
              : bn
                ? "কমিশন আলাদা রেফারেন্সে (SC) সেভ হবে, এই পরিশোধের সাথে যুক্ত থাকবে।"
                : "Commission is saved as a linked SC voucher."}
          </span>
        </p>
      )}

      {parties && (
        <div>
          <label className="label">{labels.party}</label>
          <input type="hidden" name="partyId" value={partyId} />
          <div ref={boxRef} className="relative">
            <input
              value={open ? filter : party ? `${party.name}${party.phone ? ` — ${party.phone}` : ""}` : filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setOpen(e.target.value.trim() !== "");
                setHi(0);
              }}
              onFocus={() => {
                setFilter("");
                setOpen(false);
              }}
              onKeyDown={(e) => {
                if (!open) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, hits.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (hits[hi]) choose(hits[hi].id);
                } else if (e.key === "Escape") setOpen(false);
              }}
              placeholder={bn ? "নাম বা মোবাইল লিখে খুঁজুন…" : "Type name or mobile to search…"}
              className={`input ${party && !open ? "border-blue-300 bg-blue-50 font-semibold" : ""}`}
              autoComplete="off"
            />
            {party && !open && (
              <button type="button" onClick={() => choose("")} className="absolute top-1/2 right-2 -translate-y-1/2 px-1 text-gray-400 hover:text-red-600" title={bn ? "মুছুন" : "Clear"}>
                ✕
              </button>
            )}
            {open && (
              <div className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
                {hits.length === 0 && <div className="px-3 py-2 text-gray-500">{bn ? "কাউকে পাওয়া যায়নি" : "No match"}</div>}
                {hits.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(p.id);
                    }}
                    onMouseEnter={() => setHi(i)}
                    ref={i === hi ? scrollHi : undefined}
                  className={`flex w-full justify-between gap-2 px-3 py-2 text-left ${i === hi ? "bg-blue-50" : ""}`}
                  >
                    <span className="truncate">
                      {p.name}
                      {p.phone && <span className="ml-2 text-xs text-gray-500">{p.phone}</span>}
                    </span>
                    {p.balance ? (
                      <span className={`shrink-0 text-xs font-semibold ${owed(p.balance) > 0 ? "text-red-600" : "text-green-700"}`}>
                        {balWord(p.balance)} ৳{fmt(Math.abs(p.balance))}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
          {party && (
            <div className="mt-2 flex items-center gap-3 text-sm">
              <span className={owed(party.balance) > 0 ? "font-semibold text-red-600" : "text-gray-600"}>
                {bn ? "বর্তমান " : "Current "}
                {balWord(party.balance)}: ৳ {fmt(Math.abs(party.balance))}
              </span>
              {owed(party.balance) > 0 && (
                <button type="button" onClick={() => setAmount(Math.max(0, owed(party.balance) - (withComm ? commN : 0)).toFixed(2))} className="btn-outline px-2 py-0.5 text-xs">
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
            {split ? (
              <>
                <input type="hidden" name="accountId" value={main} />
                <input type="hidden" name="paySplit" value={JSON.stringify(split.map((x) => ({ m: `acc:${x.id}`, a: x.a })))} />
                <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2" role="group" aria-label={labels.account}>
                  {split.map((x, i) => (
                    <div key={i} className="flex items-center gap-1.5" data-split={i}>
                      <select
                        value={x.id}
                        onChange={(e) => setSplit(split.map((y, k) => (k === i ? { ...y, id: Number(e.target.value) } : y)))}
                        className="input min-w-0 flex-1 px-2"
                        aria-label={`${labels.account} ${i + 1}`}
                      >
                        {accounts
                          .filter((a) => a.id === x.id || !split.some((y) => y.id === a.id))
                          .map((a) => (
                            <option key={a.id} value={a.id}>{a.label}</option>
                          ))}
                      </select>
                      <input
                        id={`v-split-${i}`}
                        value={x.a}
                        onChange={(e) => setSplit(split.map((y, k) => (k === i ? { ...y, a: e.target.value } : y)))}
                        inputMode="decimal"
                        className="input w-28 text-right tabular-nums"
                        aria-label={`${accounts.find((a) => a.id === x.id)?.label ?? ""} ${bn ? "টাকা" : "amount"}`}
                      />
                      <button type="button" onClick={() => setSplit(split.filter((_, k) => k !== i))} title={bn ? "বাদ দিন" : "Remove"} aria-label={bn ? "এই হিসাব বাদ দিন" : "Remove this account"} className="grid h-9 w-7 shrink-0 place-items-center rounded text-lg text-gray-500 hover:bg-red-50 hover:text-red-700">
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <select name="accountId" required className="input" value={acc} onChange={(e) => setAcc(Number(e.target.value))}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            )}
            {splitOk && (!split || split.length < Math.min(6, accounts.length)) && (
              <button
                type="button"
                onClick={() => {
                  const base = split ?? [{ id: acc, a: amount }];
                  const next = accounts.find((a) => !base.some((y) => y.id === a.id));
                  if (!next) return;
                  setSplit([...base, { id: next.id, a: "" }]);
                  setTimeout(() => (document.getElementById(`v-split-${base.length}`) as HTMLInputElement | null)?.focus(), 0);
                }}
                className="mt-1 text-sm font-medium text-brand hover:underline"
              >
                + {bn ? "আরেক হিসাব (যেমন নগদ + বিকাশ)" : "Another account"}
              </button>
            )}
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
      {fairs.length > 0 && (
        <div>
          <label className="label">🎪 কোন বইমেলার খরচ</label>
          <select name="fairId" defaultValue={initialFair && fairs.some((f) => f.id === initialFair) ? initialFair : ""} className="input">
            <option value="">মেলার খরচ নয়</option>
            {fairs.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {bills && <BillPhotos name="attach" />}

      <div className="flex justify-end">
        <button disabled={pending} className="btn-primary px-6 py-2 text-base disabled:opacity-50">
          {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : (submitLabel ?? (bn ? "সেভ করুন" : "Save"))}
        </button>
      </div>
    </form>
  );
}
