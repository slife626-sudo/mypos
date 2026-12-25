import Link from "next/link";
import { headers } from "next/headers";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requirePerm } from "@/lib/auth";
import { channelsReady, listChannels } from "@/lib/channels";
import { getLang } from "@/lib/i18n";
import { metaKeys } from "@/lib/messenger";
import { originOf } from "@/lib/origin";
import { setChannel } from "./actions";
import { ConnectDialog } from "./ConnectDialog";

export const metadata = { title: "চ্যাটের চ্যানেল" };
export const maxDuration = 60;

const when = (t: string | null, en: boolean) => (t ? new Date(t).toLocaleString(en ? "en-GB" : "bn-BD", { timeZone: "Asia/Dhaka", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : null);

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; n?: string }> }) {
  const user = await requirePerm("chat.use");
  const [sp, ready, list, h] = await Promise.all([searchParams, channelsReady(), listChannels(), headers()]);
  const en = (await getLang()) === "en";
  const L = (b: string, e: string) => (en ? e : b);
  const origin = originOf(h);
  const k = metaKeys();
  const steps: [boolean, string][] = [
    [ready, "Neon-এ messenger-2.sql চালানো"],
    [k.app, "Vercel-এ META_APP_ID বসানো"],
    [k.secret, "Vercel-এ META_APP_SECRET বসানো"],
    [k.verify, "Vercel-এ META_VERIFY_TOKEN বসানো (অন্তত ১২ অক্ষর)"],
  ];
  const can = steps.every((x) => x[0]);
  const ok = { on: L(`${sp.n || "পেইজ"} যুক্ত হয়েছে। নতুন মেসেজ এখন ইনবক্সে আসবে।`, `${sp.n || "Page"} is connected. New messages will now arrive in the inbox.`), pick: L("অনুমতি পাওয়া গেছে। নিচের কোন পেইজের মেসেজ ইনবক্সে আনবেন, সেটা চালু করুন।", "Access granted. Turn on the Page whose messages you want in the inbox."), off: L("চ্যানেলটা খুলে দেওয়া হয়েছে। পুরোনো চ্যাট থেকে গেছে।", "The channel is disconnected. Old chats are kept."), off2: "এখানে খুলে দেওয়া হয়েছে, তবে Facebook-কে জানানো যায়নি। Facebook-এর Business Integrations থেকেও অ্যাপটা সরিয়ে দিন।" }[sp.ok ?? ""];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <Link href="/chat" className="text-sm text-brand hover:underline">← {L("চ্যাট ইনবক্স", "Chat inbox")}</Link>
          <h1 className="text-xl font-bold">{L("চ্যাটের চ্যানেল", "Chat channels")}</h1>
        </div>
        {user.isSuperadmin && <ConnectDialog can={can} en={en} />}
      </div>
      {ok && <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{sp.err}</p>}
      <div className="card divide-y divide-gray-100 p-0">
        {list.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="mr-auto min-w-0">
              <div className="font-semibold">{c.name}</div>
              <div className="text-sm text-gray-600">
                {c.channel === "whatsapp" ? "WhatsApp" : L("Facebook পেইজ", "Facebook Page")}{c.status === "on" && `, ${L("শেষ মেসেজ", "last message")}: ${when(c.last_in, en) ?? L("এখনো আসেনি", "none yet")}`}
              </div>
              {c.error && <div className="text-sm font-medium text-red-700">{c.error}</div>}
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${c.status === "on" ? (c.error ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800") : "bg-gray-200 text-gray-700"}`}>{c.status === "on" ? (c.error ? L("সমস্যা", "Problem") : L("যুক্ত", "Connected")) : L("বন্ধ", "Off")}</span>
            {user.isSuperadmin && (c.status === "on" || c.has) && (
              <form action={setChannel}>
                <input type="hidden" name="channel" value={c.channel} />
                <input type="hidden" name="page" value={c.page_id} />
                <input type="hidden" name="name" value={c.name} />
                <input type="hidden" name="on" value={c.status === "on" ? "0" : "1"} />
                {c.status === "on" ? (
                  <ConfirmButton message={L(`${c.name} খুলে দেবেন? নতুন মেসেজ আর এখানে আসবে না। পুরোনো চ্যাট থেকে যাবে।`, `Disconnect ${c.name}? New messages will stop arriving here. Old chats are kept.`)} className="btn-outline text-red-700">{L("খুলে দিন", "Disconnect")}</ConfirmButton>
                ) : (
                  <button className="btn-primary">{L("চালু করুন", "Turn on")}</button>
                )}
              </form>
            )}
          </div>
        ))}
        {!list.length && <p className="px-4 py-10 text-center text-gray-600">{L("এখনো কোনো চ্যানেল যুক্ত হয়নি।", "No channel connected yet.")}</p>}
      </div>
      {user.isSuperadmin && (
        <details open={!can} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold">{L("একবারের প্রস্তুতি", "One-time setup")}{can ? L(" (শেষ)", " (done)") : ""}</summary>
          <ul className="mt-2 space-y-1">
            {steps.map(([done, t]) => (
              <li key={t} className={done ? "text-green-800" : "font-medium"}>{done ? "✓" : "○"} {t}</li>
            ))}
          </ul>
          <p className="mt-3">Meta-র অ্যাপে Facebook Login-এর সেটিংসে &quot;Valid OAuth Redirect URIs&quot; ঘরে এই ঠিকানা বসান:</p>
          <p className="mt-1 rounded bg-gray-100 px-2 py-1 break-all select-all">{origin}/api/messenger/callback</p>
        </details>
      )}
    </div>
  );
}
