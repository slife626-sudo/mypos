"use client";

import { useState } from "react";
import { SearchSelect, type SelOpt } from "@/components/SearchSelect";

type Kind = "account" | "customer" | "supplier";

/** লেজার কার — খাত, কাস্টমার না সাপ্লায়ার; তারপর নাম খুঁজে বাছাই */
export function LedgerPicker({ kind, id, lists, lang }: { kind: Kind; id: string; lists: Record<Kind, SelOpt[]>; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const [k, setK] = useState<Kind>(kind);
  const [v, setV] = useState(id);
  const L: Record<Kind, string> = { account: bn ? "হিসাবের খাত" : "Account", customer: bn ? "কাস্টমার" : "Customer", supplier: bn ? "সাপ্লায়ার" : "Supplier" };
  return (
    <>
      <div>
        <label className="label">{bn ? "লেজার" : "Ledger of"}</label>
        <input type="hidden" name="type" value={k} />
        <div className="inline-flex overflow-hidden rounded-lg border border-gray-300">
          {(["account", "customer", "supplier"] as Kind[]).map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => {
                if (x === k) return;
                setK(x);
                setV(x === kind ? id : "");
              }}
              className={`px-3 py-[.45rem] text-sm ${x === k ? "bg-brand font-semibold text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
            >
              {L[x]}
            </button>
          ))}
        </div>
      </div>
      <div className="w-80">
        <label className="label">{L[k]}</label>
        <SearchSelect key={k} name="id" placeholder={bn ? "খুঁজে বাছুন…" : "Search…"} options={lists[k]} value={v} onChange={setV} />
      </div>
    </>
  );
}
