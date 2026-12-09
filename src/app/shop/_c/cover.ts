import type { CSSProperties } from "react";
const PAL = [
  ["#0b6b4f", "#13a37a"],
  ["#7c2d12", "#c2410c"],
  ["#1e3a8a", "#3b82f6"],
  ["#4c1d95", "#8b5cf6"],
  ["#134e4a", "#14b8a6"],
  ["#831843", "#db2777"],
  ["#713f12", "#ca8a04"],
];
/** ছবি না থাকলে রঙিন প্রচ্ছদে নাম (সার্ভার ও ব্রাউজার দুই জায়গাতেই) */
export const coverStyle = (id: number) => ({ "--a": PAL[id % PAL.length][0], "--b": PAL[id % PAL.length][1] } as CSSProperties);
