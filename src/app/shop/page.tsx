import { shopBase, shopSections } from "@/lib/shop";
import { Section } from "./_c/Section";

export const dynamic = "force-dynamic";

/** হোমপেইজ — ERP-র "ওয়েবসাইট সেকশন" অনুযায়ী, উপর থেকে সেই ক্রমে */
export default async function ShopHome() {
  const [base, secs] = await Promise.all([shopBase(), shopSections("home", null)]);
  if (!secs.length)
    return (
      <div className="sc empty">
        <p>এখনো কোনো সেকশন চালু নেই — ERP-র ক্যাটাগরি › ওয়েবসাইট সেকশন থেকে যোগ করুন।</p>
      </div>
    );
  let k = 0;
  return (
    <>
      {secs.map((s) => (
        <Section key={s.id} s={s} base={base} alt={["items", "people"].includes(s.data.kind) ? k++ % 2 === 1 : false} />
      ))}
    </>
  );
}
