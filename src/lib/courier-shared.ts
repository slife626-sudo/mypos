/** Steadfast-এর অবস্থার বাংলা নাম ও দল (ব্রাউজার ও সার্ভার দুই জায়গায় চলে) */
export type Group = "booking" | "moving" | "done" | "back" | "problem";

const S: Record<string, [string, Group]> = {
  booking: ["বুক হচ্ছে", "booking"],
  failed: ["বুক হয়নি", "problem"],
  check: ["বুক হলো কি না জানা যায়নি", "problem"],
  in_review: ["Steadfast যাচাই করছে", "moving"],
  pending: ["পথে আছে", "moving"],
  hold: ["আটকে আছে", "problem"],
  delivered_approval_pending: ["পৌঁছেছে (Steadfast-এর অনুমোদন বাকি)", "moving"],
  partial_delivered_approval_pending: ["আংশিক পৌঁছেছে (অনুমোদন বাকি)", "moving"],
  cancelled_approval_pending: ["বাতিল হচ্ছে (অনুমোদন বাকি)", "back"],
  unknown_approval_pending: ["অজানা (অনুমোদন বাকি)", "problem"],
  delivered: ["পৌঁছেছে", "done"],
  partial_delivered: ["আংশিক পৌঁছেছে", "done"],
  cancelled: ["বাতিল, ফেরত আসবে", "back"],
  unknown: ["অবস্থা অজানা", "problem"],
  exceptional: ["সমস্যা হয়েছে", "problem"],
  partial_delivered_return_proccessing: ["আংশিক: বাকিটা ফেরত আসছে", "back"],
  partial_delivered_return_rider_assigned: ["আংশিক: ফেরতের রাইডার ঠিক হয়েছে", "back"],
  partial_delivered_return_received: ["আংশিক: বাকিটা ফেরত পেয়েছেন", "done"],
  cancelled_return_proccessing: ["বাতিল: ফেরত আসছে", "back"],
  cancelled_return_rider_assigned: ["বাতিল: ফেরতের রাইডার ঠিক হয়েছে", "back"],
  cancelled_return_received: ["বাতিল: মাল ফেরত পেয়েছেন", "back"],
};
export const statusBn = (s: string) => S[s]?.[0] ?? s;
export const statusGroup = (s: string): Group => S[s]?.[1] ?? "problem";
/** আর বদলাবে না, তাই অবস্থা দেখার দরকার নেই */
export const FINAL = ["delivered", "partial_delivered", "partial_delivered_return_received", "cancelled_return_received", "failed"];
/** এই অবস্থায় থাকলে একই বিল আবার পাঠানো যায় (নতুন নম্বরে) */
export const REBOOK = ["failed", "cancelled", "cancelled_return_received", "cancelled_return_proccessing", "cancelled_return_rider_assigned"];
export const GROUP_COLOR: Record<Group, string> = {
  booking: "bg-gray-100 text-gray-800",
  moving: "bg-blue-100 text-blue-900",
  done: "bg-green-100 text-green-900",
  back: "bg-amber-100 text-amber-950",
  problem: "bg-red-100 text-red-900",
};
export const trackUrl = (code: string) => `https://steadfast.com.bd/t/${encodeURIComponent(code)}`;

/** বাংলাদেশি মোবাইল: ০১XXXXXXXXX (১১ সংখ্যা), +৮৮/৮৮ বাদ, বাংলা অঙ্কও চলে */
export function bdPhone(s: string | null | undefined): string | null {
  const d = String(s ?? "")
    .replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 2534))
    .replace(/\D/g, "")
    .replace(/^(?:00)?88(?=01)/, "");
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}
