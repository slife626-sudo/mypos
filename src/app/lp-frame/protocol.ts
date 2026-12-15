import type { LpData, LpDoc } from "@/lib/landing-shared";

/** বিল্ডার ↔ ক্যানভাসের কথাবার্তা (postMessage, একই ডোমেইনে) */
export type Sel = { k: "s" | "c" | "e"; id: string } | null;
export type DropTo = { col: string; at: number } | { sec: number };
export type Drag = { move: string } | { el: string } | { preset: string } | { ratio: number[] } | { saved: number };
export const MIME_EL = "application/x-lp-el";
export const MIME_SEC = "application/x-lp-sec";

export type ToFrame = { lp: "state"; doc: LpDoc; data: LpData; sel: Sel; scroll: number; zoom: number };
export type Cmd = "up" | "down" | "dup" | "del" | "undo" | "redo" | "save" | "esc" | "parent";
export type FromFrame = { lp: "ready" } | { lp: "sel"; sel: Sel } | { lp: "cmd"; cmd: Cmd } | { lp: "text"; id: string; text: string } | { lp: "rich" } | { lp: "drop"; kind: "el" | "sec"; drag: Drag; to: DropTo | null };

/** কীবোর্ড শর্টকাট — ক্যানভাস আর প্যানেল দুই জায়গাতেই একই */
export function cmdOf(e: KeyboardEvent): Cmd | null {
  const k = e.key.toLowerCase();
  const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
  if (e.ctrlKey || e.metaKey) {
    if (k === "s") return "save";
    if (typing) return null;
    if (k === "z") return e.shiftKey ? "redo" : "undo";
    if (k === "y") return "redo";
    if (k === "d") return "dup";
    return null;
  }
  if (typing) return null;
  if (k === "delete" || k === "backspace") return "del";
  if (k === "escape") return "esc";
  return null;
}
