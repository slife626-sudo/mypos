import { payMethods } from "@/lib/pay-methods";
import { readSplit } from "@/lib/pay-split";
import { splitReady } from "@/lib/pay-split-server";
import { normShip } from "@/lib/shipping";
import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { saleDrafts } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { partyOptionsWithBalance } from "@/lib/accounting";
import { allowedWarehouses, todayDhaka } from "@/lib/docs";
import { getT } from "@/lib/i18n";
import { DocEditor, type EditorInitial } from "@/components/DocEditor";
import { NoWarehouse } from "@/components/NoWarehouse";
import { createSale, saveSaleDraft } from "../actions";

export const metadata = { title: "New sale" };

export default async function NewSale({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const user = await requirePerm("sales.create");
  const { lang } = await getT();
  const bn = lang === "bn";
  const sp = await searchParams;
  const [warehouses, parties, cnt] = await Promise.all([
    allowedWarehouses(user, { noFair: true }),
    partyOptionsWithBalance("customer"),
    db.execute(sql`select count(*)::int as n from sale_drafts`),
  ]);
  if (!warehouses.length) return <NoWarehouse lang={lang} />;
  const drafts = Number((cnt.rows[0] as { n: number }).n);

  // ড্রাফট খোলা হলে তার সংরক্ষিত অবস্থা
  const draftId = Number(sp.draft) || null;
  let initial: EditorInitial = { docDate: todayDhaka(), warehouseId: warehouses[0].id, lines: [] };
  let draftNote = "";
  if (draftId) {
    const [d] = await db.select().from(saleDrafts).where(eq(saleDrafts.id, draftId));
    if (d) {
      const x = d.data as Partial<EditorInitial> & { priceTier?: string };
      initial = {
        docDate: todayDhaka(),
        // ড্রাফটে ওয়্যারহাউস নেই — যে খুলছে তার ওয়্যারহাউস
        warehouseId: warehouses[0].id,
        draftSource: d.source,
        contact: d.contact ?? "",
        partyId: x.partyId ?? null,
        discount: x.discount ?? "0",
        serviceCharge: x.serviceCharge ?? "0",
        paid: x.paid ?? "0",
        paymentMethod: x.paymentMethod ?? "cash",
        paySplit: readSplit((x as { paySplit?: unknown }).paySplit),
        note: x.note ?? "",
        priceTier: x.priceTier ?? "",
        ship: (() => {
          const raw = (x as { ship?: Record<string, unknown> }).ship;
          const v = normShip(raw);
          // অনলাইন অর্ডার প্রায় সবই কুরিয়ারে যায় (পুরনো অর্ডারে চিহ্নটা ছিল না)
          if (d.source === "ecommerce" && !(raw && "courier" in raw)) v.courier = true;
          return v;
        })(),
        lines: Array.isArray(x.lines) ? x.lines : [],
      };
      draftNote = bn
        ? `ড্রাফট / অর্ডার D-${d.id} খোলা হয়েছে${d.contact ? ` (${d.contact})` : ""} — ওয়্যারহাউস বেছে নিন, স্টক ঠিক থাকলে সেভ করুন; ড্রাফটটা নিজে থেকে মুছে যাবে।`
        : `Draft / order D-${d.id} opened — pick your warehouse and save; the draft is removed automatically.`;
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{bn ? "নতুন বিক্রয়" : "New sale"}</h1>
        <Link href="/sales/drafts" className="ml-auto rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm text-amber-800 hover:bg-amber-100">
          💾 {bn ? "ড্রাফট" : "Drafts"} {drafts > 0 && <b>({drafts})</b>}
        </Link>
      </div>
      {draftNote && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{draftNote}</p>}
      <DocEditor methods={await payMethods(lang)}
        canSplit={await splitReady()}
        key={draftId ?? "new"}
        mode="sale"
        lang={lang}
        action={createSale}
        warehouses={warehouses}
        parties={parties}
        initial={initial}
        saveDraft={saveSaleDraft}
        draftId={draftId && draftNote ? draftId : null}
      />
    </div>
  );
}
