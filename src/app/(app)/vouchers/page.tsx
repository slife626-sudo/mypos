import { redirect } from "next/navigation";
import { sectionOfKind } from "@/lib/voucher-sections";

/** পুরনো ঠিকানা (/vouchers?kind=…) → নতুন আলাদা পেইজ (/receives, /expenses …) */
export default async function VoucherList({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const sec = sectionOfKind(sp.kind ?? "receive");
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v && !(k === "kind" && sec.kinds.length === 1)) p.set(k, v);
  const s = p.toString();
  redirect(`${sec.path}${s ? `?${s}` : ""}`);
}
