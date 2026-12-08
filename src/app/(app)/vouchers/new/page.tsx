import { redirect } from "next/navigation";
import { sectionOfKind } from "@/lib/voucher-sections";

/** পুরনো ঠিকানা (/vouchers/new?kind=…) → নতুন অংশের "নতুন যোগ" পেইজ */
export default async function NewVoucher({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const sec = sectionOfKind(sp.kind ?? "receive");
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v) p.set(k, v);
  const s = p.toString();
  redirect(`${sec.path}/new${s ? `?${s}` : ""}`);
}
