import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { channelsReady, waReady } from "@/lib/channels";
import { getLang } from "@/lib/i18n";
import { metaKeys } from "@/lib/messenger";
import { WhatsAppForm } from "./WhatsAppForm";

export const metadata = { title: "WhatsApp যুক্ত করুন" };
export const maxDuration = 60;

export default async function WhatsAppPage() {
  const user = await requirePerm("chat.use");
  if (!user.isSuperadmin) redirect("/chat/channels");
  const [a, b, lang] = await Promise.all([channelsReady(), waReady(), getLang()]);
  const en = lang === "en";
  const L = (x: string, y: string) => (en ? y : x);
  const k = metaKeys();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <Link href="/chat/channels" className="text-sm text-brand hover:underline">← {L("চ্যাটের চ্যানেল", "Chat channels")}</Link>
        <h1 className="text-xl font-bold">{L("WhatsApp যুক্ত করুন", "Connect WhatsApp")}</h1>
      </div>
      {!(a && b) ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{L("আগে Neon-এ messenger-4.sql চালাতে হবে।", "Run messenger-4.sql in Neon first.")}</p>
      ) : !(k.app && k.secret && k.verify) ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{L("আগে চ্যানেলের পাতার প্রস্তুতি শেষ করুন।", "Finish the setup on the channels page first.")}</p>
      ) : (
        <>
          <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm">{L("তিনটা তথ্যই Meta-র অ্যাপে WhatsApp → API Setup পাতায় আছে। এই পাতায় বসালে টোকেনটা তালা দিয়ে রাখা হয়, পরে আর কোথাও দেখানো হয় না।", "All three values are on the WhatsApp → API Setup page of your Meta app. The token is stored encrypted and never shown again.")}</p>
          <WhatsAppForm en={en} />
        </>
      )}
    </div>
  );
}
