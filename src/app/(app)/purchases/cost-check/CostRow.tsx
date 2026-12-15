"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { CostMismatch } from "@/lib/cost-check";
import { fixSaleCost } from "./actions";

const tk = (n: number) => `৳ ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const bn = (n: number) => n.toLocaleString("bn-BD");
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric" });

function Go({ label, ask }: { label: string; ask: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary disabled:opacity-50" disabled={pending} onClick={(e) => !window.confirm(ask) && e.preventDefault()}>
      {pending ? "ঠিক করা হচ্ছে…" : label}
    </button>
  );
}

/** একটা বইয়ের গরমিল: এখন কী আছে, কোন দরে আনবেন, লাভে কত প্রভাব */
export function CostRow({ x }: { x: CostMismatch }) {
  const [to, setTo] = useState(x.options[0]?.cost ?? "");
  const diff = Math.round(x.qty * (Number(to) - Number(x.cost)) * 100) / 100;
  return (
    <form action={fixSaleCost} className="card space-y-3">
      <input type="hidden" name="itemId" value={x.itemId} />
      <input type="hidden" name="from" value={x.cost} />
      <div>
        <h2 className="font-semibold">{x.name}</h2>
        <p className="font-mono text-xs text-gray-500">{x.sku}</p>
      </div>
      <p className="text-sm">
        <b>{bn(x.sales)}টা</b> বিক্রিতে (<b>{bn(x.qty)} কপি</b>, {x.from === x.to ? day(x.from) : `${day(x.from)} – ${day(x.to)}`}) ক্রয়মূল্য ধরা আছে <b className="text-red-700">{tk(Number(x.cost))}</b>। এই দরে এখন কোনো ক্রয় নেই।
      </p>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1.5 text-sm text-gray-600">আসল ক্রয়ের দর</legend>
        {x.options.map((o) => (
          <label key={o.cost} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${to === o.cost ? "border-brand bg-brand-light" : "border-gray-300"}`}>
            <input type="radio" name="to" value={o.cost} checked={to === o.cost} onChange={() => setTo(o.cost)} className="mr-2 accent-brand" />
            <b>{tk(Number(o.cost))}</b>{" "}
            <span className="text-xs text-gray-500">
              {bn(o.qty)} কপি · শেষ {day(o.last)}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-3">
        <p className="text-sm">
          ঠিক করলে লাভ ও স্টকের মূল্য <b className={diff > 0 ? "text-red-700" : "text-green-700"}>{tk(Math.abs(diff))} {diff > 0 ? "কমবে" : "বাড়বে"}</b>
        </p>
        <span className="ml-auto">
          <Go label={`${tk(Number(to))} করে দিন`} ask={`"${x.name}" — ${bn(x.sales)}টা বিক্রির ক্রয়মূল্য ${tk(Number(x.cost))} থেকে ${tk(Number(to))} করবেন?\n\nবিক্রির দাম, কাস্টমারের বাকি ও নগদ বদলাবে না।`} />
        </span>
      </div>
    </form>
  );
}
