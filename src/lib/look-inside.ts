/**
 * "একটু পড়ে দেখুন" (Look inside): আপলোড করা PDF অথবা Google Drive-এর লিংক।
 * হোস্টিং না থাকা পর্যন্ত Drive — ওয়েবসাইটে নিজের পাতার ভেতরেই খোলে, Drive-এ যায় না।
 */

/** Drive-এর যেকোনো ফাইল-লিংক থেকে ফাইলের id (ফোল্ডার হলে null) */
export function driveFileId(link: string | null | undefined): string | null {
  const s = String(link ?? "").trim();
  if (!/^https:\/\/(drive|docs)\.google\.com\//i.test(s)) return null;
  if (/\/folders\//.test(s)) return null;
  const m = s.match(/\/(?:file|document|presentation)\/d\/([\w-]{10,})/) ?? s.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

/** ওয়েবসাইটে দেখানোর লিংক (Drive-এর preview — ডাউনলোড/শেয়ারের বোতাম ছাড়া) */
export const drivePreview = (id: string) => `https://drive.google.com/file/d/${id}/preview`;

/** YouTube লিংক থেকে ভিডিওর id: youtu.be/…, watch?v=…, shorts/…, embed/… */
export function youtubeId(link: string | null | undefined): string | null {
  const s = String(link ?? "").trim();
  if (!/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(s)) return null;
  const m = s.match(/youtu\.be\/([\w-]{11})/) ?? s.match(/[?&]v=([\w-]{11})/) ?? s.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
  return m ? m[1] : null;
}

export type LookInside = { kind: "pdf" | "drive"; src: string } | null;

/** আপলোড করা PDF থাকলে সেটা, না হলে Drive */
export function lookInside(pdf: string | null | undefined, drive: string | null | undefined): LookInside {
  if (pdf) return { kind: "pdf", src: pdf };
  const id = driveFileId(drive);
  return id ? { kind: "drive", src: drivePreview(id) } : null;
}
