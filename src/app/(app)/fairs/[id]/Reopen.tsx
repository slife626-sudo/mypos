"use client";

import { useState } from "react";
import { FairForm } from "../OpenFairForm";

type R = { id: number; series: string; name: string; place: string; start: string; end: string; tier: string; manager: string; note: string };

/** বন্ধ মেলা নতুন বছরে আবার শুরু: আগের তথ্য ভরা ফর্ম */
export function Reopen({ fair, today }: { fair: R; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setOpen(!open)} className="btn-primary">
        🔁 আবার শুরু করুন (নতুন বছর)
      </button>
      {open && <FairForm today={today} reopen={fair} onDone={() => setOpen(false)} />}
    </div>
  );
}
