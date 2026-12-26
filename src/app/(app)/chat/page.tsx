import Link from "next/link";
import { after } from "next/server";
import { requirePerm } from "@/lib/auth";
import { channelsReady, listChannels } from "@/lib/channels";
import { chatReady, fillMissing, plusReady } from "@/lib/chat";
import { seesCustomers } from "@/lib/chat-shared";
import { allowedWarehouses } from "@/lib/docs";
import { getLang } from "@/lib/i18n";
import { metaKeys } from "@/lib/messenger";
import { Inbox } from "./Inbox";

export const metadata = { title: "চ্যাট ইনবক্স" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const user = await requirePerm("chat.use");
  const [ready, whs, sp, chReady, ch, plus] = await Promise.all([chatReady(), allowedWarehouses(user, { noFair: true }), searchParams, channelsReady(), listChannels(), plusReady()]);
  if (ready) after(() => fillMissing().catch(() => {}));
  const lang = await getLang();
  const L = (b: string, e: string) => (lang === "en" ? e : b);
  const on = ch.filter((c) => c.status === "on");
  const bad = on.filter((c) => c.error);
  const none = !on.length && !(metaKeys().token && metaKeys().secret);
  return (
    <div>
      {!ready ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">চ্যাটের জন্য আগে Neon-এ messenger.sql চালাতে হবে।</p>
      ) : (
        <>
          {(none || bad.length > 0) && <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950">{none ? L("এখনো কোনো পেইজ যুক্ত হয়নি, তাই মেসেজ আসছে না।", "No Page is connected yet, so no messages will arrive.") : bad.length ? `${bad.map((c) => c.name).join(", ")}: ${L("আবার যুক্ত করতে হবে।", "please reconnect.")}` : ""}</p>}
          <Inbox uid={user.id} first={Number(sp.id) || 0} warehouses={whs} canDraft={user.perms.has("sales.create") && whs.length > 0} lang={lang} canDelete={user.isSuperadmin} canEdit={seesCustomers(user)} bar={<>
            {plus && user.perms.has("reports.view") && <Link href="/chat/report" className="btn-outline min-h-10">{L("রিপোর্ট", "Report")}</Link>}
            {(user.isSuperadmin || chReady) && (
            <Link href="/chat/channels" className="btn-outline min-h-10 max-w-72">
              <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${none || bad.length ? "bg-amber-500" : "bg-green-600"}`} />
              <span className="truncate">{on.map((c) => c.name).join(", ") || L("চ্যানেল", "Channels")}</span>
            </Link>
          )}</>} />
        </>
      )}
    </div>
  );
}
