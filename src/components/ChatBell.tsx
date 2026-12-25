"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

/*
 * উপরের বারে চ্যাটের আইকন: লাল সংখ্যা ও নতুন মেসেজের শব্দ।
 * কম্পিউটার ও মোবাইলের বারে দুটো আইকন থাকলেও খোঁজ নেওয়া হয় একবারই।
 */
const EVERY = 12_000;
const KEY = "chat-last";
let count = 0;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let stopped = false;
let leader = false;
let ctx: AudioContext | null = null;

const show = (n: number) => {
  if (n === count) return;
  count = n;
  subs.forEach((f) => f());
};

/** ব্রাউজার পাতায় একবার চাপ না পড়া পর্যন্ত শব্দ করতে দেয় না, তাই প্রথম চাপে তৈরি রাখি */
const unlock = () => {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {}
};
function ding() {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  for (const [f, at] of [[880, 0], [1175, 0.16]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(0.35, t + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.45);
    o.connect(g).connect(ctx.destination);
    o.start(t + at);
    o.stop(t + at + 0.5);
  }
  window.dispatchEvent(new Event("chat-ding"));
}

let seen = 0;
/** একই ব্রাউজারে কয়েকটা ট্যাব খোলা থাকলেও শব্দ একবার */
function arrived(last: number) {
  let old = seen;
  try {
    old = Math.max(seen, Number(localStorage.getItem(KEY)) || 0);
    localStorage.setItem(KEY, String(Math.max(old, last)));
  } catch {}
  seen = Math.max(old, last);
  if (old && last > old) ding();
}

async function check() {
  if (stopped) return;
  // আড়ালে থাকা ট্যাবের মধ্যে একটাই খোঁজ নেয়
  if (document.hidden && !leader) return;
  try {
    const r = await fetch("/api/chat/unread", { cache: "no-store", redirect: "manual" });
    if (r.type === "opaqueredirect" || r.status === 401 || r.status === 403) return void (stopped = true);
    if (!r.ok) return;
    const j = (await r.json()) as { n: number; last: number };
    show(j.n);
    arrived(j.last);
  } catch {}
}
/** চ্যাট খোলা বা উত্তর দেওয়ার পরে সংখ্যাটা সাথে সাথে মেলাতে */
export const checkChats = () => void check();

function subscribe(f: () => void) {
  subs.add(f);
  if (!timer) {
    stopped = false;
    timer = setInterval(check, EVERY);
    for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, unlock);
    document.addEventListener("visibilitychange", check);
    navigator.locks?.request("chat-bell", () => { leader = true; return new Promise<void>(() => {}); }).catch(() => {});
    void check();
  }
  return () => {
    subs.delete(f);
    // সাথে সাথে অন্যটা বসতে পারে, তাই একটু পরে দেখি
    setTimeout(() => {
      if (subs.size || !timer) return;
      clearInterval(timer);
      timer = null;
      for (const e of ["pointerdown", "keydown"]) window.removeEventListener(e, unlock);
      document.removeEventListener("visibilitychange", check);
    }, 0);
  };
}

export function ChatBell({ lang }: { lang: "bn" | "en" }) {
  const n = useSyncExternalStore(subscribe, () => count, () => 0);
  const bn = lang === "bn";
  const num = n > 99 ? (bn ? "৯৯+" : "99+") : n.toLocaleString(bn ? "bn-BD" : "en-US");
  const label = bn ? `চ্যাট ইনবক্স${n ? `, ${num}টা নতুন মেসেজ` : ""}` : `Chat inbox${n ? `, ${num} new messages` : ""}`;
  return (
    <Link href="/chat" aria-label={label} title={label} className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-200 hover:bg-gray-700 hover:text-white">
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 5h16v11H11l-5 4v-4H4zM8 9.5h8M8 12.5h5" />
      </svg>
      {n > 0 && <span className="absolute right-0 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-gray-900">{num}</span>}
    </Link>
  );
}
