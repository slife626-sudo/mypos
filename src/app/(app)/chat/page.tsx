import { headers } from "next/headers";
import { requirePerm } from "@/lib/auth";
import { chatReady } from "@/lib/chat";
import { allowedWarehouses } from "@/lib/docs";
import { metaKeys } from "@/lib/messenger";
import { Inbox } from "./Inbox";

export const metadata = { title: "চ্যাট ইনবক্স" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const user = await requirePerm("chat.use");
  const [ready, whs, h, sp] = await Promise.all([chatReady(), allowedWarehouses(user, { noFair: true }), headers(), searchParams]);
  const k = metaKeys();
  const steps: [boolean, string][] = [
    [ready, "Neon-এ messenger.sql চালানো"],
    [k.verify, "Vercel-এ META_VERIFY_TOKEN বসানো (অন্তত ১২ অক্ষর)"],
    [k.secret, "Vercel-এ META_APP_SECRET বসানো"],
    [k.token, "Vercel-এ META_PAGE_TOKEN বসানো"],
  ];
  const left = steps.filter((x) => !x[0]).length;
  return (
    <div className="space-y-3">
      {left > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <h1 className="text-base font-bold">চ্যাট চালু করতে যা বাকি</h1>
          <ul className="mt-2 space-y-1">
            {steps.map(([ok, t]) => (
              <li key={t} className={ok ? "text-green-800" : "font-medium"}>
                {ok ? "✓" : "○"} {t}
              </li>
            ))}
          </ul>
          {user.isSuperadmin && (
            <p className="mt-2 break-all">
              Meta-র Callback URL: <b>https://{h.get("host")}/api/messenger/webhook</b>
            </p>
          )}
        </div>
      )}
      {ready && <Inbox uid={user.id} first={Number(sp.id) || 0} warehouses={whs} canDraft={user.perms.has("sales.create") && whs.length > 0} />}
    </div>
  );
}
