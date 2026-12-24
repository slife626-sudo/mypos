"use client";

import { useRef } from "react";

const ROWS: { name: string; sub: string; color: string; href?: string }[] = [
  { name: "Facebook পেইজ", sub: "Messenger-এর মেসেজ", color: "bg-blue-600", href: "/api/messenger/connect" },
  { name: "Instagram", sub: "পরের ধাপে আসবে", color: "bg-pink-600" },
  { name: "WhatsApp", sub: "Meta-র অনুমোদনের পরে", color: "bg-green-600" },
];

export function ConnectDialog({ can }: { can: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="btn-primary" onClick={() => ref.current?.showModal()}>
        + চ্যানেল যুক্ত করুন
      </button>
      <dialog ref={ref} onClick={(e) => e.target === ref.current && ref.current?.close()} aria-labelledby="cn-h" className="m-auto w-[min(420px,calc(100vw-32px))] rounded-2xl p-0 shadow-2xl backdrop:bg-black/50">
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="cn-h" className="text-lg font-bold">চ্যানেল যুক্ত করুন</h2>
              <p className="text-sm text-gray-600">কোথাকার মেসেজ ইনবক্সে আনবেন?</p>
            </div>
            <button type="button" onClick={() => ref.current?.close()} aria-label="বন্ধ করুন" className="h-10 w-10 rounded-full text-gray-600 hover:bg-gray-100">✕</button>
          </div>
          <div className="mt-4 space-y-2">
            {ROWS.map((r) => {
              const on = Boolean(r.href && can);
              const body = (
                <>
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white ${r.color}`} aria-hidden>
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 5h16v11H11l-5 4v-4H4z" /></svg>
                  </span>
                  <span className="mr-auto"><b className="block">{r.name}</b><span className="text-sm text-gray-600">{r.href && !can ? "আগে নিচের প্রস্তুতি শেষ করুন" : r.sub}</span></span>
                  {on && <span aria-hidden className="text-xl text-brand">→</span>}
                </>
              );
              const cls = "flex w-full items-center gap-3 rounded-xl border border-gray-200 p-3 text-left";
              // সাধারণ লিংক: পুরো পাতা Facebook-এ যায়, আগেভাগে কিছু খোলে না
              return on ? <a key={r.name} href={r.href} className={`${cls} hover:border-brand hover:bg-brand-light`}>{body}</a> : <div key={r.name} className={`${cls} opacity-60`}>{body}</div>;
            })}
          </div>
          <p className="mt-4 text-xs text-gray-600">Facebook-এর নিজের পাতা খুলবে, সেখানে অনুমতি দেবেন। আপনার Facebook পাসওয়ার্ড এই সফটওয়্যার দেখতে পায় না।</p>
        </div>
      </dialog>
    </>
  );
}
