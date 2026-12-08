"use client";

import { useActionState, useState } from "react";
import { ShipFields } from "@/components/ShipFields";
import type { ShipInfo } from "@/lib/shipping";

type State = { error?: string } | null;

export function ShipEditForm({
  action,
  initial,
  lang,
  sender,
}: {
  action: (prev: State, fd: FormData) => Promise<State>;
  initial: ShipInfo;
  lang: "bn" | "en";
  sender: { name: string; phone?: string | null; address?: string | null };
}) {
  const bn = lang === "bn";
  const [ship, setShip] = useState<ShipInfo>(initial);
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="ship" value={JSON.stringify(ship)} />
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <ShipFields value={ship} onChange={setShip} lang={lang} sender={sender} />
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className="btn-primary bg-teal-600 hover:bg-teal-700 disabled:opacity-50">
          {pending ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? "💾 সেভ করুন" : "💾 Save"}
        </button>
        <span className="text-xs text-gray-500">{bn ? "শুধু ডেলিভারির তথ্য বদলাবে — টাকা, বাকি বা স্টকে কোনো পরিবর্তন হবে না।" : "Only delivery info changes — no effect on money or stock."}</span>
      </div>
    </form>
  );
}
