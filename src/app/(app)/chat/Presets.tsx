"use client";

import { useRef, useState } from "react";
import type { Preset } from "@/lib/chat-shared";
import { deletePreset, savePreset } from "./actions";

/** তৈরি উত্তর ও লেবেলের তালিকা বদলানোর জানালা */
export function Presets({ presets, en, reload }: { presets: Preset[]; en: boolean; reload: () => Promise<void> }) {
  const L = (b: string, e: string) => (en ? e : b);
  const ref = useRef<HTMLDialogElement>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => ReturnType<typeof savePreset>) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fn();
      if (!r.ok) setErr(r.error);
      else await reload();
      return r.ok;
    } catch {
      setErr(L("সার্ভারের সাথে যোগাযোগ হয়নি, আবার চেষ্টা করুন।", "Could not reach the server, please try again."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => { setErr(""); ref.current?.showModal(); }} className="btn-outline min-h-10">{L("তৈরি উত্তর ও লেবেল", "Saved replies and labels")}</button>
      <dialog ref={ref} onClick={(e) => e.target === ref.current && ref.current?.close()} className="m-auto max-h-[90dvh] w-[min(560px,calc(100vw-24px))] rounded-2xl p-0 backdrop:bg-black/40">
        <div className="space-y-5 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">{L("তৈরি উত্তর ও লেবেল", "Saved replies and labels")}</h2>
            <button type="button" onClick={() => ref.current?.close()} aria-label={L("বন্ধ করুন", "Close")} className="h-10 w-10 text-xl">✕</button>
          </div>
          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
          {(["reply", "label"] as const).map((k) => (
            <section key={k} className="space-y-2">
              <h3 className="font-semibold">{k === "reply" ? L("তৈরি উত্তর", "Saved replies") : L("লেবেল", "Labels")}</h3>
              {presets.filter((p) => p.kind === k).map((p) => <Row key={`${p.id}:${p.body}`} p={p} L={L} busy={busy} run={run} />)}
              <Add kind={k} L={L} busy={busy} run={run} />
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}

type Tr = (b: string, e: string) => string;
type Run = (fn: () => ReturnType<typeof savePreset>) => Promise<boolean>;

function Row({ p, L, busy, run }: { p: Preset; L: Tr; busy: boolean; run: Run }) {
  const [v, setV] = useState(p.body);
  const changed = v.trim() !== p.body;
  return (
    <div className="flex items-start gap-2">
      {p.kind === "reply" ? (
        <textarea value={v} onChange={(e) => setV(e.target.value)} rows={v.length > 60 || v.includes("\n") ? 3 : 1} maxLength={1000} className="input flex-1" aria-label={L("তৈরি উত্তর", "Saved reply")} />
      ) : (
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={40} className="input flex-1" aria-label={L("লেবেল", "Label")} />
      )}
      {changed ? (
        <button type="button" disabled={busy || !v.trim()} onClick={() => run(() => savePreset({ id: p.id, kind: p.kind, body: v }))} className="btn-primary min-h-10">{L("সেভ", "Save")}</button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => confirm(p.kind === "label" ? L(`"${p.body}" লেবেলটা মুছবেন? সব চ্যাট থেকেও উঠে যাবে।`, `Delete the label "${p.body}"? It is removed from every chat.`) : L("এই তৈরি উত্তরটা মুছবেন?", "Delete this saved reply?")) && void run(() => deletePreset(p.id))}
          className="min-h-10 px-3 text-sm text-red-700 hover:underline"
        >
          {L("মুছুন", "Delete")}
        </button>
      )}
    </div>
  );
}

function Add({ kind, L, busy, run }: { kind: Preset["kind"]; L: Tr; busy: boolean; run: Run }) {
  const [v, setV] = useState("");
  return (
    <form
      className="flex items-start gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => savePreset({ kind, body: v }))) setV("");
      }}
    >
      {kind === "reply" ? (
        <textarea value={v} onChange={(e) => setV(e.target.value)} rows={2} maxLength={1000} className="input flex-1" placeholder={L("নতুন উত্তর লিখুন", "Write a new reply")} aria-label={L("নতুন উত্তর", "New reply")} />
      ) : (
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={40} className="input flex-1" placeholder={L("নতুন লেবেল লিখুন", "Write a new label")} aria-label={L("নতুন লেবেল", "New label")} />
      )}
      <button disabled={busy || !v.trim()} className="btn-outline min-h-10 disabled:opacity-50">{L("যোগ করুন", "Add")}</button>
    </form>
  );
}
