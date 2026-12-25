"use client";

import { useRef } from "react";

const ROWS: { name: string; sub: string; en: string; color: string; href?: string }[] = [
  { name: "Facebook", sub: "Messenger-এর মেসেজ", en: "Messenger messages", color: "bg-blue-600", href: "/api/messenger/connect" },
  { name: "Instagram", sub: "পরের ধাপে আসবে", en: "Coming later", color: "bg-pink-600" },
  { name: "WhatsApp", sub: "WhatsApp Business-এর মেসেজ", en: "WhatsApp Business messages", color: "bg-green-700", href: "/chat/channels/whatsapp" },
];

export function ConnectDialog({ can, en }: { can: boolean; en: boolean }) {
  const L = (b: string, e: string) => (en ? e : b);
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => ref.current?.showModal()}>
        + {L("চ্যানেল যুক্ত করুন", "Connect a channel")}
      </button>
      <dialog ref={ref} onClick={(e) => e.target === ref.current && ref.current?.close()} aria-labelledby="cn-h" className="m-auto w-[min(420px,calc(100vw-32px))] rounded-2xl p-0 shadow-2xl backdrop:bg-black/50">
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="cn-h" className="text-lg font-bold">{L("চ্যানেল যুক্ত করুন", "Connect a channel")}</h2>
              <p className="text-sm text-gray-600">{L("কোথাকার মেসেজ ইনবক্সে আনবেন?", "Choose where to receive messages from.")}</p>
            </div>
            <button type="button" onClick={() => ref.current?.close()} aria-label={L("বন্ধ করুন", "Close")} className="h-10 w-10 rounded-full text-gray-600 hover:bg-gray-100">✕</button>
          </div>
          <div className="mt-4 space-y-2">
            {ROWS.map((r) => {
              const on = Boolean(r.href && can);
              const body = (
                <>
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white ${r.color}`} aria-hidden>
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 5h16v11H11l-5 4v-4H4z" /></svg>
                  </span>
                  <span className="mr-auto"><b className="block">{r.name}</b><span className="text-sm text-gray-600">{r.href && !can ? L("আগে নিচের প্রস্তুতি শেষ করুন", "Finish the setup below first") : L(r.sub, r.en)}</span></span>
                  {on && <span aria-hidden className="text-xl text-brand">→</span>}
                </>
              );
              const cls = "flex w-full items-center gap-3 rounded-xl border border-gray-200 p-3 text-left";
              // সাধারণ লিংক: পুরো পাতা Facebook-এ যায়, আগেভাগে কিছু খোলে না
              return on ? <a key={r.name} href={r.href} className={`${cls} hover:border-brand hover:bg-brand-light`}>{body}</a> : <div key={r.name} className={`${cls} opacity-60`}>{body}</div>;
            })}
          </div>
          <p className="mt-4 text-xs text-gray-600">{L("Facebook চাপলে Facebook-এর নিজের পাতা খুলবে, সেখানে অনুমতি দেবেন। আপনার Facebook পাসওয়ার্ড এই সফটওয়্যার দেখতে পায় না।", "For Facebook, its own page opens and asks for permission. This software never sees your Facebook password.")}</p>
        </div>
      </dialog>
    </>
  );
}
